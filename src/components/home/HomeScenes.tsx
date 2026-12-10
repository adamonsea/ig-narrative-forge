// @ts-nocheck -- scene choreography ported 1:1 from the approved demo; typed engine above
import { useEffect, useRef } from 'react';
import { cssSprings, easeCss, motion as M } from '@/lib/motion';
import { haptic } from '@/lib/haptics';
import './HomeScenes.css';

/**
 * Homepage scenes (motion system, Phase 4). Pattern copied from BlendScene: play once when 40% in view,
 * replay on re-entry or tap, pause off-screen, never loop; one thing moves at a time; a fine line draws
 * round the finished frame from top centre and meets at the bottom, one glint, then rest.
 * Markup is fixed, trusted HTML (no user content). Do not change timings here: they come from motion.ts.
 */
type Ctx = {
  q: (k: string) => HTMLElement;
  a: (el: Element, frames: Keyframe[], ms: number, delay?: number, easing?: string) => Animation;
  later: (fn: () => void, ms: number) => void;
  lines: (card: Element, delay: number) => void;
  light: (ic: Element | null, at: number) => void;
  dock: (el: Element, at: number) => Animation;
  ring: (pack: HTMLElement, at: number, h?: number) => void; // reflection ending (name kept)
};
type Run = ((c: Ctx, b: number) => void) & { final?: (c: Ctx) => void };

let S: ReturnType<typeof cssSprings>;
const EASE_OUT = easeCss.out, EASE_IO = easeCss.inOut;
let MINT = '', ICON = '', SOFT = '';

function Scene({ html, label, run, mini }: { html: string; label: string; run: Run; mini?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stage = root.current;
    if (!stage) return;
    S = cssSprings();
    const css = getComputedStyle(stage);
    MINT = `hsl(${css.getPropertyValue('--scene-mint').trim()})`;
    ICON = `hsl(${css.getPropertyValue('--scene-icon').trim()})`;
    SOFT = `hsl(${css.getPropertyValue('--scene-soft').trim()})`;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let anims: Animation[] = [];
    let timers: number[] = [];
    const q = (k: string) => stage.querySelector(`[data-k="${k}"]`) as HTMLElement;
    const c: Ctx = {
      q,
      a(el, frames, ms, delay = 0, easing = EASE_OUT) {
        const an = el.animate(frames, { duration: ms, delay, easing, fill: 'both' });
        anims.push(an);
        return an;
      },
      later(fn, ms) { timers.push(window.setTimeout(fn, ms)); },
      lines(card, delay) {
        card.querySelectorAll('.lines i').forEach((l, i) => c.a(l, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 320, delay + i * 60));
      },
      light(ic, at) {
        if (!ic) return;
        c.a(ic, [{ fill: ICON, stroke: ICON }, { fill: MINT, stroke: MINT, offset: 0.3 }, { fill: MINT, stroke: MINT, offset: 0.5 }, { fill: ICON, stroke: ICON }], 900, at);
      },
      dock(el, at) {
        return c.a(el, [{ transform: `translateX(${M.arrive}px) scale(.98)`, opacity: 0, offset: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], S.dock.ms, at, S.dock.easing);
      },
      ring(pack, at) {
        // No frame: one soft reflection crosses each surface in turn (only those still showing).
        const els = [...pack.querySelectorAll<HTMLElement>('.card,.src,.tile,.vote,.pic')]
          .filter((el) => el.getAnimations().every((an) => {
            const kf = (an.effect as KeyframeEffect | null)?.getKeyframes?.() ?? [];
            const last = kf[kf.length - 1] as { opacity?: string | number } | undefined;
            return !last || last.opacity === undefined || Number(last.opacity) > 0;
          }));
        els.forEach((el, i) => {
          let s = el.querySelector(':scope > .sheen') as HTMLElement | null;
          if (!s) { s = document.createElement('span'); s.className = 'sheen'; el.appendChild(s); }
          c.a(s, [{ transform: 'translateX(-140%) skewX(-18deg)', opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { transform: 'translateX(260%) skewX(-18deg)', opacity: 0 }], 1100, at + i * 90, EASE_IO);
        });
      },
    };
    const play = () => {
      anims.forEach((x) => x.cancel()); anims = [];
      timers.forEach(clearTimeout); timers = [];
      stage.classList.remove('pre');
      run(c, M.breath * 1000);
      if (reduce) {
        anims.forEach((x) => x.finish());
        timers.forEach(clearTimeout); timers = [];
        run.final?.(c);
        c.a(q('pack'), [{ opacity: 0 }, { opacity: 1 }], 240, 0, 'linear');
      }
    };
    let armed = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e) return;
      if (e.intersectionRatio >= M.inView && armed) { armed = false; play(); return; }
      if (!e.isIntersecting) { armed = true; anims.forEach((x) => x.pause()); }
      else anims.forEach((x) => x.playState === 'paused' && x.play());
    }, { threshold: [0, M.inView] });
    io.observe(stage);
    const replay = () => { haptic('tick'); play(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); replay(); } };
    stage.addEventListener('click', replay);
    stage.addEventListener('keydown', key);
    return () => {
      io.disconnect();
      stage.removeEventListener('click', replay);
      stage.removeEventListener('keydown', key);
      anims.forEach((x) => x.cancel());
      timers.forEach(clearTimeout);
    };
  }, [run]);
  return (
    <div className="hs-glow">
      <div
        ref={root}
        className={`hs stage pre${mini ? ' mini' : ''}`}
        role="img"
        tabIndex={0}
        aria-label={`${label} Tap to replay.`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}

// ---- SourcesScene ----
const html_sources = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"card counter\" data-k=\"head\"><span class=\"tag\">Found today</span><span class=\"num\" data-k=\"num\">0</span></div><div class=\"srcs\"><div class=\"src\" data-k=\"s0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg></div><div class=\"src\" data-k=\"s1\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"5\" cy=\"19\" r=\"2.2\" stroke=\"none\"/><path class=\"arc\" d=\"M4 11a9 9 0 0 1 9 9\"/><path class=\"arc\" d=\"M4 4a16 16 0 0 1 16 16\"/></svg></div><div class=\"src\" data-k=\"s2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg></div><div class=\"src\" data-k=\"s3\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"8.5\" y=\"2\" width=\"7\" height=\"12\" rx=\"3.5\"/><path class=\"arc\" d=\"M5 11a7 7 0 0 0 14 0M12 18v4\"/></svg></div><div class=\"src\" data-k=\"s4\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\"/></svg></div></div><div class=\"inbox\" data-k=\"inbox\"><div class=\"card row inc\" data-k=\"c0\" data-src=\"0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:54%\"></i></div></div><div class=\"card row inc\" data-k=\"c1\" data-src=\"2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:68%\"></i></div></div><div class=\"card row inc\" data-k=\"c2\" data-src=\"4\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:47%\"></i></div></div><div class=\"card row inc\" data-k=\"c3\" data-src=\"1\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"5\" cy=\"19\" r=\"2.2\" stroke=\"none\"/><path class=\"arc\" d=\"M4 11a9 9 0 0 1 9 9\"/><path class=\"arc\" d=\"M4 4a16 16 0 0 1 16 16\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:61%\"></i></div></div><div class=\"card row inc\" data-k=\"c4\" data-src=\"3\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"8.5\" y=\"2\" width=\"7\" height=\"12\" rx=\"3.5\"/><path class=\"arc\" d=\"M5 11a7 7 0 0 0 14 0M12 18v4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:72%\"></i></div></div><div class=\"card row inc\" data-k=\"c5\" data-src=\"0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:50%\"></i></div></div><div class=\"card row inc\" data-k=\"c6\" data-src=\"2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:58%\"></i></div></div></div></div></div>";
// eslint-disable-next-line
const run_sources: Run = (c, b) => {
  const { q, a } = c, num=q('num'), pack=q('pack'), inbox=q('inbox'), H=96, G=14;
  const cards=[...inbox.querySelectorAll<HTMLElement>('.inc')], tiles=[0,1,2,3,4].map(i=>q('s'+i));
  const T=[850,1300,1700,2050,2350,2600,2820];          // deliveries gather pace
  const V=[0,6,15,23,34,41,52,67];                       // each delivery brings several stories
  num.textContent='0';
  a(q('head'),[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b);
  tiles.forEach((t,i)=>a(t,[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b+150+i*M.stagger*1000));
  const ib=inbox.getBoundingClientRect(), slotY=n=>n*(H+G);
  const pos=cards.map(()=>-1);                            // current slot of each card
  cards.forEach((card,n)=>{
    const at=T[n], src=+card.dataset.src, tr=tiles[src].getBoundingClientRect();
    const dx=(tr.left+tr.width/2)-(ib.left+ib.width/2), dy=(tr.top+tr.height/2)-(ib.top+H/2);
    // the source lights as it delivers
    c.light(tiles[src].querySelector('.ic'),at-120);
    // the story drops out of its source into the top slot
    a(card,[{transform:`translate(${dx}px,${dy}px) scale(.3)`,opacity:0,offset:0},{opacity:1,offset:.35},{transform:'translate(0,0) scale(1)',opacity:1}],S.dock.ms,at,S.dock.easing);
    c.lines(card,at+200);
    // everything already in the list moves down one; the fourth leaves the bottom
    for(let j=0;j<n;j++){
      const from=pos[j], to=from+1; if(from<0||from>2)continue;
      const leave=to>2;
      a(cards[j],[{transform:`translateY(${slotY(from)}px)`,opacity:1},{transform:`translateY(${slotY(to)+(leave?12:0)}px)`,opacity:leave?0:1}],leave?Math.round(460*M.exitScale):S.glide.ms,at,leave?EASE_OUT:S.glide.easing);
      pos[j]=to;
    }
    pos[n]=0;
    const from=V[n],to=V[n+1];for(let k=1;k<=6;k++)c.later(()=>{num.textContent=Math.round(from+(to-from)*k/6)},at+100+k*40);
  });
  c.ring(pack,T[6]+S.dock.ms*.6+M.hold*1000);
};
run_sources.final = (c) => { c.q('num').textContent = '67'; };
export const SourcesScene = () => <Scene html={html_sources} label="Five kinds of source, a news site, a feed, an events page, a podcast and a leading voice, each light up as they deliver stories into an incoming list, while the count of stories found today climbs." run={run_sources} />;

// ---- FilterScene ----
const html_filter = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"card row\" data-k=\"f0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:61%\"></i></div></div><div class=\"card row\" data-k=\"f1\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:44%\"></i></div></div><div class=\"card row\" data-k=\"f2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:73%\"></i></div></div><div class=\"card row\" data-k=\"f3\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:56%\"></i></div></div><div class=\"card row\" data-k=\"f4\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:49%\"></i></div></div></div></div>";
// eslint-disable-next-line
const run_filter: Run = (c, b) => {
  const { q, a } = c, r=[0,1,2,3,4].map(i=>q('f'+i)), gap=12;
  r.forEach((x,i)=>{c.dock(x,b+i*M.stagger*1000);c.lines(x,b+250+i*M.stagger*1000)});
  const exit=Math.round(460*M.exitScale);
  [[1,1350],[3,1750]].forEach(([i,at])=>a(r[i],[{transform:'none',opacity:1},{transform:'translateY(18px) scale(.96)',opacity:0}],exit,at));
  const h1=r[1].offsetHeight+gap,h3=r[3].offsetHeight+gap, t=2150;
  a(r[2],[{transform:'none'},{transform:`translateY(${-h1}px)`}],S.glide.ms,t,S.glide.easing);
  a(r[4],[{transform:'none'},{transform:`translateY(${-(h1+h3)}px)`}],S.glide.ms,t+90,S.glide.easing);
  [0,2,4].forEach((i,n)=>c.light(r[i].querySelector('.ic'),t+450+n*140));
  c.ring(q('pack'),t+450+280+M.hold*1000+300,q('pack').offsetHeight-h1-h3);
};
export const FilterScene = () => <Scene html={html_filter} label="Five stories arrive, two irrelevant ones fall away, and the three that matter close up." run={run_filter} />;

// ---- WrittenScene ----
const html_written = "<div class=\"col\"><div class=\"pack stack\" data-k=\"pack\"><div class=\"card raw\" data-k=\"raw\"><div class=\"lines\"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i style=\"width:62%\"></i><i></i><i></i><i></i><i style=\"width:38%\"></i><i></i></div></div><div class=\"card\" data-k=\"clean\"><div class=\"art w-art\" data-k=\"art\"><svg viewBox=\"0 0 340 120\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><circle class=\"sun\" data-k=\"sun\" cx=\"252\" cy=\"46\" r=\"20\"/><path class=\"hill\" data-k=\"h1\" d=\"M0 120V78c46-26 96-34 150-14s104 22 190-8v64Z\"/><path class=\"hill2\" data-k=\"h2\" d=\"M0 120V98c70-18 140-20 210-4s92 10 130 2v24Z\"/></svg></div><div class=\"w-body\"><span class=\"tag w-tag\" data-k=\"tag\"><svg viewBox=\"0 0 24 24\"><path d=\"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7\"/><path d=\"M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7\"/></svg>Linked to source</span><div class=\"lines\" data-k=\"cl\"><i></i><i></i><i style=\"width:58%\"></i></div></div></div></div></div>";
// eslint-disable-next-line
const run_written: Run = (c, b) => {
  const { q, a } = c, raw=q('raw'), ls=[...raw.querySelectorAll<HTMLElement>('.lines i')];
  a(q('clean'),[{opacity:0},{opacity:0}],1,0);
  a(raw,[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b);
  ls.forEach((l,i)=>a(l,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],260,b+120+i*30));
  // condense: lines shorten from the right, one quick pass
  const t1=1300; ls.forEach((l,i)=>a(l,[{transform:'scaleX(1)',opacity:1},{transform:'scaleX(.15)',opacity:0}],300,t1+i*35,EASE_OUT));
  a(raw,[{transform:'none',opacity:1},{transform:'translateY(18px) scale(.96)',opacity:0}],Math.round(460*M.exitScale),t1+520);
  const t2=t1+700;
  a(q('clean'),[{transform:'translateY(28px) scale(.96)',opacity:0},{transform:'none',opacity:1}],S.glide.ms,t2,S.glide.easing);
  a(q('h1'),[{transform:'translateY(40px)'},{transform:'none'}],S.glide.ms,t2+200,S.glide.easing);
  a(q('h2'),[{transform:'translateY(30px)'},{transform:'none'}],S.glide.ms,t2+300,S.glide.easing);
  const sun=q('sun');sun.style.transformBox='fill-box';sun.style.transformOrigin='center';
  a(sun,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,t2+560,S.pop.easing);
  c.lines(q('clean'),t2+420);
  a(q('tag'),[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],240,t2+760);
  c.ring(q('pack'),t2+760+240+M.hold*1000);
};
export const WrittenScene = () => <Scene html={html_written} label="A dense original story condenses and is replaced by a clean illustrated story linked to its source." run={run_written} />;

// ---- EditorScene ----
const html_editor = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"card row\" data-k=\"e1\"><span class=\"ed-ic\"><svg class=\"ic\" data-k=\"pend\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg><svg class=\"ic ok\" data-k=\"ok\" viewBox=\"0 0 24 24\" style=\"opacity:0\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><path class=\"cut\" d=\"m8 12 3 3 5-6\"/></svg></span><div class=\"lines\"><i></i><i></i><i style=\"width:64%\"></i></div></div><div class=\"card row\" data-k=\"e2\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg></span><div class=\"lines\"><i></i><i></i><i style=\"width:41%\"></i></div></div><div class=\"card row\" data-k=\"e3\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg></span><div class=\"lines\"><i></i><i></i><i style=\"width:57%\"></i></div></div><div class=\"card row back\" data-k=\"e4\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg></span><div class=\"lines\"><i></i><i></i><i style=\"width:69%\"></i></div></div></div></div>";
// eslint-disable-next-line
const run_editor: Run = (c, b) => {
  const { q, a } = c, e=[1,2,3,4].map(i=>q('e'+i)), gap=12;
  e[3].style.top=e[2].offsetTop+'px';
  [0,1,2].forEach(i=>{a(e[i],[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b+i*M.stagger*1000);c.lines(e[i],b+150+i*M.stagger*1000)});
  a(e[3],[{opacity:0},{opacity:0}],1,0);
  a(q('pend'),[{opacity:1},{opacity:0}],160,950);
  q('ok').style.transformOrigin='center';a(q('ok'),[{transform:'scale(.5)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,950,S.pop.easing);
  a(e[1],[{transform:'none',opacity:1},{transform:`translateX(${-M.arrive}px)`,opacity:0}],Math.round(460*M.exitScale),1650);
  const up=e[2].offsetTop-e[1].offsetTop;
  a(e[2],[{transform:'none'},{transform:`translateY(${-up}px)`}],S.glide.ms,2050,S.glide.easing);
  c.dock(e[3],2550);c.lines(e[3],2800);
  c.ring(q('pack'),2550+S.dock.ms*.6+M.hold*1000);
};
export const EditorScene = () => <Scene html={html_editor} label="One story is approved, another is spiked, the next moves up and a backlog story drips in." run={run_editor} />;

// ---- PublishScene ----
const html_publish = "<div class=\"col wide\"><div class=\"pack\" data-k=\"pack\" style=\"gap:0\"><svg class=\"links\" data-k=\"links\" aria-hidden=\"true\"></svg><div class=\"card story\" data-k=\"story\"><div class=\"art p-art\"><svg viewBox=\"0 0 240 64\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><path class=\"hill\" d=\"M0 64V40c34-18 72-22 112-8s78 14 128-6v38Z\"/><path class=\"hill2\" d=\"M0 64V54c50-10 100-12 150-2s62 6 90 0v12Z\"/></svg></div><div class=\"p-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:52%\"></i></div></div></div><div class=\"tiles\"><div class=\"tile\" data-k=\"t0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"5\" y=\"2\" width=\"14\" height=\"20\" rx=\"2.5\"/><path class=\"cut\" d=\"M10 18h4\"/></svg></div><div class=\"tile\" data-k=\"t1\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><path class=\"cut\" d=\"m22 7-10 6L2 7\"/></svg></div><div class=\"tile\" data-k=\"t2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path class=\"cut\" d=\"M3 9h18M9 21V9\"/></svg></div><div class=\"tile\" data-k=\"t3\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path class=\"cut\" d=\"m21 15-4.5-4.5L6 21\"/><circle class=\"cut\" cx=\"9\" cy=\"9\" r=\"1.6\"/></svg></div><div class=\"tile\" data-k=\"t4\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M12 2.5l2.3 6.4 6.7 2.3-6.7 2.4L12 20l-2.3-6.4L3 11.2l6.7-2.3Z\"/></svg></div></div></div></div>";
// eslint-disable-next-line
const run_publish: Run = (c, b) => {
  const { q, a } = c, pack=q('pack'), story=q('story'), svg=q('links'), tiles=[0,1,2,3,4].map(i=>q('t'+i));
  const pr=pack.getBoundingClientRect(), sr=story.getBoundingClientRect();
  const sx=sr.left-pr.left+sr.width/2, sy=sr.bottom-pr.top;
  svg.setAttribute('width',pr.width);svg.setAttribute('height',pr.height);svg.setAttribute('viewBox',`0 0 ${pr.width} ${pr.height}`);
  svg.innerHTML='';
  a(story,[{transform:'translateY(28px) scale(.96)',opacity:0},{transform:'none',opacity:1}],S.glide.ms,b,S.glide.easing);
  c.lines(story,b+300);
  const T=[1000,1420,1780,2080,2320];
  tiles.forEach((t,i)=>{
    const tr=t.getBoundingClientRect(), tx=tr.left-pr.left+tr.width/2, ty=tr.top-pr.top, my=(sy+ty)/2;
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',`M${sx},${sy} C${sx},${my} ${tx},${my} ${tx},${ty}`);p.setAttribute('pathLength','1000');svg.appendChild(p);
    a(p,[{strokeDasharray:'1000 1000',strokeDashoffset:1000},{strokeDasharray:'1000 1000',strokeDashoffset:0}],260,T[i]);
    a(t,[{transform:'translateY(-16px)',opacity:0},{transform:'none',opacity:1}],S.dock.ms,T[i]+180,S.dock.easing);
    c.light(t.querySelector('.ic'),T[i]+300);
  });
  c.ring(pack,T[4]+S.dock.ms*.6+M.hold*1000);
};
export const PublishScene = () => <Scene html={html_publish} label="One story goes out to a feed, a newsletter, a site widget, social carousels, and ChatGPT and Claude." run={run_publish} />;

// ---- IllustratedScene ----
const html_illus = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"strip\"><div class=\"art pic\" data-k=\"i0\"><svg viewBox=\"0 0 60 80\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><path class=\"hill\" data-w1 d=\"M0 50c10-6 20-6 30 0s20 6 30 0V80H0Z\"/><path class=\"hill2\" data-w2 d=\"M0 62c10-5 20-5 30 0s20 5 30 0V80H0Z\"/></svg></div><div class=\"art pic\" data-k=\"i1\"><svg viewBox=\"0 0 60 80\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><rect class=\"hill\" data-b x=\"5\" y=\"38\" width=\"12\" height=\"42\"/><rect class=\"hill2\" data-b x=\"19\" y=\"24\" width=\"14\" height=\"56\"/><rect class=\"hill\" data-b x=\"35\" y=\"44\" width=\"10\" height=\"36\"/><rect class=\"hill2\" data-b x=\"47\" y=\"32\" width=\"9\" height=\"48\"/></svg></div><div class=\"art pic\" data-k=\"i2\"><svg viewBox=\"0 0 60 80\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"42\" cy=\"26\" r=\"8\"/><path class=\"hill\" data-h1 d=\"M0 80V52c10-8 22-10 34-4s18 6 26 0v32Z\"/><path class=\"hill2\" data-h2 d=\"M0 80V66c14-6 28-6 42-1s12 3 18 0v15Z\"/></svg></div></div></div></div>";
// eslint-disable-next-line
const run_illus: Run = (c, b) => {
  const { q, a } = c, t=[q('i0'),q('i1'),q('i2')];
  t.forEach((x,i)=>a(x,[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b+i*M.stagger*1000));
  // sea
  a(t[0].querySelector('[data-w1]'),[{transform:'translateY(30px)'},{transform:'none'}],S.glide.ms,700,S.glide.easing);
  a(t[0].querySelector('[data-w2]'),[{transform:'translateY(24px)'},{transform:'none'}],S.glide.ms,780,S.glide.easing);
  // skyline, building by building
  t[1].querySelectorAll('[data-b]').forEach((r,i)=>a(r,[{transform:'translateY(60px)'},{transform:'none'}],S.glide.ms,1150+i*70,S.glide.easing));
  // hills, then the sun
  a(t[2].querySelector('[data-h1]'),[{transform:'translateY(34px)'},{transform:'none'}],S.glide.ms,1650,S.glide.easing);
  a(t[2].querySelector('[data-h2]'),[{transform:'translateY(26px)'},{transform:'none'}],S.glide.ms,1730,S.glide.easing);
  const sun=t[2].querySelector<SVGElement>('[data-sun]')!;sun.style.transformBox='fill-box';sun.style.transformOrigin='center';
  a(sun,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,2050,S.pop.easing);
  c.ring(q('pack'),2050+400+M.hold*1000);
};
export const IllustratedScene = () => <Scene html={html_illus} label="Three story pictures settle into place one after another: a sea, a skyline and hills with a rising sun." run={run_illus} mini />;

// ---- PlayModeScene ----
const html_play = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"deck\"><div class=\"card m-card d3\" data-k=\"p3\"><div class=\"art m-art\"><svg viewBox=\"0 0 240 90\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"176\" cy=\"34\" r=\"15\"/><path class=\"hill\" data-h1 d=\"M0 90V58c34-20 72-26 112-10s78 16 128-6v48Z\"/><path class=\"hill2\" data-h2 d=\"M0 90V74c52-14 104-15 156-3s58 8 84 2v17Z\"/></svg></div><div class=\"m-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:49%\"></i></div></div></div><div class=\"card m-card d2\" data-k=\"p2\"><div class=\"stamp down\" data-k=\"sd\"><svg class=\"th flip\" viewBox=\"0 0 24 24\"><path d=\"M7 10v12\"/><path d=\"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z\"/></svg></div><div class=\"art m-art\"><svg viewBox=\"0 0 240 90\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"176\" cy=\"34\" r=\"15\"/><path class=\"hill\" data-h1 d=\"M0 90V58c34-20 72-26 112-10s78 16 128-6v48Z\"/><path class=\"hill2\" data-h2 d=\"M0 90V74c52-14 104-15 156-3s58 8 84 2v17Z\"/></svg></div><div class=\"m-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:71%\"></i></div></div></div><div class=\"card m-card d1\" data-k=\"p1\"><div class=\"stamp up\" data-k=\"su\"><svg class=\"th \" viewBox=\"0 0 24 24\"><path d=\"M7 10v12\"/><path d=\"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z\"/></svg></div><div class=\"art m-art\"><svg viewBox=\"0 0 240 90\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"176\" cy=\"34\" r=\"15\"/><path class=\"hill\" data-h1 d=\"M0 90V58c34-20 72-26 112-10s78 16 128-6v48Z\"/><path class=\"hill2\" data-h2 d=\"M0 90V74c52-14 104-15 156-3s58 8 84 2v17Z\"/></svg></div><div class=\"m-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:56%\"></i></div></div></div></div><div class=\"votes\"><span class=\"vote\" data-k=\"vd\"><svg class=\"th flip\" viewBox=\"0 0 24 24\"><path d=\"M7 10v12\"/><path d=\"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z\"/></svg></span><span class=\"vote\" data-k=\"vu\"><svg class=\"th \" viewBox=\"0 0 24 24\"><path d=\"M7 10v12\"/><path d=\"M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z\"/></svg></span></div></div></div>";
// eslint-disable-next-line
const run_play: Run = (c, b) => {
  // A fanned deck (the joy of Play Mode): swipe right with a thumbs up, then left with a thumbs down.
  // Paced for the eye: a slow drag, a held beat with the verdict, then the card leaves with a tilt.
  const { q, a } = c, d=[q('p1'),q('p2'),q('p3')], LIGHT=SOFT;
  const slot=['translateX(0) rotate(0deg) scale(1)','translateX(-22px) rotate(-7deg) scale(.95)','translateX(22px) rotate(7deg) scale(.9)'];
  d.forEach((x,i)=>a(x,[{transform:`translateY(${M.rise*2}px) ${slot[i]}`,opacity:0},{transform:slot[i],opacity:1}],520,b+i*120));
  d.forEach((x,i)=>c.lines(x,b+300+i*80));
  [q('vd'),q('vu')].forEach((v,i)=>a(v,[{opacity:0,transform:`translateY(${M.rise}px)`},{opacity:1,transform:'none'}],420,b+500+i*80));
  const su=q('su'), sd=q('sd'), vdt=q('vd').querySelector('.th');
  const fl=(el,at)=>a(el,[{fill:ICON,stroke:ICON},{fill:LIGHT,stroke:LIGHT,offset:.3},{fill:LIGHT,stroke:LIGHT,offset:.6},{fill:ICON,stroke:ICON}],1200,at);
  // 1. right
  a(d[0],[{transform:slot[0]},{transform:'translateX(56px) rotate(8deg) scale(1)'}],800,1300,EASE_OUT);
  a(su,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,1650,S.pop.easing);
  c.light(q('vu').querySelector('.th'),1650);
  a(d[0],[{transform:'translateX(56px) rotate(8deg) scale(1)',opacity:1},{transform:'translateX(170%) rotate(22deg) scale(1)',opacity:0}],700,2500,EASE_IO);
  a(d[1],[{transform:slot[1]},{transform:slot[0]}],S.glide.ms,2750,S.glide.easing);
  a(d[2],[{transform:slot[2]},{transform:slot[1]}],S.glide.ms,2850,S.glide.easing);
  // 2. left
  a(d[1],[{transform:slot[0]},{transform:'translateX(-56px) rotate(-8deg) scale(1)'}],800,3700,EASE_OUT);
  a(sd,[{transform:'scale(.6)',opacity:0},{transform:'none',opacity:1}],320,4050,EASE_OUT);
  fl(vdt,4050);
  a(d[1],[{transform:'translateX(-56px) rotate(-8deg) scale(1)',opacity:1},{transform:'translateX(-170%) rotate(-22deg) scale(1)',opacity:0}],700,4900,EASE_IO);
  a(d[2],[{transform:slot[1]},{transform:slot[0]}],S.glide.ms,5150,S.glide.easing);
  c.ring(q('pack'),5150+S.glide.ms*.6+M.hold*1000);
};
export const PlayModeScene = () => <Scene html={html_play} label="A reader swipes one story right with a thumbs up and the next left with a thumbs down, bringing the third forward." run={run_play} mini />;

// ---- QuizScene ----
const html_quiz = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\"><div class=\"card m-card \" data-k=\"qq\"><div class=\"m-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:58%\"></i></div></div></div><div class=\"card ans\" data-k=\"a0\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg></span><div class=\"lines\"><i style=\"width:72%\"></i></div></div><div class=\"card ans\" data-k=\"a1\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg><svg class=\"ic ok\" data-k=\"qok\" viewBox=\"0 0 24 24\" style=\"opacity:0\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><path class=\"cut\" d=\"m8 12 3 3 5-6\"/></svg></span><div class=\"lines\"><i style=\"width:58%\"></i></div></div><div class=\"card ans\" data-k=\"a2\"><span class=\"ed-ic\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"9\"/></svg></span><div class=\"lines\"><i style=\"width:81%\"></i></div></div></div></div>";
// eslint-disable-next-line
const run_quiz: Run = (c, b) => {
  const { q, a } = c;
  a(q('qq'),[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],400,b);
  c.lines(q('qq'),b+200);
  [0,1,2].forEach(i=>{const r=q('a'+i);c.dock(r,800+i*220);c.lines(r,1000+i*220)});
  const pick=q('a1'), pend=pick.querySelector('.ic:not(.ok)'), ok=q('qok');
  ok.style.transformOrigin='center';
  a(pend,[{opacity:1},{opacity:0}],160,1900);
  a(ok,[{transform:'scale(.5)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,1900,S.pop.easing);
  c.ring(q('pack'),1900+400+M.hold*1000);
};
export const QuizScene = () => <Scene html={html_quiz} label="A quiz question appears with three answers, and the right one is picked." run={run_quiz} mini />;

// ---- ArchiveScene ("Your best work, back in play") ----
const html_archive = "<div class=\"col\"><div class=\"pack arc\" data-k=\"pack\"><svg class=\"arc-link\" data-k=\"link\" aria-hidden=\"true\"><path data-k=\"lp\" pathLength=\"1000\"/></svg><div class=\"arc-reel\" data-k=\"reel\"><div class=\"arc-strip\" data-k=\"strip\"><div class=\"card arc-row\"><span class=\"yr\">2019</span><div class=\"lines\"><i></i><i style=\"width:50%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2023</span><div class=\"lines\"><i></i><i style=\"width:67%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2016</span><div class=\"lines\"><i></i><i style=\"width:84%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2021</span><div class=\"lines\"><i></i><i style=\"width:61%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2024</span><div class=\"lines\"><i></i><i style=\"width:78%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2018</span><div class=\"lines\"><i></i><i style=\"width:55%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2022</span><div class=\"lines\"><i></i><i style=\"width:72%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2017</span><div class=\"lines\"><i></i><i style=\"width:89%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2020</span><div class=\"lines\"><i></i><i style=\"width:66%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2015</span><div class=\"lines\"><i></i><i style=\"width:83%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2023</span><div class=\"lines\"><i></i><i style=\"width:60%\"></i></div></div><div class=\"card arc-row\" data-k=\"hit\"><span class=\"yr\">2021</span><div class=\"lines\"><i></i><i style=\"width:77%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2019</span><div class=\"lines\"><i></i><i style=\"width:54%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2024</span><div class=\"lines\"><i></i><i style=\"width:71%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2018</span><div class=\"lines\"><i></i><i style=\"width:88%\"></i></div></div></div></div><div class=\"card arc-abs\" data-k=\"own\"><div class=\"art w-art\"><svg viewBox=\"0 0 340 150\" preserveAspectRatio=\"xMidYMid slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"250\" cy=\"62\" r=\"20\"/><path class=\"hill\" data-h1 d=\"M0 150V96c46-30 96-40 150-18s104 26 190-10v82Z\"/><path class=\"hill2\" data-h2 d=\"M0 150V120c70-22 140-24 210-6s92 12 130 2v34Z\"/></svg></div><div class=\"w-body\"><span class=\"tag\" data-k=\"tag\">From the archive</span><div class=\"lines\"><i></i><i></i><i style=\"width:58%\"></i></div></div></div><div class=\"card row arc-abs\" data-k=\"news\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:46%\"></i></div></div><div class=\"card row arc-abs\" data-k=\"event\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:52%\"></i></div><span class=\"date\" data-k=\"date\">Sat 14</span></div></div></div>";
const run_archive: Run = (c, b) => {
  // Six beats: news arrives; an event arrives with its date; the date lights and a line runs down to a deep
  // archive reel; the reel spins through years of stories and locks on one; that piece is plucked out and
  // rises into the feed, the event making room; it's highlighted and "From the archive" lights. Then the reflection.
  const { q, a } = c, G=16;
  const pack=q('pack'), news=q('news'), ev=q('event'), own=q('own'), reel=q('reel'), strip=q('strip'), hit=q('hit'), date=q('date');
  const hN=news.offsetHeight, hE=ev.offsetHeight, hA=own.offsetHeight;
  const rows=[...strip.children] as HTMLElement[], rH=rows[0].offsetHeight, rStep=rows[1].offsetTop-rows[0].offsetTop;
  const reelH=rH*3+(rStep-rH)*2;
  const evTop=hN+G, stackTop=evTop+hE+72, archTop=hN+G, evFinal=archTop+hA+G;
  news.style.top='0px'; ev.style.top=evTop+'px'; own.style.top=archTop+'px';
  reel.style.top=stackTop+'px'; reel.style.height=reelH+'px';
  pack.style.height=Math.max(stackTop+reelH+40, evFinal+hE)+'px';
  const hitIdx=rows.indexOf(hit), land=-(hitIdx-1)*rStep, startY=-1*rStep;
  const fromY=stackTop+reelH/2-hA/2-archTop;
  // the archive waits below: many stories, quiet
  a(reel,[{opacity:0,transform:'translateY(10px)'},{opacity:.85,transform:'none'}],500,b+200);
  a(strip,[{transform:`translateY(${startY}px)`},{transform:`translateY(${startY}px)`}],10,0);
  // 1. news, 2. an event with its date
  c.dock(news,450); c.lines(news,700);
  c.dock(ev,1150); c.lines(ev,1400);
  // 3. the date lights and a line runs down to the archive
  a(date,[{color:SOFT,backgroundColor:'rgba(255,255,255,.06)'},{color:'#0B1522',backgroundColor:MINT}],320,2000,EASE_OUT);
  const lp=q('lp'), cx=pack.offsetWidth/2, svg=q('link');
  svg.setAttribute('viewBox',`0 0 ${pack.offsetWidth} ${pack.offsetHeight}`);
  lp.setAttribute('d',`M${cx},${evTop+hE} V${stackTop}`);
  a(lp,[{strokeDasharray:'1000 1000',strokeDashoffset:1000,opacity:1},{strokeDasharray:'1000 1000',strokeDashoffset:0,opacity:1}],420,2250,EASE_IO);
  // 4. the reel spins through the years and slows to a stop on the right piece
  a(reel,[{opacity:.85},{opacity:1}],200,2550);
  a(strip,[{transform:`translateY(${startY}px)`},{transform:`translateY(${land}px)`}],1300,2600,'cubic-bezier(.3,0,.12,1)');
  a(hit,[{boxShadow:'0 0 0 0 transparent'},{boxShadow:`0 0 0 2px ${MINT}, 0 0 28px ${MINT.replace(')',' / .45)')}`}],220,3900,EASE_OUT);
  // 5. plucked: it lifts out of the reel and rises into the feed; the event makes room; the reel rests
  a(own,[{transform:`translateY(${fromY}px) scale(.82)`,opacity:0},{transform:`translateY(${fromY}px) scale(.9)`,opacity:1}],260,4150,EASE_OUT);
  a(own,[{transform:`translateY(${fromY}px) scale(.9)`},{transform:'none'}],S.glide.ms,4400,S.glide.easing);
  a(ev,[{transform:'none'},{transform:`translateY(${evFinal-evTop}px)`}],S.glide.ms,4350,S.glide.easing);
  a(lp,[{opacity:1},{opacity:0}],300,4150);
  a(reel,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(24px)'}],420,4450);
  // highlighted as it lands: a mint edge glows and fades, the picture settles, the tag lights
  a(own,[{boxShadow:'0 0 0 1px rgba(255,255,255,.12), 0 18px 45px -12px rgba(6,4,20,.6)'},{boxShadow:`0 0 0 2px ${MINT}, 0 0 56px ${MINT.replace(')',' / .4)')}`,offset:.35},{boxShadow:'0 0 0 1px rgba(255,255,255,.12), 0 18px 45px -12px rgba(6,4,20,.6)'}],1400,4800);
  a(own.querySelector('[data-h1]')!,[{transform:'translateY(50px)'},{transform:'none'}],S.glide.ms,4650,S.glide.easing);
  a(own.querySelector('[data-h2]')!,[{transform:'translateY(40px)'},{transform:'none'}],S.glide.ms,4730,S.glide.easing);
  const sun=own.querySelector<SVGElement>('[data-sun]')!;sun.style.transformBox='fill-box';sun.style.transformOrigin='center';
  a(sun,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,4950,S.pop.easing);
  a(q('tag'),[{opacity:.35},{opacity:1}],300,4850);
  c.lines(own,4900);
  // 6. a held beat, then the reflection
  c.ring(pack,4950+500+M.hold*1000);
};
run_archive.final = (c) => { const d=c.q('date'); d.style.color='#0B1522'; d.style.backgroundColor=MINT; };
export const ArchiveScene = () => <Scene html={html_archive} label="News arrives, then an event. Its date lights up and sets a deep archive of past stories spinning. It stops on one, which is plucked out and slots into the feed between them, highlighted." run={run_archive} />;
