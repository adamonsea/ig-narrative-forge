import { canTrackReader, getVisitorId, onReaderTrackable } from './visitorIdentity';

export type InstallPlatform = 'android-native' | 'ios' | 'in-app' | 'unsupported' | 'desktop';
export type InstallOutcome = 'accepted' | 'dismissed';
export interface NativeInstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: InstallOutcome }>;
}
interface InstallStore {
  event: NativeInstallEvent | null;
  installed: boolean;
  prompting: boolean;
  installingSlug: string | null;
  installs: string[];
}
declare global {
  interface Window { __curatrInstall?: InstallStore }
}

// Self-contained so the same bootstrap can run in the document head before React loads.
export function bootstrapInstallPrompt(): void {
  if (typeof window === 'undefined' || window.__curatrInstall) return;
  const store: InstallStore = {
    event: null, installed: false, prompting: false, installingSlug: null, installs: [],
  };
  window.__curatrInstall = store;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (!store.installed && !store.prompting && !store.event) store.event = event as NativeInstallEvent;
    window.dispatchEvent(new Event('curatr-install-change'));
  });
  window.addEventListener('appinstalled', () => {
    const path = window.location.pathname;
    const slug = store.installingSlug ?? (path.match(/^\/@([^/]+)/)?.[1] ?? path.match(/^\/feed\/([^/]+)/)?.[1]);
    if (!store.installed && slug) store.installs.push(decodeURIComponent(slug));
    store.installed = true;
    store.event = null;
    store.prompting = false;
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

type InstallMetric = 'pwa_install_clicked' | 'pwa_installed' | 'pwa_dismissed' | 'pwa_ios_instructions_viewed';
export function recordInstallMetric(slug: string, metricType: InstallMetric): void {
  onReaderTrackable(() => {
    void (async () => {
      if (!canTrackReader()) return;
      const visitorId = getVisitorId();
      const { supabase } = await import('@/integrations/supabase/client');
      if (!canTrackReader()) return;
      const { data } = await supabase.from('topics').select('id').eq('slug', slug).single();
      if (!data?.id || !canTrackReader()) return;
      await supabase.functions.invoke('track-engagement-metric', {
        body: { topicId: data.id, visitorId, metricType, userAgent: navigator.userAgent },
      });
    })().catch(() => { /* Tracking must never interrupt installation. */ });
  });
}

// Root-level consumer also records installs made through the browser's own install menu.
export function startInstallTracking(): () => void {
  bootstrapInstallPrompt();
  const flush = () => {
    const store = window.__curatrInstall;
    if (!store) return;
    for (const slug of store.installs.splice(0)) {
      saveInstallDismiss(slug, { ...readInstallDismiss(slug), accepted: true });
      recordInstallMetric(slug, 'pwa_installed');
    }
  };
  window.addEventListener('curatr-install-change', flush);
  flush();
  return () => window.removeEventListener('curatr-install-change', flush);
}