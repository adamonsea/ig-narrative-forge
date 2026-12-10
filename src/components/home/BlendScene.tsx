import { useEffect, useRef } from 'react';
import { cssSprings, easeCss, motion } from '@/lib/motion';
import { haptic } from '@/lib/haptics';
import './BlendScene.css';

/**
 * "Your best work, back in play." — the reference expressive scene.
 * The past (archive) rises from below; the present (news, a voice, an event) arrives from the right;
 * each icon lights mint as it matches; a fine line draws round both sides and meets at the bottom;
 * one faint glint rises and fades. Plays when 40% in view, replays on re-entry or tap. Never loops.
 */
const LABEL =
  'An archive story rises and current news, a leading voice and an upcoming event arrive beside it, gathered as one.';
const T = { news: 1250, voice: 1800, event: 2250 }; // gathering pace: 0.55s, then 0.45s
const SHORT = { own: 58, news: 46, voice: 70, event: 52 }; // odd, organic last-line lengths

export function BlendScene() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = root.current;
    if (!stage) return;
    const q = <E extends Element = HTMLElement>(k: string) => stage.querySelector(`[data-k="${k}"]`) as unknown as E;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const S = cssSprings();
    const css = getComputedStyle(stage);
    const MINT = `hsl(${css.getPropertyValue('--scene-mint').trim()})`;
    const ICON = `hsl(${css.getPropertyValue('--scene-icon').trim()})`;
    let anims: Animation[] = [];

    const a = (el: Element, frames: Keyframe[], ms: number, delay = 0, easing = easeCss.out, fill: FillMode = 'both') => {
      const an = el.animate(frames, { duration: ms, delay, easing, fill });
      anims.push(an);
      return an;
    };
    const drawLines = (card: Element, delay: number) =>
      card.querySelectorAll('.bs-lines i').forEach((l, i) =>
        a(l, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 320, delay + i * 60),
      );
    const ringPaths = () => {
      const ring = q<SVGSVGElement>('ring');
      const r = ring.getBoundingClientRect();
      const w = r.width, h = r.height, k = 20, o = 0.5, cx = w / 2;
      const x0 = o, y0 = o, x1 = w - o, y1 = h - o;
      const right = `M${cx},${y0} H${x1 - k} A${k},${k} 0 0 1 ${x1},${y0 + k} V${y1 - k} A${k},${k} 0 0 1 ${x1 - k},${y1} H${cx}`;
      const left = `M${cx},${y0} H${x0 + k} A${k},${k} 0 0 0 ${x0},${y0 + k} V${y1 - k} A${k},${k} 0 0 0 ${x0 + k},${y1} H${cx}`;
      ['dR', 'sR'].forEach((id) => q(id).setAttribute('d', right));
      ['dL', 'sL'].forEach((id) => q(id).setAttribute('d', left));
      ring.setAttribute('viewBox', `0 0 ${w} ${h}`);
    };

    const play = () => {
      anims.forEach((x) => x.cancel());
      anims = [];
      stage.classList.remove('bs-pre');
      ringPaths();
      if (reduce) {
        [q('g1'), q('g2')].forEach((g) => ((g as HTMLElement).style.opacity = '0'));
        a(q('pack'), [{ opacity: 0 }, { opacity: 1 }], 240, 0, 'linear');
        return;
      }
      const b = motion.breath * 1000;
      // 1. The past rises from below; its stack drops away faster than it rises
      a(q('g1'), [{ transform: 'translateY(7px) scale(.97)', opacity: 1 }, { transform: 'translateY(22px) scale(.94)', opacity: 0 }], 460, b + 80);
      a(q('g2'), [{ transform: 'translateY(14px) scale(.94)', opacity: 1 }, { transform: 'translateY(32px) scale(.9)', opacity: 0 }], 460, b + 40);
      a(q('own'), [{ transform: 'translateY(28px) scale(.96)' }, { transform: 'none' }], S.glide.ms, b, S.glide.easing);
      // Its artwork: the Curatr mark's quarters turn into place; the mint corner lands last (the one pop)
      ['m1', 'm2', 'm3'].forEach((id, i) =>
        a(q(id), [{ transform: 'rotate(-90deg) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.glide.ms, b + 260 + i * 90, S.glide.easing),
      );
      a(q('m4'), [{ transform: 'rotate(-90deg) scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], S.pop.ms, b + 560, S.pop.easing);
      a(q('tag'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 240, b + 520);
      drawLines(q('own'), b + 600);

      // 2–4. The present arrives from the right; lines draw as it settles; its icon lights mint on matching
      (['news', 'voice', 'event'] as const).forEach((id) => {
        const at = T[id], card = q(id);
        a(card, [{ transform: `translateX(${motion.arrive}px) scale(.98)`, opacity: 0, offset: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], S.dock.ms, at, S.dock.easing);
        drawLines(card, at + 250);
        const ic = card.querySelector('.bs-ic');
        if (ic) a(ic, [{ fill: ICON, stroke: ICON, opacity: 0 }, { fill: MINT, stroke: MINT, opacity: 1, offset: 0.3 }, { fill: MINT, stroke: MINT, offset: 0.5 }, { fill: ICON, stroke: ICON, opacity: 1 }], 900, at + 200);
      });

      // 5. A held breath, then the line draws round both sides from the top and meets at the bottom
      const t5 = T.event + S.dock.ms * 0.6 + motion.hold * 1000;
      [q('dL'), q('dR')].forEach((p) =>
        a(p, [{ strokeDasharray: '1000 1000', strokeDashoffset: 1000 }, { strokeDasharray: '1000 1000', strokeDashoffset: 0 }], 900, t5, easeCss.inOut),
      );
      // Coda: one faint glint rises up both sides from the meeting point and fades
      [q('sL'), q('sR')].forEach((p) =>
        a(p, [{ strokeDasharray: '36 964', strokeDashoffset: -964, opacity: 0 }, { opacity: 0.6, offset: 0.2 }, { opacity: 0.6, offset: 0.75 }, { strokeDasharray: '36 964', strokeDashoffset: 0, opacity: 0 }], 1500, t5 + 950, easeCss.inOut),
      );
    };

    // Plays each time 40% comes into view after leaving; pauses off-screen
    let armed = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        if (e.intersectionRatio >= motion.inView && armed) { armed = false; play(); return; }
        if (!e.isIntersecting) { armed = true; anims.forEach((x) => x.pause()); }
        else anims.forEach((x) => x.playState === 'paused' && x.play());
      },
      { threshold: [0, motion.inView] },
    );
    io.observe(stage);
    const ro = new ResizeObserver(() => { if (!stage.classList.contains('bs-pre')) ringPaths(); });
    ro.observe(q('pack'));

    const replay = () => { haptic('tick'); play(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); replay(); } };
    stage.addEventListener('click', replay);
    stage.addEventListener('keydown', key);
    return () => {
      io.disconnect(); ro.disconnect();
      stage.removeEventListener('click', replay);
      stage.removeEventListener('keydown', key);
      anims.forEach((x) => x.cancel());
    };
  }, []);

  const lines = (short: number) => (
    <div className="bs-lines"><i /><i /><i style={{ width: `${short}%` }} /></div>
  );

  return (
    <div ref={root} className="bs-stage bs-pre" role="img" tabIndex={0} aria-label={`${LABEL} Tap to replay.`}>
      <div className="bs-col">
        <div className="bs-pack" data-k="pack">
          <svg className="bs-ring" data-k="ring" aria-hidden="true">
            <path className="bs-draw" data-k="dL" pathLength={1000} />
            <path className="bs-draw" data-k="dR" pathLength={1000} />
            <path className="bs-shine" data-k="sL" pathLength={1000} />
            <path className="bs-shine" data-k="sR" pathLength={1000} />
          </svg>
          <div style={{ position: 'relative' }}>
            <div className="bs-ghost" data-k="g2" />
            <div className="bs-ghost" data-k="g1" />
            <div className="bs-card" data-k="own">
              <div className="bs-art">
                <svg className="bs-mark" viewBox="0 0 148.99 148.37" aria-hidden="true">
                  <path data-k="m1" d="M0,71.47h39.08c1.51-16.97,15.28-30.42,32.4-31.42V0c-18.95,0-37.14,7.54-50.54,20.93C7.54,34.33,0,52.53,0,71.47Z" />
                  <path data-k="m2" d="M39.02,76.89H0c0,18.95,7.54,37.14,20.93,50.54,13.4,13.4,31.59,20.93,50.54,20.93v-39.25c-17.39-1.02-31.32-14.88-32.46-32.23Z" />
                  <path data-k="m3" d="M77.52,108.95v39.42h0c39.47,0,71.47-32,71.47-71.47h0s-40.95,0-40.95,0c-1.1,16.71-14.05,30.17-30.53,32.06Z" />
                  <path data-k="m4" className="bs-hero" d="M77.52,0h0c0,39.47,32,71.47,71.47,71.47h0V0h-71.47Z" />
                </svg>
              </div>
              <div className="bs-body">
                <span className="bs-tag" data-k="tag">From the archive</span>
                {lines(SHORT.own)}
              </div>
            </div>
          </div>
          <div className="bs-card bs-row" data-k="news">
            <svg className="bs-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path className="bs-cut" d="M14 2v4a2 2 0 0 0 2 2h4" /></svg>
            {lines(SHORT.news)}
          </div>
          <div className="bs-card bs-row" data-k="voice">
            <svg className="bs-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></svg>
            {lines(SHORT.voice)}
          </div>
          <div className="bs-card bs-row" data-k="event">
            <svg className="bs-ic" viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2" /><path className="bs-cut" d="M3 10h18" /></svg>
            {lines(SHORT.event)}
          </div>
        </div>
      </div>
    </div>
  );
}

export default BlendScene;
