import { useCallback, useEffect, useState } from 'react';
import {
  bootstrapInstallPrompt, detectInstallPlatform, installedDisplayMode,
  readInstallDismiss, recordInstallMetric, saveInstallDismiss,
  type InstallPlatform, type InstallOutcome,
} from '@/lib/installPrompt';

export function useInstallPrompt(topicSlug: string) {
  const [platform, setPlatform] = useState<InstallPlatform>('unsupported');
  const [isInstalled, setIsInstalled] = useState(false);
  const [canPromptNatively, setCanPromptNatively] = useState(false);
  const [dismissState, setDismissState] = useState({ count: 0, lastDismissed: null as number | null, accepted: false });

  useEffect(() => {
    bootstrapInstallPrompt();
    const mode = window.matchMedia('(display-mode: standalone)');
    const detected = detectInstallPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
    const update = () => {
      const installed = installedDisplayMode(mode.matches, (navigator as Navigator & { standalone?: boolean }).standalone)
        || window.__curatrInstall?.installed === true;
      setPlatform(detected);
      setIsInstalled(installed);
      setCanPromptNatively(!installed && (detected === 'android-native' || detected === 'desktop')
        && !!window.__curatrInstall?.event && !window.__curatrInstall.prompting);
      setDismissState(readInstallDismiss(topicSlug));
    };
    update();
    window.addEventListener('curatr-install-change', update);
    window.addEventListener('storage', update);
    mode.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('curatr-install-change', update);
      window.removeEventListener('storage', update);
      mode.removeEventListener?.('change', update);
    };
  }, [topicSlug]);

  const recordDismiss = useCallback(() => {
    const state = readInstallDismiss(topicSlug);
    saveInstallDismiss(topicSlug, { ...state, count: state.count + 1, lastDismissed: Date.now() });
    recordInstallMetric(topicSlug, 'pwa_dismissed');
  }, [topicSlug]);

  const promptInstall = useCallback(async (): Promise<InstallOutcome> => {
    const store = window.__curatrInstall;
    const event = store?.event;
    if (!store || !event || store.prompting || !canPromptNatively) return 'dismissed';
    store.event = null;
    store.prompting = true;
    store.installingSlug = topicSlug;
    window.dispatchEvent(new Event('curatr-install-change'));
    recordInstallMetric(topicSlug, 'pwa_install_clicked');
    try {
      // Do not await any tracking/network calls before using the click's activation.
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') {
        saveInstallDismiss(topicSlug, { ...readInstallDismiss(topicSlug), accepted: true });
      } else {
        store.installingSlug = null;
        recordDismiss();
      }
      return outcome;
    } catch {
      store.installingSlug = null;
      recordDismiss();
      return 'dismissed';
    } finally {
      store.prompting = false;
      window.dispatchEvent(new Event('curatr-install-change'));
    }
  }, [canPromptNatively, topicSlug, recordDismiss]);

  const recordIOSInstructionsViewed = useCallback(() => {
    recordInstallMetric(topicSlug, 'pwa_ios_instructions_viewed');
  }, [topicSlug]);

  return {
    platform, isInstalled, canPromptNatively, promptInstall, recordDismiss,
    recordIOSInstructionsViewed, dismissCount: dismissState.count,
    lastDismissed: dismissState.lastDismissed, hasAcceptedInstall: dismissState.accepted,
  };
}