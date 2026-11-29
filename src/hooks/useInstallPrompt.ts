import { useCallback, useEffect, useState } from 'react';
import {
  bootstrapInstallPrompt, detectInstallPlatform, installedDisplayMode, installedLaunchMode,
  readInstallDismiss, recordInstallMetric, saveInstallDismiss, claimInstallLaunch,
  type InstallPlatform, type InstallOutcome,
  installVisitKey, installCalendarDay, installSession, saveInstallSession,
  installAllowed, installCardEligible, otherReaderPromptOpen,
} from '@/lib/installPrompt';

export function useInstallPrompt(topicSlug: string, topicId?: string) {
  const [platform, setPlatform] = useState<InstallPlatform>('unsupported');
  const [isInstalled, setIsInstalled] = useState(false);
  const [canPromptNatively, setCanPromptNatively] = useState(false);
  const [dismissState, setDismissState] = useState({ count: 0, lastDismissed: null as number | null, accepted: false });
  const [eligibility, setEligibility] = useState({ firstVisit: null as string | null, stories: 0, shown: false, postSignup: false, promptOpen: true });

  useEffect(() => {
    bootstrapInstallPrompt();
    const mode = window.matchMedia('(display-mode: standalone)');
    const detected = detectInstallPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    const update = () => {
      const navigatorStandalone = (navigator as Navigator & { standalone?: boolean }).standalone;
      const installed = installedDisplayMode(mode.matches, navigatorStandalone)
        || window.__curatrInstall?.installed === true;
      claimInstallLaunch(topicSlug, topicId, installedLaunchMode(mode.matches, navigatorStandalone, window.location.search));
      setPlatform(detected);
      setIsInstalled(installed);
      const installStore = window.__curatrInstall;
      const activeManifest = document.head.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;
      setCanPromptNatively(!installed && (detected === 'android-native' || detected === 'desktop')
        && !!installStore?.event && installStore.eventManifest === activeManifest && !installStore.prompting);
      setDismissState(readInstallDismiss(topicSlug));
      let firstVisit: string | null = null;
      try {
        firstVisit = localStorage.getItem(installVisitKey(topicSlug));
        if (!firstVisit) { firstVisit = installCalendarDay(); localStorage.setItem(installVisitKey(topicSlug), firstVisit); }
      } catch { /* No persistent storage means no return-visit card. */ }
      const session = installSession(topicSlug);
      const next = { firstVisit, stories: session.stories.length, shown: session.shown, postSignup: session.postSignup, promptOpen: otherReaderPromptOpen() };
      setEligibility(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const storyRead = (event: Event) => {
      const detail = (event as CustomEvent<{ topicId: string; storyId: string }>).detail;
      if (!topicId || detail.topicId !== topicId) return;
      const session = installSession(topicSlug);
      if (session.stories.includes(detail.storyId) || session.stories.length >= 3) return;
      saveInstallSession(topicSlug, { ...session, stories: [...session.stories, detail.storyId] });
    };
    const signedUp = (event: Event) => {
      if (!topicId || (event as CustomEvent<{ topicId: string }>).detail.topicId !== topicId) return;
      saveInstallSession(topicSlug, { ...installSession(topicSlug), postSignup: true });
    };
    update();
    const prompts = new MutationObserver(update);
    prompts.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'aria-hidden', 'class'] });
    window.addEventListener('curatr-install-story', storyRead);
    window.addEventListener('curatr-install-signup', signedUp);
    window.addEventListener('curatr-install-change', update);
    window.addEventListener('storage', update);
    mode.addEventListener?.('change', update);
    return () => {
      prompts.disconnect();
      window.removeEventListener('curatr-install-story', storyRead);
      window.removeEventListener('curatr-install-signup', signedUp);
      window.removeEventListener('curatr-install-change', update);
      window.removeEventListener('storage', update);
      mode.removeEventListener?.('change', update);
    };
  }, [topicSlug, topicId]);

  const recordDismiss = useCallback(() => {
    const state = readInstallDismiss(topicSlug);
    saveInstallDismiss(topicSlug, { ...state, count: state.count + 1, lastDismissed: Date.now() });
    recordInstallMetric(topicSlug, 'pwa_dismissed', topicId);
  }, [topicSlug, topicId]);

  const promptInstall = useCallback(async (): Promise<InstallOutcome> => {
    const store = window.__curatrInstall;
    const event = store?.event;
    if (!store || !event || store.prompting || !canPromptNatively) return 'dismissed';
    const activeManifest = document.head.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;
    if (store.eventManifest !== activeManifest) {
      store.event = null;
      store.eventManifest = null;
      window.dispatchEvent(new Event('curatr-install-change'));
      return 'dismissed';
    }
    store.event = null;
    store.eventManifest = null;
    store.prompting = true;
    store.installingSlug = topicSlug;
    store.installingTopicId = topicId ?? null;
    window.dispatchEvent(new Event('curatr-install-change'));
    recordInstallMetric(topicSlug, 'pwa_install_clicked', topicId);
    try {
      // Do not await any tracking/network calls before using the click's activation.
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') {
        saveInstallDismiss(topicSlug, { ...readInstallDismiss(topicSlug), accepted: true });
      } else {
        store.installingSlug = null;
        store.installingTopicId = null;
        recordDismiss();
      }
      return outcome;
    } catch {
      store.installingSlug = null;
      store.installingTopicId = null;
      recordDismiss();
      return 'dismissed';
    } finally {
      store.prompting = false;
      window.dispatchEvent(new Event('curatr-install-change'));
    }
  }, [canPromptNatively, topicSlug, topicId, recordDismiss]);

  const recordIOSInstructionsViewed = useCallback(() => {
    recordInstallMetric(topicSlug, 'pwa_install_clicked', topicId);
    recordInstallMetric(topicSlug, 'pwa_ios_instructions_viewed', topicId);
  }, [topicSlug, topicId]);

  const rules = { platform, installed: isInstalled, accepted: dismissState.accepted,
    dismissCount: dismissState.count, lastDismissed: dismissState.lastDismissed, now: Date.now(),
    firstVisit: eligibility.firstVisit, today: installCalendarDay(), engagedStories: eligibility.stories,
    promptOpen: eligibility.promptOpen, shown: eligibility.shown, postSignup: eligibility.postSignup };
  const claimAppearance = useCallback(() => {
    const session = installSession(topicSlug);
    if (session.shown) return false;
    saveInstallSession(topicSlug, { ...session, shown: true, postSignup: false });
    recordInstallMetric(topicSlug, 'pwa_shown', topicId);
    return true;
  }, [topicSlug, topicId]);
  return {
    cardEligible: installCardEligible(rules), installAllowed: installAllowed(rules),
    browserLinkAllowed: platform === 'in-app' && installAllowed({ ...rules, platform: 'ios' }),
    promptOpen: eligibility.promptOpen, postSignup: eligibility.postSignup, claimAppearance,
    platform, isInstalled, canPromptNatively, promptInstall, recordDismiss,
    recordIOSInstructionsViewed, dismissCount: dismissState.count,
    lastDismissed: dismissState.lastDismissed, hasAcceptedInstall: dismissState.accepted,
  };
}