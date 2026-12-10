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
  ring: (pack: HTMLElement, at: number, h?: number) => void;
};
type Run = ((c: Ctx, b: number) => void) & { final?: (c: Ctx) => void };

let S: ReturnType<typeof cssSprings>;
const EASE_OUT = easeCss.out, EASE_IO = easeCss.inOut;
let MINT = '', ICON = '', SOFT = '';
const NS = 'http://www.w3.org/2000/svg';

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
      ring(pack, at, h) {
        let svg = pack.querySelector(':scope > .ring') as SVGSVGElement | null;
        if (!svg) {
          svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
          svg.setAttribute('class', 'ring');
          svg.setAttribute('aria-hidden', 'true');
          svg.innerHTML = '<path class="draw" pathLength="1000"/><path class="draw" pathLength="1000"/><path class="shine" pathLength="1000"/><path class="shine" pathLength="1000"/>';
          pack.appendChild(svg);
        }
        const w = pack.offsetWidth + 20, hh = (h ?? pack.offsetHeight) + 20, k = 20, o = 0.5, cx = w / 2;
        const x0 = o, y0 = o, x1 = w - o, y1 = hh - o;
        const R = `M${cx},${y0} H${x1 - k} A${k},${k} 0 0 1 ${x1},${y0 + k} V${y1 - k} A${k},${k} 0 0 1 ${x1 - k},${y1} H${cx}`;
        const L = `M${cx},${y0} H${x0 + k} A${k},${k} 0 0 0 ${x0},${y0 + k} V${y1 - k} A${k},${k} 0 0 0 ${x0 + k},${y1} H${cx}`;
        svg.setAttribute('width', String(w)); svg.setAttribute('height', String(hh)); svg.setAttribute('viewBox', `0 0 ${w} ${hh}`);
        const p = svg.querySelectorAll('path');
        [p[0], p[2]].forEach((x) => x.setAttribute('d', L));
        [p[1], p[3]].forEach((x) => x.setAttribute('d', R));
        [p[0], p[1]].forEach((x) => c.a(x, [{ strokeDasharray: '1000 1000', strokeDashoffset: 1000 }, { strokeDasharray: '1000 1000', strokeDashoffset: 0 }], 900, at, EASE_IO));
        [p[2], p[3]].forEach((x) => c.a(x, [{ strokeDasharray: '36 964', strokeDashoffset: -964, opacity: 0 }, { opacity: 0.6, offset: 0.2 }, { opacity: 0.6, offset: 0.75 }, { strokeDasharray: '36 964', strokeDashoffset: 0, opacity: 0 }], 1500, at + 950, EASE_IO));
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
  const { q, a } = c, num=q('num'), pack=q('pack'), inbox=q('inbox'), H=84, G=12;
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
const html_publish = "<div class=\"col\"><div class=\"pack\" data-k=\"pack\" style=\"gap:0\"><svg class=\"links\" data-k=\"links\" aria-hidden=\"true\"></svg><div class=\"card story\" data-k=\"story\"><div class=\"art p-art\"><svg viewBox=\"0 0 240 64\" preserveAspectRatio=\"xMidYMax slice\" aria-hidden=\"true\"><path class=\"hill\" d=\"M0 64V40c34-18 72-22 112-8s78 14 128-6v38Z\"/><path class=\"hill2\" d=\"M0 64V54c50-10 100-12 150-2s62 6 90 0v12Z\"/></svg></div><div class=\"p-body\"><div class=\"lines\"><i></i><i></i><i style=\"width:52%\"></i></div></div></div><div class=\"tiles\"><div class=\"tile\" data-k=\"t0\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"5\" y=\"2\" width=\"14\" height=\"20\" rx=\"2.5\"/><path class=\"cut\" d=\"M10 18h4\"/></svg></div><div class=\"tile\" data-k=\"t1\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><path class=\"cut\" d=\"m22 7-10 6L2 7\"/></svg></div><div class=\"tile\" data-k=\"t2\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path class=\"cut\" d=\"M3 9h18M9 21V9\"/></svg></div><div class=\"tile\" data-k=\"t3\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path class=\"cut\" d=\"m21 15-4.5-4.5L6 21\"/><circle class=\"cut\" cx=\"9\" cy=\"9\" r=\"1.6\"/></svg></div><div class=\"tile\" data-k=\"t4\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M12 2.5l2.3 6.4 6.7 2.3-6.7 2.4L12 20l-2.3-6.4L3 11.2l6.7-2.3Z\"/></svg></div></div></div></div>";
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
  const { q, a } = c, d=[q('p1'),q('p2'),q('p3')], LIGHT=SOFT;
  const back=i=>`translateY(${i*15}px) scale(${1-i*.05})`;
  d.forEach((x,i)=>a(x,[{transform:`translateY(${i*15+M.rise}px) scale(${1-i*.05})`,opacity:0},{transform:back(i),opacity:1}],400,b+i*M.stagger*1000));
  d.forEach((x,i)=>c.lines(x,b+200+i*60));
  [q('vd'),q('vu')].forEach((v,i)=>a(v,[{opacity:0,transform:`translateY(${M.rise}px)`},{opacity:1,transform:'none'}],400,b+250+i*60));
  const ex=Math.round(460*M.exitScale), su=q('su'), sd=q('sd');
  // 1. drag right; thumbs up lands on the card and the button lights; the card flies right
  a(d[0],[{transform:back(0)},{transform:'translateX(39px)'}],S.glide.ms,900,S.glide.easing);
  a(su,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,980,S.pop.easing);
  c.light(q('vu').querySelector('.th'),980);
  a(d[0],[{transform:'translateX(39px)',opacity:1},{transform:'translateX(140%)',opacity:0}],ex,1420);
  a(d[1],[{transform:back(1)},{transform:back(0)}],S.glide.ms,1520,S.glide.easing);
  a(d[2],[{transform:back(2)},{transform:back(1)}],S.glide.ms,1580,S.glide.easing);
  // 2. drag left; thumbs down shows; the card flies left
  a(d[1],[{transform:back(0)},{transform:'translateX(-39px)'}],S.glide.ms,2050,S.glide.easing);
  a(sd,[{opacity:0},{opacity:1}],200,2120);
  const vdt=q('vd').querySelector('.th');
  a(vdt,[{fill:ICON,stroke:ICON},{fill:LIGHT,stroke:LIGHT,offset:.3},{fill:LIGHT,stroke:LIGHT,offset:.5},{fill:ICON,stroke:ICON}],900,2120);
  a(d[1],[{transform:'translateX(-39px)',opacity:1},{transform:'translateX(-140%)',opacity:0}],ex,2520);
  a(d[2],[{transform:back(1)},{transform:back(0)}],S.glide.ms,2620,S.glide.easing);
  c.ring(q('pack'),2620+S.glide.ms*.5+M.hold*1000);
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
