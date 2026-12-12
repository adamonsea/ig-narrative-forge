// @ts-nocheck -- scene choreography ported 1:1 from the approved demo; typed engine above
import { useEffect, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarDays, Pin, Clock3 } from 'lucide-react';
import { cssSprings, dur, easeCss, motion as M } from '@/lib/motion';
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
  then: (el: Element, frames: Keyframe[], ms: number, delay?: number, easing?: string) => Animation; // holds only after it starts (for second moves)
  ring: (pack: HTMLElement, at: number, h?: number) => void; // reflection ending (name kept)
};
type Run = ((c: Ctx, b: number) => void) & { final?: (c: Ctx) => void };

let S: ReturnType<typeof cssSprings>;

/** Element box in the scene's own CSS pixels. Pages may shrink scenes with CSS zoom; screen
 *  rects are then zoomed while transforms are not, so taps and arrows would miss their targets. */
const box = (el: Element) => {
  const r = el.getBoundingClientRect(), z = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
  return { left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z };
};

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
      then(el, frames, ms, delay = 0, easing = EASE_OUT) {
        const an = el.animate(frames, { duration: ms, delay, easing, fill: 'forwards' });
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
    stage.dataset.sceneReady = 'true';
    const replay = () => { haptic('tick'); play(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); replay(); } };
    stage.addEventListener('click', replay);
    stage.addEventListener('keydown', key);
    return () => {
      io.disconnect();
      delete stage.dataset.sceneReady;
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

// ---- Shared pieces for the story scenes below (fixed, trusted markup) ----
const I_DOC='<svg class="ic" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path class="cut" d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>';
const I_RSS='<svg class="ic" viewBox="0 0 24 24"><circle cx="5" cy="19" r="2.2" stroke="none"/><path class="arc" d="M4 11a9 9 0 0 1 9 9"/><path class="arc" d="M4 4a16 16 0 0 1 16 16"/></svg>';
const I_CAL='<svg class="ic" viewBox="0 0 24 24"><rect width="18" height="18" x="3" y="4" rx="2"/><path class="cut" d="M3 10h18"/></svg>';
const I_MIC='<svg class="ic" viewBox="0 0 24 24"><rect x="8.5" y="2" width="7" height="12" rx="3.5"/><path class="arc" d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';
const I_MSG='<svg class="ic" viewBox="0 0 24 24"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>';
const I_OK=(k:string,cls='')=>`<svg class="ic ok ${cls}" data-k="${k}" viewBox="0 0 24 24" style="opacity:0"><circle cx="12" cy="12" r="10"/><path class="cut" d="m8 12 3 3 5-6"/></svg>`;
const LN=(...w:number[])=>'<div class="lines">'+w.map(x=>x?`<i style="width:${x}%"></i>`:'<i></i>').join('')+'</div>';
const RISE=(c:Ctx,el:Element,at:number,ms=400)=>c.a(el,[{transform:`translateY(${M.rise}px)`,opacity:0},{transform:'none',opacity:1}],ms,at);
const EXIT_MS=()=>Math.round(460*M.exitScale);

// ---- SourcesScene ("...without hiring one") ----
// Story: night. The clock reads 02:14 and the newsroom is asleep. One source at a time lights and hands one
// story down to the shelf while the clock moves on. At 07:00 the moon gives way to a mint sun and the count
// of stories gathered overnight lights up. One thing moves at a time; the eye follows each story down.
const html_sources = `<div class="col"><div class="pack" data-k="pack"><div class="card sv-head" data-k="head"><span class="ed-ic sv-sky"><svg class="ic" data-k="moon" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg><svg class="ic" data-k="sun" viewBox="0 0 24 24" style="opacity:0"><circle cx="12" cy="12" r="4.5"/><path class="ray" d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></span><span class="sv-time" data-k="time">02:14</span><span class="sv-n"><span class="num" data-k="num">0</span></span></div><div class="srcs">${[I_DOC,I_RSS,I_CAL,I_MIC,I_MSG].map((ic,i)=>`<div class="src" data-k="s${i}">${ic}</div>`).join('')}</div><div class="sv-shelf"><div class="card row" data-k="c0">${I_DOC}${LN(0,0,56)}</div><div class="card row" data-k="c1">${I_CAL}${LN(0,0,68)}</div><div class="card row" data-k="c2">${I_MSG}${LN(0,0,47)}</div></div></div></div>`;
// eslint-disable-next-line
const run_sources: Run = (c, b) => {
  const { q, a } = c, pack=q('pack'), num=q('num'), time=q('time');
  const tiles=[0,1,2,3,4].map(i=>q('s'+i)), cards=[0,1,2].map(i=>q('c'+i));
  const D=[1200,2250,3150], SRC=[0,2,4], CLOCK=['02:14','03:52','05:31'], V=[0,14,27,42];
  time.textContent='02:14'; num.textContent='0';
  RISE(c,q('head'),b);
  tiles.forEach((t,i)=>RISE(c,t,b+150+i*M.stagger*1000));
  cards.forEach((card,n)=>{
    const at=D[n], t=tiles[SRC[n]], tr=box(t), cr=box(card);
    const dx=(tr.left+tr.width/2)-(cr.left+cr.width/2), dy=(tr.top+tr.height/2)-(cr.top+cr.height/2);
    if(n) c.later(()=>{time.textContent=CLOCK[n]},at-450);
    c.light(t.querySelector('.ic'),at-180);                       // the source wakes...
    a(card,[{transform:`translate(${dx}px,${dy}px) scale(.22)`,opacity:0,offset:0},{opacity:1,offset:.3},{transform:'none',opacity:1}],S.dock.ms+180,at,S.dock.easing); // ...and hands one story down
    c.lines(card,at+260);
    for(let k=1;k<=6;k++)c.later(()=>{num.textContent=String(Math.round(V[n]+(V[n+1]-V[n])*k/6))},at+320+k*45);
  });
  // morning: the moon goes, a mint sun rises, the overnight count lights
  const m=4100, sun=q('sun'); sun.style.transformBox='fill-box'; sun.style.transformOrigin='center';
  c.later(()=>{time.textContent='07:00'},m);
  a(q('moon'),[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(8px)'}],300,m);
  a(sun,[{opacity:0,transform:'translateY(10px) scale(.5)'},{opacity:1,transform:'none'}],S.pop.ms,m+140,S.pop.easing);
  a(sun,[{fill:ICON,stroke:ICON},{fill:MINT,stroke:MINT}],300,m+140);
  a(time,[{color:SOFT},{color:'#fff'}],400,m+140);
  a(num,[{color:SOFT},{color:MINT}],400,m+220);
  c.ring(pack,m+220+400+M.hold*1000);
};
run_sources.final = (c) => { c.q('num').textContent='42'; c.q('time').textContent='07:00'; };
export const SourcesScene = () => <Scene html={html_sources} label="Overnight, while the clock runs from 2am to 7am, a news site, an events page and a leading voice each hand a story down. At 7am a sun rises and the count shows 42 stories gathered overnight." run={run_sources} />;

// ---- FilterScene ("Only what matters") ----
// Story: five stories arrive. A mint line reads down the stack. Each one that belongs gets a mint tick as it
// passes; the two that don't are marked (Off topic, Duplicate) and dim. Then they leave, and the three close up.
const F_ROWS=[[I_DOC,62,'k'],[I_CAL,48,'Off topic'],[I_RSS,70,'k'],[I_DOC,55,'Duplicate'],[I_MSG,66,'k']] as const;
const html_filter = `<div class="col"><div class="pack fv" data-k="pack"><span class="fv-beam" data-k="beam"></span>${F_ROWS.map(([ic,w,v],i)=>`<div class="card row" data-k="f${i}"><span class="fv-dim">${ic}</span>${LN(0,0,w)}<span class="fv-end">${v==='k'?I_OK('m'+i):`<span class="fv-flag" data-k="m${i}">${v}</span>`}</span></div>`).join('')}</div></div>`;
// eslint-disable-next-line
const run_filter: Run = (c, b) => {
  const { q, a, then } = c, pack=q('pack'), beam=q('beam'), r=[0,1,2,3,4].map(i=>q('f'+i));
  r.forEach((x,i)=>{c.dock(x,b+i*M.stagger*2000);c.lines(x,b+250+i*M.stagger*2000)});
  const H=pack.offsetHeight, T0=1500, DUR=2200;
  a(beam,[{transform:'translateY(-6px)',opacity:0},{opacity:1,offset:.05},{opacity:1,offset:.93},{transform:`translateY(${H}px)`,opacity:0}],DUR,T0,'linear');
  r.forEach((x,i)=>{
    const at=T0+DUR*((x.offsetTop+x.offsetHeight/2)/H), mk=q('m'+i);
    if(F_ROWS[i][2]==='k'){ mk.style.transformOrigin='center'; a(mk,[{transform:'scale(.4)',opacity:0},{transform:'none',opacity:1}],S.pop.ms,at,S.pop.easing); }
    else {
      a(mk,[{opacity:0,transform:'translateX(10px)'},{opacity:1,transform:'none'}],260,at);
      x.querySelectorAll('.fv-dim,.lines').forEach(el=>then(el,[{opacity:1},{opacity:.35}],300,at));
    }
  });
  // the noise leaves, one then the other, and what matters closes up
  const out=T0+DUR+350;
  [[1,out],[3,out+260]].forEach(([i,at])=>then(r[i],[{transform:'none',opacity:1},{transform:`translateX(${-M.arrive*1.5}px)`,opacity:0}],EXIT_MS(),at));
  const close=out+260+EXIT_MS()+80, d2=r[1].offsetTop-r[2].offsetTop, d4=r[2].offsetTop-r[4].offsetTop;
  then(r[2],[{transform:'none'},{transform:`translateY(${d2}px)`}],S.glide.ms,close,S.glide.easing);
  then(r[4],[{transform:'none'},{transform:`translateY(${d4}px)`}],S.glide.ms,close+90,S.glide.easing);
  c.ring(pack,close+90+S.glide.ms*.6+M.hold*1000);
};
export const FilterScene = () => <Scene html={html_filter} label="Five stories arrive. A line reads down them: three that belong get a tick, one off topic and one duplicate are marked and leave, and the three close up." run={run_filter} />;

// ---- WrittenScene ("Simplified. Illustrated.") ----
// Story: a cluttered original arrives (banner, sidebar, a wall of text). The clutter goes, the text reduces to
// the key points, and a tall picture builds like a print, layer by layer: far hills, a mint sun rising behind
// them, the town, the near ground. The key points draw in and the source link lights.
const W_TOWN=[[38,54],[78,86],[112,64],[150,112],[194,72],[230,96],[268,58],[302,82],[338,66]];
const html_written = `<div class="col"><div class="pack" data-k="pack"><div class="stack"><div class="card raw wv-raw" data-k="raw"><div class="wv-ad" data-k="ad"></div><div class="wv-cols"><div class="lines" data-k="txt">${LN(0,92,0,86,0,95,0,78,0,88,0,64).slice(19,-6)}</div><div class="wv-side" data-k="side"><i></i><i></i><i></i></div></div></div><div class="card" data-k="clean"><div class="art wv-art"><svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><circle class="sun" data-k="sun" cx="292" cy="128" r="36"/><path class="hill" data-k="far" d="M0 300V186c62-42 132-52 204-26s128 30 196-6v146Z"/><g class="wv-town" data-k="town">${W_TOWN.map(([x,h])=>`<rect data-b x="${x}" y="${262-h}" width="${26}" height="${h+40}" rx="3"/>`).join('')}</g><path class="wv-near" data-k="near" d="M0 300V250c82-26 172-30 252-12s108 14 148 4v58Z"/></svg></div><div class="w-body"><div class="lines" data-k="key"><i></i><i></i><i style="width:58%"></i></div><span class="w-tag" data-k="tag"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><span class="tag">Linked to source</span></span></div></div></div></div></div>`;
// eslint-disable-next-line
const run_written: Run = (c, b) => {
  const { q, a, then } = c, raw=q('raw'), clean=q('clean'), txt=[...q('txt').querySelectorAll<HTMLElement>('i')];
  a(clean,[{opacity:0},{opacity:0}],1,0);
  RISE(c,raw,b);
  txt.forEach((l,i)=>a(l,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],240,b+150+i*28));
  // the clutter goes: banner, then sidebar
  then(q('ad'),[{opacity:1,transform:'none'},{opacity:0,transform:`translateY(${-M.rise}px)`}],380,1500);
  then(q('side'),[{opacity:1,transform:'none'},{opacity:0,transform:`translateX(${M.arrive/2}px)`}],380,1800);
  // the wall of text reduces to the key points
  txt.forEach((l,i)=>{ if(i>2) then(l,[{opacity:1},{opacity:0}],240,2150+(i-3)*30); });
  then(raw,[{transform:'none',opacity:1},{transform:'translateY(18px) scale(.96)',opacity:0}],EXIT_MS(),2700);
  // the picture builds like a print, one layer at a time
  const t=2850;
  a(clean,[{transform:'translateY(28px) scale(.97)',opacity:0},{transform:'none',opacity:1}],S.glide.ms,t,S.glide.easing);
  a(q('far'),[{transform:'translateY(70px)'},{transform:'none'}],S.glide.ms,t+250,S.glide.easing);
  a(q('sun'),[{transform:'translateY(110px)',opacity:0},{transform:'none',opacity:1}],900,t+550,EASE_OUT);
  q('town').querySelectorAll('[data-b]').forEach((r,i)=>a(r,[{transform:'translateY(130px)'},{transform:'none'}],S.glide.ms,t+950+i*55,S.glide.easing));
  a(q('near'),[{transform:'translateY(60px)'},{transform:'none'}],S.glide.ms,t+1550,S.glide.easing);
  c.lines(q('key'),t+1850);
  a(q('tag'),[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],260,t+2150);
  c.ring(q('pack'),t+2150+260+M.hold*1000);
};
export const WrittenScene = () => <Scene html={html_written} label="A cluttered original story loses its banner, sidebar and wall of text, and becomes a clean story with a tall picture that builds layer by layer, linked to its source." run={run_written} />;

// ---- EditorScene ("You're still the editor") ----
// Story: the Desk. Live now holds one story; the Story pool holds three. A finger taps Publish on the first:
// it lights mint and the story rises into Live now. The finger taps Skip on the last: it leaves. The one left
// gets its release time: the backlog drips out on its own.
const html_editor = `<div class="col"><div class="pack ev" data-k="pack"><span class="ev-label live" data-k="lt"><span class="ev-dot"></span>Live now</span><div class="card row" data-k="L">${I_DOC}${LN(0,0,52)}</div><span class="ev-label" data-k="pt">Story pool</span><div class="card row" data-k="A">${I_DOC}${LN(0,0,64)}<span class="ev-btn" data-k="pub">Publish</span></div><div class="card row" data-k="B">${I_CAL}${LN(0,0,44)}<span class="ev-pill" data-k="drip"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>2pm</span></div><div class="card row" data-k="C">${I_RSS}${LN(0,0,57)}<span class="ev-btn ghost" data-k="skip">Skip</span></div><span class="ev-tap" data-k="tap"></span></div></div>`;
// eslint-disable-next-line
const run_editor: Run = (c, b) => {
  const { q, a, then } = c, pack=q('pack'), tap=q('tap'), A=q('A'), L=q('L'), B=q('B'), C=q('C'), pub=q('pub'), skip=q('skip');
  [q('lt'),L,q('pt'),A,B,C].forEach((el,i)=>{RISE(c,el,b+i*M.stagger*1500); if(el.classList.contains('card')) c.lines(el,b+150+i*M.stagger*1500);});
  const pr=box(pack), at=(el:Element)=>{const r=box(el);return [r.left-pr.left+r.width/2-24, r.top-pr.top+r.height/2-24];};
  const [x1,y1]=at(pub), [x2,y2]=at(skip), T=(x:number,y:number,s=1)=>`translate(${x}px,${y}px) scale(${s})`;
  const press=(when:number,x:number,y:number)=>then(tap,[{transform:T(x,y)},{transform:T(x,y,.78),offset:.4},{transform:T(x,y)}],320,when);
  // 1. the finger arrives and taps Publish
  a(tap,[{opacity:0,transform:T(x1+30,y1+40,1.15)},{opacity:1,transform:T(x1,y1)}],600,1500,EASE_OUT);
  press(2200,x1,y1);
  then(pub,[{backgroundColor:'rgba(255,255,255,.06)',color:SOFT},{backgroundColor:MINT,color:'#0B1522'}],200,2300);
  // 2. it rises into Live now; Live now and the pool label make room
  const G=parseFloat(getComputedStyle(pack).rowGap)||16, dA=L.offsetTop-A.offsetTop, room=A.offsetHeight+G, mv=2750;
  then(A,[{transform:'none'},{transform:`translateY(${dA}px)`}],S.glide.ms,mv,S.glide.easing);
  then(L,[{transform:'none'},{transform:`translateY(${room}px)`}],S.glide.ms,mv+60,S.glide.easing);
  then(q('pt'),[{transform:'none'},{transform:`translateY(${room}px)`}],S.glide.ms,mv+60,S.glide.easing);
  then(pub,[{opacity:1},{opacity:0}],260,mv+250);
  then(A,[{boxShadow:'0 0 0 1px rgba(255,255,255,.12)'},{boxShadow:`0 0 0 2px ${MINT}, 0 0 40px ${MINT.replace(')',' / .35)')}`,offset:.35},{boxShadow:'0 0 0 1px rgba(255,255,255,.12), 0 18px 45px -12px rgba(6,4,20,.6)'}],1300,mv+350);
  // 3. the finger moves to Skip on the last story; it leaves
  then(tap,[{transform:T(x1,y1)},{transform:T(x2,y2)}],650,3700,EASE_IO);
  press(4450,x2,y2);
  then(skip,[{backgroundColor:'rgba(255,255,255,0)'},{backgroundColor:'rgba(255,255,255,.16)'}],160,4550);
  then(C,[{transform:'none',opacity:1},{transform:`translateX(${-M.arrive*1.5}px)`,opacity:0}],EXIT_MS(),4750);
  then(tap,[{opacity:1},{opacity:0}],300,4800);
  // 4. the one left gets its release time: the backlog drips out on its own
  const dr=5300;
  a(q('drip'),[{opacity:0,transform:'translateX(10px)'},{opacity:1,transform:'none'}],300,dr);
  c.ring(pack,dr+300+M.hold*1000);
};
export const EditorScene = () => <Scene html={html_editor} label="On the Desk, a finger taps Publish and the story rises into Live now, taps Skip and another leaves, and the last story gets its 2pm release time." run={run_editor} />;

// ---- PublishScene ("From everywhere to everyone") ----
// Story: one finished story waits. A finger taps Publish (a person sends it). The button turns mint, then the
// story travels: a mint spark runs down one line at a time, gathering pace, into each place readers are: the
// feed, the newsletter, a site widget, social, ChatGPT and Claude. Each lights and names itself as it arrives.
// Payoff: every channel lit, the story's own sun rises. Then the reflection.
const html_publish = `<div class="col wide"><div class="pack" data-k="pack" style="gap:0"><svg class="links" data-k="links" aria-hidden="true"></svg><div class="card story" data-k="story"><div class="art p-art"><svg viewBox="0 0 240 64" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><circle class="sun" data-k="sun" cx="184" cy="26" r="10"/><path class="hill" d="M0 64V40c34-18 72-22 112-8s78 14 128-6v38Z"/><path class="hill2" d="M0 64V54c50-10 100-12 150-2s62 6 90 0v12Z"/></svg></div><div class="p-body pv-body"><div class="lines"><i></i><i></i><i style="width:52%"></i></div><span class="ev-btn" data-k="pub">Publish</span></div></div><div class="tiles"><div class="pv-ch"><div class="tile" data-k="t0"><svg class="ic" viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2.5"/><path class="cut" d="M10 18h4"/></svg></div><span class="pv-lab" data-k="l0">Feed</span></div><div class="pv-ch"><div class="tile" data-k="t1"><svg class="ic" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path class="cut" d="m22 7-10 6L2 7"/></svg></div><span class="pv-lab" data-k="l1">Newsletter</span></div><div class="pv-ch"><div class="tile" data-k="t2"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path class="cut" d="M3 9h18M9 21V9"/></svg></div><span class="pv-lab" data-k="l2">Widget</span></div><div class="pv-ch"><div class="tile" data-k="t3"><svg class="ic" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path class="cut" d="m21 15-4.5-4.5L6 21"/><circle class="cut" cx="9" cy="9" r="1.6"/></svg></div><span class="pv-lab" data-k="l3">Social</span></div><div class="pv-ch"><div class="tile" data-k="t4"><svg class="ic" viewBox="0 0 24 24"><path d="M12 2.5l2.3 6.4 6.7 2.3-6.7 2.4L12 20l-2.3-6.4L3 11.2l6.7-2.3Z"/></svg></div><span class="pv-lab" data-k="l4">AI agent</span></div></div><span class="ev-tap" data-k="tap"></span></div></div>`;
// eslint-disable-next-line
const run_publish: Run = (c, b) => {
  const { q, a, then } = c, pack=q('pack'), story=q('story'), svg=q('links'), tap=q('tap'), pub=q('pub'), tiles=[0,1,2,3,4].map(i=>q('t'+i));
  const pr=box(pack), sr=box(story);
  const sx=sr.left-pr.left+sr.width/2, sy=sr.bottom-pr.top;
  svg.setAttribute('width',String(pr.width));svg.setAttribute('height',String(pr.height));svg.setAttribute('viewBox',`0 0 ${pr.width} ${pr.height}`);
  svg.innerHTML='';
  a(story,[{transform:'translateY(28px) scale(.96)',opacity:0},{transform:'none',opacity:1}],S.glide.ms,b,S.glide.easing);
  c.lines(story,b+300);
  tiles.forEach((t,i)=>a(t,[{opacity:0,transform:`translateY(${M.rise}px)`},{opacity:.45,transform:'none'}],400,b+400+i*M.stagger*1000));
  // 1. a person sends it
  const br=box(pub), x=br.left-pr.left+br.width/2-24, y=br.top-pr.top+br.height/2-24, T=(s=1,dx=0,dy=0)=>`translate(${x+dx}px,${y+dy}px) scale(${s})`;
  a(tap,[{opacity:0,transform:T(1.15,30,40)},{opacity:1,transform:T()}],600,1300,EASE_OUT);
  then(tap,[{transform:T()},{transform:T(.78),offset:.4},{transform:T()}],320,2000);
  then(pub,[{backgroundColor:'rgba(255,255,255,.06)',color:SOFT},{backgroundColor:MINT,color:'#0B1522'}],200,2100);
  then(tap,[{opacity:1},{opacity:0}],300,2450);
  then(story,[{boxShadow:'0 0 0 1px rgba(255,255,255,.12)'},{boxShadow:`0 0 0 2px ${MINT}, 0 0 40px ${MINT.replace(')',' / .3)')}`,offset:.4},{boxShadow:'0 0 0 1px rgba(255,255,255,.12), 0 18px 45px -12px rgba(6,4,20,.6)'}],1200,2200);
  // 2. it travels, one place at a time, gathering pace
  const D=[2650,3250,3750,4150,4500], RUN=[560,500,440,380,340];
  tiles.forEach((t,i)=>{
    const tr=box(t), tx=tr.left-pr.left+tr.width/2, ty=tr.top-pr.top, my=(sy+ty)/2, d=`M${sx},${sy} C${sx},${my} ${tx},${my} ${tx},${ty}`;
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);p.setAttribute('pathLength','1000');svg.appendChild(p);
    a(p,[{strokeDasharray:'1000 1000',strokeDashoffset:1000},{strokeDasharray:'1000 1000',strokeDashoffset:0}],RUN[i],D[i],EASE_IO);
    const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');dot.setAttribute('r','5');dot.setAttribute('class','pv-dot');svg.appendChild(dot);
    (dot.style as any).offsetPath=`path("${d}")`;
    a(dot,[{offsetDistance:'0%',opacity:0},{opacity:1,offset:.15},{opacity:1,offset:.9},{offsetDistance:'100%',opacity:0}],RUN[i],D[i],EASE_IO);
    const land=D[i]+RUN[i]-60;
    then(t,[{opacity:.45,transform:'none'},{opacity:1,transform:'translateY(-8px)',offset:.4},{opacity:1,transform:'none'}],S.dock.ms,land,S.dock.easing);
    c.light(t.querySelector('.ic'),land);
    a(q('l'+i),[{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],260,land+80);
  });
  // 3. payoff: everywhere lit, the story's sun rises
  const end=4500+340+200;
  a(q('sun'),[{transform:'translateY(30px)',opacity:0},{transform:'none',opacity:1}],700,end,EASE_OUT);
  tiles.forEach((t,i)=>a(t.querySelector('.ic'),[{fill:ICON,stroke:ICON},{fill:MINT,stroke:MINT}],300,end+200+i*60));
  c.ring(pack,end+700+M.hold*1000);
};
export const PublishScene = () => <Scene html={html_publish} label="An editor taps Publish and the story travels, one line at a time, to the feed, a newsletter, a site widget, social, and an AI agent, each lighting up as it arrives." run={run_publish} />;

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
const html_archive = "<div class=\"col\"><div class=\"pack arc\" data-k=\"pack\"><svg class=\"arc-link\" data-k=\"link\" aria-hidden=\"true\"><path data-k=\"lp\" pathLength=\"1000\"/></svg><div class=\"arc-reel\" data-k=\"reel\"><div class=\"arc-strip\" data-k=\"strip\"><div class=\"card arc-row\"><span class=\"yr\">2019</span><div class=\"lines\"><i></i><i style=\"width:50%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2023</span><div class=\"lines\"><i></i><i style=\"width:67%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2016</span><div class=\"lines\"><i></i><i style=\"width:84%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2021</span><div class=\"lines\"><i></i><i style=\"width:61%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2024</span><div class=\"lines\"><i></i><i style=\"width:78%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2018</span><div class=\"lines\"><i></i><i style=\"width:55%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2022</span><div class=\"lines\"><i></i><i style=\"width:72%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2017</span><div class=\"lines\"><i></i><i style=\"width:89%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2020</span><div class=\"lines\"><i></i><i style=\"width:66%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2015</span><div class=\"lines\"><i></i><i style=\"width:83%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2023</span><div class=\"lines\"><i></i><i style=\"width:60%\"></i></div></div><div class=\"card arc-row\" data-k=\"hit\"><span class=\"yr\">2021</span><div class=\"lines\"><i></i><i style=\"width:77%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2019</span><div class=\"lines\"><i></i><i style=\"width:54%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2024</span><div class=\"lines\"><i></i><i style=\"width:71%\"></i></div></div><div class=\"card arc-row\"><span class=\"yr\">2018</span><div class=\"lines\"><i></i><i style=\"width:88%\"></i></div></div></div></div><div class=\"card arc-abs\" data-k=\"own\"><div class=\"art w-art\"><svg viewBox=\"0 0 340 150\" preserveAspectRatio=\"xMidYMid slice\" aria-hidden=\"true\"><circle class=\"sun\" data-sun cx=\"250\" cy=\"62\" r=\"20\"/><path class=\"hill\" data-h1 d=\"M0 150V96c46-30 96-40 150-18s104 26 190-10v82Z\"/><path class=\"hill2\" data-h2 d=\"M0 150V120c70-22 140-24 210-6s92 12 130 2v34Z\"/></svg></div><div class=\"w-body\"><span class=\"tag\" data-k=\"tag\">From the valt</span><div class=\"lines\"><i></i><i></i><i style=\"width:58%\"></i></div></div></div><div class=\"card row arc-abs\" data-k=\"news\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path class=\"cut\" d=\"M14 2v4a2 2 0 0 0 2 2h4\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:46%\"></i></div></div><div class=\"card row arc-abs\" data-k=\"event\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path class=\"cut\" d=\"M3 10h18\"/></svg><div class=\"lines\"><i></i><i></i><i style=\"width:52%\"></i></div><span class=\"date\" data-k=\"date\">Sat 14</span></div></div></div>";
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

// Events and pinning use the same playback and measured-layout engine as the homepage stories.
// Illustrative listings only: these scenes never read or change a feed's content.
const CALENDAR = renderToStaticMarkup(<CalendarDays className="ns-icon" aria-hidden="true" />);
const PIN = renderToStaticMarkup(<Pin className="ns-icon" aria-hidden="true" />);
const CLOCK = renderToStaticMarkup(<Clock3 className="ns-icon" aria-hidden="true" />);
const BEAT = dur.beat * 1000;
const UI = dur.ui * 1000;
const REVEAL = dur.reveal * 1000;
const html_events = `<div class="col"><div class="pack ns-events" data-k="pack"><div class="ns-sources">${['Venue','Calendar','Tickets'].map((name,i)=>`<div class="src ns-source" data-k="source${i}">${CALENDAR}<span>${name}</span></div>`).join('')}</div><div class="ns-heading"><span>What's on</span><span class="ns-day" data-k="day">Fri 18</span></div><div class="ns-list">${[['Fri','18','Evening talk','Venue'],['Sat','19','Trail weekend','Calendar'],['Sun','20','Open studio','Tickets']].map(([day,date,title,source],i)=>`<div class="card ns-event" data-k="event${i}"><span class="ns-date" data-k="date${i}"><small>${day}</small><strong>${date}</strong></span><div class="ns-copy"><strong>${title}</strong><span>More at ${source} ↗</span></div><span class="ns-status" data-k="status${i}"></span></div>`).join('')}</div></div></div>`;
const run_events: Run = (c,b) => {
  const {q,a,then}=c, cards=[0,1,2].map(i=>q('event'+i));
  q('day').textContent='Fri 18';
  [0,1,2].forEach(i=>{q('status'+i).textContent=''; RISE(c,q('source'+i),b+i*M.stagger*1000);});
  // Each source wakes before delivering its dated listing, in deliberately mixed arrival order.
  [2,0,1].forEach((i,n)=>{
    const at=b+BEAT*(n+1), source=q('source'+i), sr=box(source), cr=box(cards[i]);
    then(source,[{color:SOFT},{color:MINT},{color:SOFT}],BEAT,at-UI);
    a(cards[i],[{opacity:0,transform:`translate(${sr.left+sr.width/2-cr.left-cr.width/2}px,${sr.top-cr.top}px) scale(.65)`},{opacity:1,transform:'none'}],S.dock.ms,at,S.dock.easing);
  });
  // Date order is now legible. The day advances; the finished event leaves without a tap.
  const advance=b+BEAT*4.5;
  c.later(()=>{q('day').textContent='Sat 19';q('status0').textContent='Ended';},advance);
  then(q('date0'),[{opacity:1},{opacity:.35}],UI,advance);
  then(cards[0],[{opacity:1,transform:'none'},{opacity:0,transform:`translateX(${-M.arrive}px)`}],EXIT_MS(),advance+BEAT*.6);
  const shift=cards[0].offsetTop-cards[1].offsetTop, settle=advance+BEAT;
  [1,2].forEach(i=>then(cards[i],[{transform:'none'},{transform:`translateY(${shift}px)`}],S.glide.ms,settle,S.glide.easing));
  then(q('date1'),[{color:SOFT},{color:MINT}],UI,settle+REVEAL);
  c.later(()=>{q('status1').textContent='Today';},settle+REVEAL);
  c.ring(q('pack'),settle+S.glide.ms+M.hold*1000);
};
run_events.final=c=>{c.q('day').textContent='Sat 19';c.q('status0').textContent='Ended';c.q('status1').textContent='Today';};
export const EventsScene=()=> <Scene html={html_events} label="Three sources deliver dated events. They settle in date order. Friday becomes Saturday, the finished event leaves and today's event rises to the top, still linked to its source." run={run_events} />;

const html_pinning=`<div class="col"><div class="pack ns-pin" data-k="pack"><div class="ns-heading"><span>Live now</span><span class="ns-day" data-k="clock">Choose a pin</span></div><div class="ns-duration" data-k="duration">${['1h','3h','24h','2d','7d'].map(t=>`<span class="ns-choice" ${t==='24h'?'data-k="pick"':''}>${t}</span>`).join('')}</div><div class="ns-list">${['Latest news','Weekend guide','Earlier story'].map((title,i)=>`<div class="card ns-story" data-k="story${i}"><div class="ns-copy"><strong>${title}</strong>${LN(0,0,58)}</div>${i===1?`<span class="ns-pin-button" data-k="pin">${PIN}</span>`:''}</div>`).join('')}</div><div class="ns-caption" data-k="caption">${CLOCK}<span data-k="message">Pick how long it stays</span></div><span class="ev-tap" data-k="tap"></span></div></div>`;
const run_pinning: Run=(c,b)=>{
  const {q,a,then}=c, top=q('story0'), chosen=q('story1'), pack=q('pack'), tap=q('tap');
  q('clock').textContent='Choose a pin';q('message').textContent='Pick how long it stays';
  [0,1,2].forEach(i=>RISE(c,q('story'+i),b+i*M.stagger*1000));
  const point=(el:Element)=>{const r=box(el),p=box(pack);return `translate(${r.left-p.left+r.width/2-24}px,${r.top-p.top+r.height/2-24}px)`;};
  const pinAt=point(q('pin')), pickAt=point(q('pick'));
  a(tap,[{opacity:0,transform:pinAt+' scale(1.2)'},{opacity:1,transform:pinAt}],REVEAL,b+BEAT);
  then(tap,[{transform:pinAt},{transform:pinAt+' scale(.78)',offset:.5},{transform:pinAt}],UI,b+BEAT*1.5);
  then(q('pin'),[{color:SOFT},{color:MINT}],UI,b+BEAT*1.5);
  a(q('duration'),[{opacity:0,transform:`translateY(${M.rise}px)`},{opacity:1,transform:'none'}],REVEAL,b+BEAT*1.7);
  then(tap,[{transform:pinAt},{transform:pickAt}],S.glide.ms,b+BEAT*2,S.glide.easing);
  then(tap,[{transform:pickAt},{transform:pickAt+' scale(.78)',offset:.5},{transform:pickAt}],UI,b+BEAT*2.8);
  then(q('pick'),[{color:SOFT,backgroundColor:'transparent'},{color:'hsl(var(--scene-deep))',backgroundColor:MINT}],UI,b+BEAT*2.8);
  then(tap,[{opacity:1},{opacity:0}],UI,b+BEAT*3);
  const up=top.offsetTop-chosen.offsetTop, down=chosen.offsetHeight+parseFloat(getComputedStyle(top.parentElement).rowGap);
  const lift=b+BEAT*3.2;
  then(chosen,[{transform:'none'},{transform:`translateY(${up}px)`}],S.glide.ms,lift,S.glide.easing);
  then(top,[{transform:'none'},{transform:`translateY(${down}px)`}],S.glide.ms,lift,S.glide.easing);
  then(chosen,[{borderColor:'hsl(var(--scene-ring))'},{borderColor:MINT}],UI,lift);
  c.later(()=>{q('clock').textContent='Pinned · 24h';q('message').textContent='Leads the feed and next email';},lift);
  // A visible time jump explains expiry, not an unexplained countdown or a second pin.
  const expiry=b+BEAT*5.5;
  c.later(()=>{q('clock').textContent='24 hours later';q('message').textContent='Back in its place';},expiry);
  then(chosen,[{transform:`translateY(${up}px)`},{transform:'none'}],S.glide.ms,expiry+UI,S.glide.easing);
  then(top,[{transform:`translateY(${down}px)`},{transform:'none'}],S.glide.ms,expiry+UI,S.glide.easing);
  then(q('pin'),[{color:MINT},{color:SOFT}],UI,expiry+UI);
  then(chosen,[{borderColor:MINT},{borderColor:'hsl(var(--scene-ring))'}],UI,expiry+UI);
  then(q('duration'),[{opacity:1},{opacity:0}],UI,expiry);
  c.ring(pack,expiry+UI+S.glide.ms+M.hold*1000);
};
run_pinning.final=c=>{c.q('clock').textContent='24 hours later';c.q('message').textContent='Back in its place';};
export const PinningScene=()=> <Scene html={html_pinning} label="An editor pins the weekend guide for 24 hours. It rises above newer news and leads the next email. When the pin ends, it returns to its normal place." run={run_pinning} />;
