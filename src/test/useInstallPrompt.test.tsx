import { act, cleanup, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import {
  bootstrapInstallPrompt, INSTALL_PROMPT_BOOTSTRAP, installDismissKey,
  installedDisplayMode, installedLaunchMode, installLaunchKey, readInstallDismiss, startInstallTracking,
  type InstallOutcome, type NativeInstallEvent,
  installVisitKey, installSessionKey, installSession, saveInstallSession, installAfterSignup, recordInstallStory,
} from '@/lib/installPrompt';
import { InlinePWACard } from '@/components/onboarding/InlinePWACard';
import { render } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  canTrack: vi.fn(() => true),
  invoke: vi.fn(async (_name: string, _options: { body: { metricType: string; topicId: string } }) => ({ error: null })),
  single: vi.fn(async () => ({ data: { id: 'feed-id' } })),
}));
vi.mock('@/lib/visitorIdentity', () => ({
  canTrackReader: mocks.canTrack,
  getVisitorId: () => 'zztest_install',
  onReaderTrackable: (callback: () => void) => { callback(); return () => {}; },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ single: mocks.single }) }) }),
    functions: { invoke: mocks.invoke },
    rpc: async () => ({ data: 0 }),
  },
}));

function device(userAgent: string, platform = 'Linux armv8l', touches = 0) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
  Object.defineProperty(navigator, 'platform', { configurable: true, value: platform });
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: touches });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: false });
}
const android = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
function installEvent(outcome: InstallOutcome = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as NativeInstallEvent;
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome });
  act(() => { window.dispatchEvent(event); });
  return event;
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.canTrack.mockReturnValue(true);
  localStorage.clear();
  sessionStorage.clear();
  device(android);
  bootstrapInstallPrompt();
  const store = window.__curatrInstall;
  if (store) Object.assign(store, { event: null, eventManifest: null, installed: false, prompting: false, installingSlug: null, installingTopicId: null, installs: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); window.history.replaceState({}, '', '/'); });

describe('shared install platform detection', () => {
  it.each([
    ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 1, 'ios'],
    ['iPad as Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari/605.1.15', 'MacIntel', 5, 'ios'],
    ['Android Chrome', android, 'Linux armv8l', 5, 'android-native'],
    ['Instagram', `${android} Instagram 350.0`, 'Linux armv8l', 5, 'in-app'],
    ['Facebook', `${android} [FBAN/FB4A;FBAV/480]`, 'Linux armv8l', 5, 'in-app'],
    ['LinkedIn', `${android} LinkedInApp`, 'Linux armv8l', 5, 'in-app'],
    ['desktop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', 'Win32', 0, 'desktop'],
    ['Android Firefox', 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Firefox/132.0', 'Linux armv8l', 5, 'unsupported'],
  ])('detects %s', (_name, ua, platform, touches, expected) => {
    device(ua, platform, touches);
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.platform).toBe(expected);
  });

  it('does not offer native installation in an in-app browser', () => {
    device(`${android} Instagram 350.0`);
    installEvent();
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.canPromptNatively).toBe(false);
  });
});

describe('early event capture and actual installation', () => {
  it('executes the head bootstrap safely and retains the event before any hook mounts', () => {
    expect(() => window.eval(INSTALL_PROMPT_BOOTSTRAP)).not.toThrow();
    const first = installEvent();
    const second = installEvent();
    expect(first.defaultPrevented).toBe(true);
    expect(second.defaultPrevented).toBe(true);
    expect(window.__curatrInstall?.event).toBe(first);
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.canPromptNatively).toBe(true);
  });

  it('drops a Curatr prompt after navigating to a feed, then accepts only that feed\'s prompt', async () => {
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = '/manifest.json';
    document.head.append(manifest);
    try {
      installEvent();
      expect(window.__curatrInstall?.eventManifest).toBe('/manifest.json');
      manifest.href = '/@eastbourne/manifest.webmanifest';
      await waitFor(() => expect(window.__curatrInstall?.event).toBeNull());
      expect(window.__curatrInstall?.eventManifest).toBeNull();

      const { result } = renderHook(() => useInstallPrompt('eastbourne', 'feed-id'));
      expect(result.current.canPromptNatively).toBe(false);
      const feedEvent = installEvent();
      await waitFor(() => expect(result.current.canPromptNatively).toBe(true));
      expect(window.__curatrInstall?.eventManifest).toBe('/@eastbourne/manifest.webmanifest');
      await act(async () => { expect(await result.current.promptInstall()).toBe('accepted'); });
      expect(feedEvent.prompt).toHaveBeenCalledTimes(1);
    } finally { manifest.remove(); }
  });

  it('counts acceptance separately from appinstalled, records one actual install and clears the event', async () => {
    const stop = startInstallTracking();
    const event = installEvent();
    const { result } = renderHook(() => useInstallPrompt('test'));
    await act(async () => { expect(await result.current.promptInstall()).toBe('accepted'); });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.hasAcceptedInstall).toBe(true);
    expect(result.current.isInstalled).toBe(false);
    expect(result.current.dismissCount).toBe(0);
    expect(mocks.invoke.mock.calls.some(call => call[1].body.metricType === 'pwa_installed')).toBe(false);
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canPromptNatively).toBe(false);
    expect(window.__curatrInstall?.event).toBeNull();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(2));
    expect(mocks.invoke.mock.calls.map(call => call[1].body.metricType))
      .toEqual(['pwa_install_clicked', 'pwa_installed']);
    stop();
  });

  it('uses the same first-party gate for all install metrics', async () => {
    mocks.canTrack.mockReturnValue(false);
    installEvent('dismissed');
    const { result } = renderHook(() => useInstallPrompt('test'));
    await act(async () => { await result.current.promptInstall(); result.current.recordIOSInstructionsViewed(); });
    expect(result.current.dismissCount).toBe(1);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});

describe('shared per-feed dismissals', () => {
  it('native cancellation counts once, never marks an install or sets three dismissals', async () => {
    installEvent('dismissed');
    const { result } = renderHook(() => useInstallPrompt('test'));
    await act(async () => { expect(await result.current.promptInstall()).toBe('dismissed'); });
    expect(result.current.dismissCount).toBe(1);
    expect(result.current.lastDismissed).toEqual(expect.any(Number));
    expect(result.current.hasAcceptedInstall).toBe(false);
    expect(result.current.isInstalled).toBe(false);
  });

  it('shares the count/time between surfaces on a feed, but not other feeds', () => {
    const first = renderHook(() => useInstallPrompt('test'));
    const second = renderHook(() => useInstallPrompt('test'));
    const other = renderHook(() => useInstallPrompt('other'));
    act(() => { first.result.current.recordDismiss(); first.result.current.recordDismiss(); });
    expect(second.result.current.dismissCount).toBe(2);
    expect(second.result.current.lastDismissed).toBe(first.result.current.lastDismissed);
    expect(other.result.current.dismissCount).toBe(0);
    expect(JSON.parse(localStorage.getItem(installDismissKey('test')) || '{}'))
      .toEqual({ count: 2, lastDismissed: first.result.current.lastDismissed, accepted: false });
    expect(localStorage.getItem('a2hs-dismiss-count-test')).toBeNull();
  });

  it('preserves existing dismissal counts and timestamps when migrating to one key', () => {
    localStorage.setItem('a2hs-dismiss-count-test', '3');
    localStorage.setItem('a2hs-dismissed-test', '1795946400000');
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.dismissCount).toBe(3);
    expect(result.current.lastDismissed).toBe(1795946400000);
    act(() => result.current.recordDismiss());
    expect(readInstallDismiss('test').count).toBe(4);
  });

  it('ignores corrupt dismissal storage', () => {
    localStorage.setItem(installDismissKey('test'), '{bad');
    expect(readInstallDismiss('test')).toEqual({ count: 0, lastDismissed: null, accepted: false });
  });
});

describe('installed state', () => {
  it.each([[true, false, true], [false, true, true], [false, false, false]])
    ('combines display mode %s and navigator standalone %s', (mode, standalone, expected) => {
      expect(installedDisplayMode(mode, standalone)).toBe(expected);
    });
  it('recognises iOS navigator.standalone', () => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    installEvent();
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.isInstalled).toBe(true);
    expect(result.current.canPromptNatively).toBe(false);
  });
  it('recognises standalone display mode', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
    const { result } = renderHook(() => useInstallPrompt('test'));
    expect(result.current.isInstalled).toBe(true);
  });
});

describe('installed app launches', () => {
  it('recognises every installed launch signal without changing ordinary display-mode detection', () => {
    expect(installedLaunchMode(false, false, '?source=pwa')).toBe(true);
    expect(installedLaunchMode(true, false, '')).toBe(true);
    expect(installedLaunchMode(false, true, '')).toBe(true);
    expect(installedLaunchMode(false, false, '?source=email')).toBe(false);
    expect(installedDisplayMode(false, false)).toBe(false);
  });

  it('records one launch per device and feed across hooks and remounts, using the feed ID directly', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
    const first = renderHook(() => useInstallPrompt('renamed-feed', 'feed-id'));
    const second = renderHook(() => useInstallPrompt('renamed-feed', 'feed-id'));
    first.unmount();
    renderHook(() => useInstallPrompt('renamed-feed', 'feed-id'));
    expect(localStorage.getItem(installLaunchKey('feed-id'))).toBe('1');
    await waitFor(() => expect(mocks.invoke.mock.calls.filter(call => call[1].body.metricType === 'pwa_launch')).toHaveLength(1));
    expect(mocks.invoke.mock.calls.find(call => call[1].body.metricType === 'pwa_launch')?.[1].body.topicId).toBe('feed-id');
    expect(mocks.single).not.toHaveBeenCalled();
    second.unmount();
  });

  it('records a manifest source launch once without changing the install card installed state', async () => {
    window.history.replaceState({}, '', '/@renamed-feed?source=pwa');
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
    const hook = renderHook(() => useInstallPrompt('renamed-feed', 'feed-id'));
    expect(hook.result.current.isInstalled).toBe(false);
    hook.rerender();
    await waitFor(() => expect(mocks.invoke.mock.calls.filter(call => call[1].body.metricType === 'pwa_launch')).toHaveLength(1));
  });

  it('does not record a launch when persistent storage is unavailable', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    renderHook(() => useInstallPrompt('test', 'feed-id'));
    await act(async () => {});
    expect(mocks.invoke.mock.calls.filter(call => call[1].body.metricType === 'pwa_launch')).toHaveLength(0);
  });
});

describe('inline appearance accounting', () => {
  it('keeps a dismissed card hidden instead of bringing it back after 100ms', () => {
    vi.useFakeTimers();
    installEvent();
    prepareReturnVisit();
    const page = render(<InlinePWACard topicName="Test" topicSlug="test" topicId="feed-id" />);
    fireEvent.click(page.getByRole('button', { name: 'Dismiss' }));
    act(() => { vi.advanceTimersByTime(1000); });
    page.rerender(<InlinePWACard topicName="Test" topicSlug="test" topicId="feed-id" />);
    expect(page.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(readInstallDismiss('test').count).toBe(1);
    expect(installSession('test').shown).toBe(true);
  });
  it('keeps native cancellation to one dismissal without permanent hiding', async () => {
    installEvent('dismissed');
    prepareReturnVisit();
    const page = render(<InlinePWACard topicName="Test" topicSlug="test" topicId="feed-id" />);
    await act(async () => { fireEvent.click(page.getByRole('button', { name: 'Add' })); });
    expect(readInstallDismiss('test')).toEqual({ count: 1, lastDismissed: expect.any(Number), accepted: false });
    expect(page.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });
  it('counts a skipped scroll threshold once, not again on further scrolling', () => {
    installEvent();
    prepareReturnVisit();
    const page = render(<InlinePWACard topicName="Test" topicSlug="test" topicId="feed-id" />);
    expect(installSession('test').shown).toBe(true);
    page.rerender(<InlinePWACard topicName="Test" topicSlug="test" topicId="feed-id" />);
    expect(installSession('test').shown).toBe(true);
  });
});
function prepareReturnVisit() {
  localStorage.setItem(installVisitKey('test'), '2020-01-01');
  sessionStorage.setItem(installSessionKey('test'), JSON.stringify({ stories: ['a', 'b', 'c'], shown: false, postSignup: false }));
}

describe('install session and sign-up follow-on', () => {
  it('claims and records an appearance only once across surfaces and remounts', async () => {
    prepareReturnVisit();
    const first = renderHook(() => useInstallPrompt('test', 'feed-id'));
    const second = renderHook(() => useInstallPrompt('test', 'feed-id'));
    act(() => { expect(first.result.current.claimAppearance()).toBe(true); });
    act(() => { expect(second.result.current.claimAppearance()).toBe(false); });
    expect(second.result.current.cardEligible).toBe(false);
    first.unmount();
    const next = renderHook(() => useInstallPrompt('test', 'feed-id'));
    expect(next.result.current.cardEligible).toBe(false);
    await waitFor(() => expect(mocks.invoke.mock.calls.filter(call => call[1].body.metricType === 'pwa_shown')).toHaveLength(1));
  });
  it('counts distinct engaged stories, not duplicate signals or other feeds', () => {
    localStorage.setItem(installVisitKey('test'), '2020-01-01');
    const hook = renderHook(() => useInstallPrompt('test', 'feed-id'));
    act(() => { recordInstallStory('feed-id', 'a'); recordInstallStory('feed-id', 'a'); recordInstallStory('other', 'b'); });
    expect(hook.result.current.cardEligible).toBe(false);
    act(() => { recordInstallStory('feed-id', 'b'); recordInstallStory('feed-id', 'c'); });
    expect(hook.result.current.cardEligible).toBe(true);
    expect(installSession('test').stories).toEqual(['a', 'b', 'c']);
  });
  it('offers the sign-up follow-on on the first day without three stories', () => {
    const hook = renderHook(() => useInstallPrompt('test', 'feed-id'));
    expect(hook.result.current.cardEligible).toBe(false);
    act(() => installAfterSignup('feed-id'));
    expect(hook.result.current.postSignup).toBe(true);
    expect(hook.result.current.cardEligible).toBe(true);
    act(() => hook.result.current.recordDismiss());
    expect(hook.result.current.cardEligible).toBe(false);
  });
  it('keeps card appearances behind the first-party tracking gate', async () => {
    mocks.canTrack.mockReturnValue(false);
    prepareReturnVisit();
    const hook = renderHook(() => useInstallPrompt('test', 'feed-id'));
    await act(async () => { hook.result.current.claimAppearance(); });
    expect(installSession('test').shown).toBe(true);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('waits for another prompt to close', async () => {
    prepareReturnVisit();
    const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog');
    vi.spyOn(dialog, 'getClientRects').mockReturnValue([{ width: 100 }] as unknown as DOMRectList);
    document.body.append(dialog);
    const hook = renderHook(() => useInstallPrompt('test', 'feed-id'));
    expect(hook.result.current.cardEligible).toBe(false);
    act(() => dialog.remove());
    await waitFor(() => expect(hook.result.current.cardEligible).toBe(true));
  });
});
