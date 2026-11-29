import { describe, expect, it } from 'vitest';
import { installCardEligible, INSTALL_COOLDOWN_MS, type InstallEligibility } from '@/lib/installPrompt';
import { shouldShowCard } from '@/lib/feedCardPositions';

const now = new Date('2026-11-29T12:00:00Z').getTime();
const ready: InstallEligibility = { platform: 'android-native', installed: false, accepted: false,
  dismissCount: 0, lastDismissed: null, now, firstVisit: '2026-11-28', today: '2026-11-29',
  engagedStories: 3, promptOpen: false, shown: false, postSignup: false };
describe('install card eligibility', () => {
  it('does not show on the first visit', () => expect(installCardEligible({ ...ready, firstVisit: ready.today })).toBe(false));
  it('shows on a later day after three stories', () => expect(installCardEligible(ready)).toBe(true));
  it('waits for three engaged stories', () => expect(installCardEligible({ ...ready, engagedStories: 2 })).toBe(false));
  it('waits when dismissed thirteen days ago', () => expect(installCardEligible({ ...ready, dismissCount: 1, lastDismissed: now - 13 * 86400000 })).toBe(false));
  it('allows one dismissal after fourteen days', () => expect(installCardEligible({ ...ready, dismissCount: 1, lastDismissed: now - INSTALL_COOLDOWN_MS })).toBe(true));
  it('never shows after two dismissals', () => expect(installCardEligible({ ...ready, dismissCount: 2 })).toBe(false));
  it('does not show when installed', () => expect(installCardEligible({ ...ready, installed: true })).toBe(false));
  it('does not show after acceptance', () => expect(installCardEligible({ ...ready, accepted: true })).toBe(false));
  it('does not show in-app', () => expect(installCardEligible({ ...ready, platform: 'in-app' })).toBe(false));
  it('does not show on desktop', () => expect(installCardEligible({ ...ready, platform: 'desktop' })).toBe(false));
  it('does not show on unsupported platforms', () => expect(installCardEligible({ ...ready, platform: 'unsupported' })).toBe(false));
  it('waits while another prompt is open', () => expect(installCardEligible({ ...ready, promptOpen: true })).toBe(false));
  it('shows at most once per session', () => expect(installCardEligible({ ...ready, shown: true })).toBe(false));
  it('allows an iOS post-sign-up follow-on without the visit/story threshold', () => expect(installCardEligible({ ...ready, platform: 'ios', firstVisit: ready.today, engagedStories: 0, postSignup: true })).toBe(true));
  it('keeps dismissal rules after sign-up', () => expect(installCardEligible({ ...ready, postSignup: true, dismissCount: 2 })).toBe(false));
  it('places the install card after story three only', () => {
    expect([1, 2, 3, 4, 5].filter(n => shouldShowCard('pwaInstall', n))).toEqual([3]);
  });
});