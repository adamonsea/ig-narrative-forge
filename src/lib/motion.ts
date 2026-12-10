/**
 * Curatr motion — the single source for every animation in the product.
 * Two characters, one system:
 *   quiet      UI in the Desk, Settings, Sources, Readership and feed chrome.
 *              Fades and a 12px rise, no overshoot, no loops (except the live dot).
 *   expressive Scenes and key moments (home, landing, features, explainer, milestones).
 *              Real springs, draw-ons, arrivals whose direction means something.
 *              No rotation. One small bump per scene at most.
 */
export const dur = { tap: 0.12, ui: 0.24, reveal: 0.4, beat: 0.7 } as const; // seconds
export const ease = {
  out: [0.22, 1, 0.36, 1] as const,
  inOut: [0.65, 0, 0.35, 1] as const,
};
export const easeCss = {
  out: 'cubic-bezier(0.22,1,0.36,1)',
  inOut: 'cubic-bezier(0.65,0,0.35,1)',
};
/** framer-motion springs */
export const spring = {
  snap: { type: 'spring', stiffness: 400, damping: 40 }, // quiet, no overshoot
  glide: { type: 'spring', stiffness: 260, damping: 32 }, // follows a finger, settles
  pop: { type: 'spring', stiffness: 300, damping: 24 }, // the one accent per scene
  dock: { type: 'spring', stiffness: 220, damping: 27 }, // arrivals, faintest give
} as const;
export const motion = {
  rise: 12, // px, max travel on a quiet reveal
  arrive: 48, // px, expressive arrival distance
  exitScale: 0.66, // exits run at 2/3 of entry time
  stagger: 0.06, // s between items, max 5 items
  breath: 0.15, // s of stillness before a scene starts
  hold: 0.5, // s still hold before a scene's ending
  inView: 0.4, // fraction of a scene visible before it plays
} as const;

/** The same springs as CSS linear() easings for the Web Animations API (scenes). */
export type CssSpring = { easing: string; ms: number };
let cache: Record<keyof typeof spring, CssSpring> | null = null;
function bake(k: number, c: number, m = 1): CssSpring {
  const linear =
    typeof window !== 'undefined' && window.CSS?.supports?.('transition-timing-function', 'linear(0, 1)');
  let x = 0, v = 0, t = 0;
  const pts: number[] = [0];
  const dt = 1 / 120;
  while (t < 3) {
    const a = (-k * (x - 1) - c * v) / m;
    v += a * dt; x += v * dt; t += dt;
    pts.push(+x.toFixed(4));
    if (Math.abs(x - 1) < 0.001 && Math.abs(v) < 0.01) break;
  }
  pts[pts.length - 1] = 1;
  const step = Math.max(1, Math.floor(pts.length / 60));
  const s = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  return { easing: linear ? `linear(${s.join(',')})` : easeCss.out, ms: Math.round(t * 1000) };
}
export function cssSprings() {
  if (!cache) {
    cache = {
      snap: bake(400, 40),
      glide: bake(260, 32),
      pop: bake(300, 24),
      dock: bake(220, 27),
    };
  }
  return cache;
}
