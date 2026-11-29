import { canTrackReader, getVisitorId, onReaderTrackable } from './visitorIdentity';

export type InstallPlatform = 'android-native' | 'ios' | 'in-app' | 'unsupported' | 'desktop';
export type InstallOutcome = 'accepted' | 'dismissed';
export interface NativeInstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: InstallOutcome }>;
}
interface InstallStore {
  event: NativeInstallEvent | null;
  eventManifest: string | null;
  installed: boolean;
  prompting: boolean;
  installingSlug: string | null;
  installingTopicId: string | null;
  installs: { slug: string; topicId?: string | undefined }[];
}
declare global {
  interface Window { __curatrInstall?: InstallStore }
}

// Self-contained so the same bootstrap can run in the document head before React loads.
export function bootstrapInstallPrompt(): void {
  if (typeof window === 'undefined' || window.__curatrInstall) return;
  const store: InstallStore = {
    event: null, eventManifest: null, installed: false, prompting: false, installingSlug: null, installingTopicId: null, installs: [],
  };
  window.__curatrInstall = store;
  const activeManifest = () => document.head.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (!store.installed && !store.prompting && !store.event) {
      store.event = event as NativeInstallEvent;
      store.eventManifest = activeManifest();
    }
    window.dispatchEvent(new Event('curatr-install-change'));
  });
  // A prompt captured on Curatr's home page must never install Curatr after
  // an in-app navigation to a feed. Chrome may offer a fresh feed prompt next.
  new MutationObserver(() => {
    const current = activeManifest();
    if (!store.event || !current || store.eventManifest === current) return;
    store.event = null;
    store.eventManifest = null;
    window.dispatchEvent(new Event('curatr-install-change'));
  }).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'rel'] });
  window.addEventListener('appinstalled', () => {
    const path = window.location.pathname;
    const slug = store.installingSlug ?? (path.match(/^\/@([^/]+)/)?.[1] ?? path.match(/^\/feed\/([^/]+)/)?.[1]);
    if (!store.installed && slug) store.installs.push({ slug: decodeURIComponent(slug), topicId: store.installingTopicId ?? undefined });
    store.installed = true;
    store.event = null;
    store.prompting = false;
    store.installingSlug = null;
    store.installingTopicId = null;
    window.dispatchEvent(new Event('curatr-install-change'));
  });
}

export const INSTALL_PROMPT_BOOTSTRAP = `(${bootstrapInstallPrompt.toString()})();`;

export function detectInstallPlatform(userAgent: string, platform: string, maxTouchPoints: number): InstallPlatform {
  if (/Instagram|FBAN|FBAV|LinkedIn|Line\/|MicroMessenger|Twitter|TikTok|Snapchat|Pinterest|; wv\)/i.test(userAgent)) return 'in-app';
  if (/iPhone|iPad|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(userAgent)) return /Chrome|Chromium|EdgA|SamsungBrowser/i.test(userAgent) ? 'android-native' : 'unsupported';
  if (!/Mobile|Tablet/i.test(userAgent) && /Windows|Macintosh|Linux|CrOS/i.test(userAgent)) return 'desktop';
  return 'unsupported';
}

export function installedDisplayMode(standaloneMode: boolean, navigatorStandalone: unknown): boolean {
  return standaloneMode || navigatorStandalone === true;
}
export function installedLaunchMode(standaloneMode: boolean, navigatorStandalone: unknown, search: string): boolean {
  return installedDisplayMode(standaloneMode, navigatorStandalone) || new URLSearchParams(search).get('source') === 'pwa';
}

export interface InstallDismissState { count: number; lastDismissed: number | null; accepted: boolean }
export const installDismissKey = (slug: string): string => `a2hs-state-${slug}`;
export function readInstallDismiss(slug: string): InstallDismissState {
  const empty = { count: 0, lastDismissed: null, accepted: false };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(installDismissKey(slug));
    const saved = raw ? JSON.parse(raw) as Partial<InstallDismissState> : {
      count: Number(localStorage.getItem(`a2hs-dismiss-count-${slug}`) || 0),
      lastDismissed: Number(localStorage.getItem(`a2hs-dismissed-${slug}`)) || null,
    };
    return {
      count: typeof saved.count === 'number' && Number.isFinite(saved.count) ? Math.max(0, Math.floor(saved.count)) : 0,
      lastDismissed: typeof saved.lastDismissed === 'number' && Number.isFinite(saved.lastDismissed) ? saved.lastDismissed : null,
      accepted: saved.accepted === true,
    };
  } catch { return empty; }
}

export function saveInstallDismiss(slug: string, state: InstallDismissState): void {
  try { localStorage.setItem(installDismissKey(slug), JSON.stringify(state)); } catch { /* Storage may be unavailable. */ }
  window.dispatchEvent(new Event('curatr-install-change'));
}

type InstallMetric = 'pwa_shown' | 'pwa_install_clicked' | 'pwa_installed' | 'pwa_dismissed' | 'pwa_ios_instructions_viewed' | 'pwa_launch';
export function recordInstallMetric(slug: string, metricType: InstallMetric, topicId?: string): void {
  onReaderTrackable(() => {
    void (async () => {
      if (!canTrackReader()) return;
      const visitorId = getVisitorId();
      const { supabase } = await import('@/integrations/supabase/client');
      if (!canTrackReader()) return;
      let resolvedTopicId = topicId;
      if (!resolvedTopicId) {
        const { data } = await supabase.from('topics').select('id').eq('slug', slug).single();
        resolvedTopicId = data?.id;
      }
      if (!resolvedTopicId || !canTrackReader()) return;
      await supabase.functions.invoke('track-engagement-metric', {
        body: { topicId: resolvedTopicId, visitorId, metricType, userAgent: navigator.userAgent },
      });
    })().catch(() => { /* Tracking must never interrupt installation. */ });
  });
}

export const installLaunchKey = (feedId: string): string => `a2hs-launched-${feedId}`;
/** Claims the one launch for this device and feed before any asynchronous tracking begins. */
export function claimInstallLaunch(slug: string, topicId: string | undefined, launched: boolean): boolean {
  if (!launched || typeof window === 'undefined') return false;
  try {
    const key = installLaunchKey(topicId || slug);
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, '1');
  } catch { return false; }
  recordInstallMetric(slug, 'pwa_launch', topicId);
  return true;
}

// Root-level consumer also records installs made through the browser's own install menu.
export function startInstallTracking(): () => void {
  bootstrapInstallPrompt();
  const flush = () => {
    const store = window.__curatrInstall;
    if (!store) return;
    for (const install of store.installs.splice(0)) {
      saveInstallDismiss(install.slug, { ...readInstallDismiss(install.slug), accepted: true });
      recordInstallMetric(install.slug, 'pwa_installed', install.topicId);
    }
  };
  window.addEventListener('curatr-install-change', flush);
  flush();
  return () => window.removeEventListener('curatr-install-change', flush);
}

export const INSTALL_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
export const installVisitKey = (slug: string) => `a2hs-first-visit-${slug}`;
export const installSessionKey = (slug: string) => `a2hs-session-${slug}`;
export function installCalendarDay(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export interface InstallEligibility {
  platform: InstallPlatform; installed: boolean; accepted: boolean;
  dismissCount: number; lastDismissed: number | null; now: number;
  firstVisit: string | null; today: string; engagedStories: number;
  promptOpen: boolean; shown: boolean; postSignup: boolean;
}
export function installAllowed(input: Pick<InstallEligibility, 'platform' | 'installed' | 'accepted' | 'dismissCount' | 'lastDismissed' | 'now'>): boolean {
  return (input.platform === 'android-native' || input.platform === 'ios') && !input.installed && !input.accepted &&
    input.dismissCount < 2 && (input.lastDismissed === null || input.now - input.lastDismissed >= INSTALL_COOLDOWN_MS);
}
export function installCardEligible(input: InstallEligibility): boolean {
  return installAllowed(input) && !input.promptOpen && !input.shown &&
    (input.postSignup || (!!input.firstVisit && input.firstVisit < input.today && input.engagedStories >= 3));
}
export function installSession(slug: string): { stories: string[]; shown: boolean; postSignup: boolean } {
  try {
    const value = JSON.parse(sessionStorage.getItem(installSessionKey(slug)) || '{}');
    return { stories: Array.isArray(value.stories) ? value.stories.filter((s: unknown) => typeof s === 'string') : [],
      shown: value.shown === true, postSignup: value.postSignup === true };
  } catch { return { stories: [], shown: false, postSignup: false }; }
}
export function saveInstallSession(slug: string, value: ReturnType<typeof installSession>): void {
  try { sessionStorage.setItem(installSessionKey(slug), JSON.stringify(value)); } catch { /* Optional storage. */ }
  window.dispatchEvent(new Event('curatr-install-change'));
}
export function recordInstallStory(topicId: string, storyId: string): void {
  window.dispatchEvent(new CustomEvent('curatr-install-story', { detail: { topicId, storyId } }));
}
export function installAfterSignup(topicId: string): void {
  window.dispatchEvent(new CustomEvent('curatr-install-signup', { detail: { topicId } }));
}
export function otherReaderPromptOpen(): boolean {
  return [...document.querySelectorAll('[role="dialog"], [aria-label="Cookie choices"], .swipe-peek')]
    .some(el => el.getAttribute('data-state') !== 'closed' && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
}