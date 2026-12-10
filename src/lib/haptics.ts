/**
 * Curatr haptics. Direct touch only (a tap, a swipe crossing its threshold, a publish).
 * Never on autoplay, scroll or timers. Android: navigator.vibrate.
 * iPhone Safari has no vibrate API; toggling a hidden <input switch> inside the tap
 * gives the system tick on iOS 18+. Treat iPhone haptics as a bonus.
 */
export type Haptic = 'tick' | 'confirm' | 'success';
const PATTERN: Record<Haptic, number | number[]> = { tick: 8, confirm: 12, success: [10, 40, 10] };
let label: HTMLLabelElement | null = null;
let last = 0;

function iosTick() {
  if (typeof document === 'undefined') return;
  if (!label) {
    const l = document.createElement('label');
    l.setAttribute('aria-hidden', 'true');
    l.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);';
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.setAttribute('switch', '');
    i.tabIndex = -1;
    l.appendChild(i);
    document.body.appendChild(l);
    label = l;
  }
  label.click();
}

export function haptic(kind: Haptic = 'tick') {
  if (typeof navigator === 'undefined') return;
  const now = Date.now();
  if (now - last < 100) return;
  last = now;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERN[kind]);
      return;
    }
  } catch { /* ignore */ }
  try { iosTick(); } catch { /* ignore */ }
}
