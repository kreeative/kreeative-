/* Jehre Studio — the effects (« Effets »: Apparition, Survol, Appui, Défilement, Boucle) as pure CSS, and the one tiny
   script a published page carries when it has an appear or a scroll effect. See doc.ts › Effects.

   Never blocking content: the hidden start of an appear is written `.fx-on .nX:not(.fx-in)`; only the script puts
   fx-on on <html> (and only when IntersectionObserver exists), and only under prefers-reduced-motion:
   no-preference. Without the script, or with reduced motion, everything shows as it is designed.

   Modes: 'publish' (the page; :hover, :active, transitions, loops, scroll), 'play' (the canvas with « Lire les
   effets »: the same), 'final' (the canvas: the final state, nothing moves; only the « Survol » look held by an
   instance or a component's « Survol » variant, class fx-hold). */

import { BREAKPOINTS, resolveStyle, type AppearFx, type Breakpoint, type Ease, type StateFx, type Style, type StudioNode } from './doc';

export type FxMode = 'publish' | 'play' | 'final';
export const EASE: Record<Ease, string> = {
  ease: 'ease', linear: 'linear', in: 'cubic-bezier(.4,0,1,1)', out: 'cubic-bezier(0,0,.2,1)', inOut: 'cubic-bezier(.4,0,.2,1)', spring: 'cubic-bezier(.34,1.56,.64,1)',
};
const ms = (v: number | undefined, d: number): number => Math.max(0, Math.min(10000, Math.round(v ?? d)));
const num = (v: number): string => String(Math.round(v * 1000) / 1000);
const MOTION = '(prefers-reduced-motion: no-preference)';
const queryOf = (bp: Breakpoint): string => BREAKPOINTS.find((b) => b.id === bp)!.query;
const andMotion = (bp: Breakpoint): string => (bp === 'base' ? MOTION : `${queryOf(bp)} and ${MOTION}`);

export interface FxNode { n: StudioNode; p: StudioNode | undefined; index: number }

/** The appear a node plays at a size: its own, or its parent's when the parent staggers its children. */
export function appearAt(n: StudioNode, p: StudioNode | undefined, index: number, bp: Breakpoint): { fx: AppearFx; delay: number } | null {
  const s = resolveStyle(n, bp);
  const own = s.stagger && s.stagger > 0 ? undefined : s.appear;
  if (own) return own.kind === 'none' ? null : { fx: own, delay: ms(own.delay, 0) };
  if (!p) return null;
  const ps = resolveStyle(p, bp);
  if (ps.stagger && ps.stagger > 0 && ps.appear && ps.appear.kind !== 'none') return { fx: ps.appear, delay: ms(ps.appear.delay, 0) + index * ms(ps.stagger, 0) };
  return null;
}
const START: Record<Exclude<AppearFx['kind'], 'none'>, (d: number) => string> = {
  fade: () => 'opacity:0',
  up: (d) => `opacity:0;translate:0 ${d}px`,
  down: (d) => `opacity:0;translate:0 -${d}px`,
  left: (d) => `opacity:0;translate:${d}px 0`,
  right: (d) => `opacity:0;translate:-${d}px 0`,
  scale: () => 'opacity:0;scale:.9',
};
function hasParallax(n: StudioNode): boolean { return BREAKPOINTS.some((b) => !!resolveStyle(n, b.id).scroll?.parallax); }

/** what the markup carries for the script: data-fx="a s p" (appear, scroll-linked, parallax), data-fx-r (repeat) */
export function fxAttrs(n: StudioNode, p: StudioNode | undefined, index: number, mode: FxMode): string {
  if (mode === 'final') return '';
  const marks: string[] = [];
  let repeat = false;
  if (BREAKPOINTS.some((b) => { const a = appearAt(n, p, index, b.id); if (a?.fx.repeat) repeat = true; return !!a; })) marks.push('a');
  if (BREAKPOINTS.some((b) => { const sc = resolveStyle(n, b.id).scroll; return !!sc?.kind && sc.kind !== 'none'; })) marks.push('s');
  if (hasParallax(n)) marks.push('p');
  return marks.length ? ` data-fx="${marks.join(' ')}"${repeat ? ' data-fx-r' : ''}` : '';
}

/** A node's own `transform` at a size (« Transformer »: perspective, then skew): written by render.ts, and kept
 *  around what an effect adds (a hover, a press, a parallax write `transform` too, and would otherwise drop it). */
export function ownTransform(s: Style): { pre: string; post: string } {
  const pre = s.persp && s.persp > 0 ? `perspective(${Math.round(s.persp * 100) / 100}px)` : '';
  const post = s.skewX || s.skewY ? `skew(${s.skewX ?? 0}deg, ${s.skewY ?? 0}deg)` : '';
  return { pre, post };
}
const wrapTf = (own: { pre: string; post: string }, mid: string[]): string => [own.pre, ...mid, own.post].filter(Boolean).join(' ');

function stateDecl(fx: StateFx, base: Style, parallax: boolean, color: (v: string | undefined) => string | undefined, own: { pre: string; post: string } = { pre: '', post: '' }): string {
  const d: string[] = [];
  if (fx.opacity !== undefined) d.push(`opacity:${num(Math.max(0, Math.min(100, fx.opacity)) / 100)}`);
  const t: string[] = [];
  if (parallax) t.push('translateY(var(--fx-py,0px))');
  if (fx.x || fx.y) t.push(`translate(${Math.round(fx.x ?? 0)}px,${Math.round(fx.y ?? 0)}px)`);
  if (fx.scale !== undefined && fx.scale !== 100) t.push(`scale(${num(fx.scale / 100)})`);
  if (fx.rotate) t.push(`rotate(${num(fx.rotate)}deg)`);
  if (t.length > (parallax ? 1 : 0)) d.push(`transform:${wrapTf(own, t)}`);
  const fill = color(fx.fill); if (fill) d.push(`background-color:${fill}`);
  const ink = color(fx.color); if (ink) d.push(`color:${ink}`);
  if (fx.shadow) { const b = Math.max(0, Math.round(fx.shadow)); d.push(`box-shadow:0 ${Math.round(b / 3)}px ${b}px ${color(base.shadowColor) ?? 'rgba(0,0,0,.18)'}`); }
  return d.join(';');
}
const isEmptyFx = (fx: StateFx | undefined): boolean => !fx || !Object.values(fx).some((v) => v !== undefined && v !== '' && v !== 0);

/** The CSS of the effects of a page's nodes. `color` resolves a colour field (tokens). */
export function fxCss(list: FxNode[], mode: FxMode, color: (v: string | undefined) => string | undefined): string {
  const live = mode !== 'final';
  const at: Record<Breakpoint, string[]> = { base: [], tablet: [], phone: [] };
  const motion: Record<Breakpoint, string[]> = { base: [], tablet: [], phone: [] };
  const keyframes = new Set<string>();
  const supportsScroll: string[] = [];
  let any = false, ticker = false;
  for (const { n, p, index } of list) {
    const c = `.n${n.id}`;
    const base = resolveStyle(n, 'base');
    const parallax = hasParallax(n);
    // « Survol », « Appui » (the same at every size)
    const hover = base.hover, press = base.press;
    const tr = `${ms(base.fxDur, 200)}ms ${EASE[base.fxEase ?? 'ease']}`;
    // its own perspective and skew stay under the effect, at each size (a size with another one gets its own rule)
    const ownAt = (bp: Breakpoint) => ownTransform(resolveStyle(n, bp));
    const perSize = (make: (own: { pre: string; post: string }) => string) => {
      let prev = '';
      for (const b of BREAKPOINTS) {
        const r = make(ownAt(b.id));
        if (b.id === 'base') at.base.push(r); else if (r !== prev) at[b.id].push(r);
        prev = r;
      }
    };
    if (!isEmptyFx(hover)) perSize((own) => { const decl = stateDecl(hover!, base, parallax, color, own); return decl ? `${live ? `${c}:hover,` : ''}${c}.fx-hold{${decl}}` : ''; });
    if (live && !isEmptyFx(press)) perSize((own) => { const decl = stateDecl(press!, base, parallax, color, own); return decl ? `${c}:active{${decl}}` : ''; });
    if (live && (!isEmptyFx(hover) || !isEmptyFx(press))) {
      motion.base.push(`${c}{transition:opacity ${tr},transform ${tr},background-color ${tr},color ${tr},box-shadow ${tr}}`);
      any = true;
    }
    if (live && parallax) { perSize((own) => `${c}{transform:${wrapTf(own, ['translateY(var(--fx-py,0px))'])}}`); any = true; }
    // « Boucle » (the same at every size)
    const loop = base.loop;
    if (live && loop && loop.kind !== 'none') {
      const dur = `${num(Math.max(0.2, Math.min(120, loop.dur ?? (loop.kind === 'ticker' ? 20 : loop.kind === 'spin' ? 8 : 3))))}s`;
      if (loop.kind === 'ticker') {
        ticker = true;
        at.base.push(`${c}{overflow:hidden}`);
        motion.base.push(`${c}>.fx-track{animation:fx-ticker ${dur} linear infinite}${c}:hover>.fx-track{animation-play-state:paused}`);
        const g = base.gap ?? 0;
        at.base.push(`${c}>.fx-track>.fx-set{gap:${Math.round(g)}px;padding-right:${Math.round(g)}px}`);
      } else {
        const name = `fx-${loop.kind}`;
        keyframes.add(name);
        motion.base.push(`${c}{animation:${name} ${dur} ${loop.kind === 'spin' ? 'linear' : 'ease-in-out'} infinite}`);
        if (appearAt(n, p, index, 'base')) motion.base.push(`.fx-on ${c}:not(.fx-done){animation:none}`);
      }
      any = true;
    }
    // per size: « Apparition », « Défilement »
    let prevA = '', prevS = '', prevP = '';
    for (const b of BREAKPOINTS) {
      const bp = b.id;
      const s = resolveStyle(n, bp);
      if (live) {
        const a = appearAt(n, p, index, bp);
        let ar = '';
        if (a) {
          const f = a.fx, k = f.kind as Exclude<AppearFx['kind'], 'none'>;
          const t = `${ms(f.dur, 600)}ms ${EASE[f.ease ?? 'out']} ${a.delay}ms`;
          ar = `.fx-on ${c}:not(.fx-in){${START[k](Math.round(f.dist ?? 24))}}.fx-on ${c}.fx-in:not(.fx-done){transition:opacity ${t},translate ${t},scale ${t}}`;
        } else if (prevA) ar = `.fx-on ${c}:not(.fx-in){opacity:${s.opacity !== undefined && s.opacity < 100 ? num(s.opacity / 100) : 1};translate:none;scale:none}`;
        if (ar && ar !== prevA) { motion[bp].push(ar); any = true; }
        prevA = a ? ar : '';
        // parallax speed (the script reads --fx-ps)
        const pr = s.scroll?.parallax ? `${c}{--fx-ps:${num(Math.max(-100, Math.min(100, s.scroll.parallax)) / 100)}}` : parallax && prevP ? `${c}{--fx-ps:0}` : '';
        if (pr && pr !== prevP) at[bp].push(pr);
        prevP = pr;
        // a fade or a scale linked to the scroll: CSS scroll-driven animations (the script does it where they are missing)
        const sc = s.scroll;
        let sr = '';
        if (sc?.kind && sc.kind !== 'none') {
          const from = Math.max(0, Math.min(200, sc.from ?? (sc.kind === 'fade' ? 0 : 80))) / 100, to = Math.max(0, Math.min(200, sc.to ?? 100)) / 100;
          const prop = sc.kind === 'fade' ? 'opacity' : 'scale';
          const kf = `fx-sc-${n.id}-${bp}`;
          sr = `${c}{--fx-sk:${sc.kind};--fx-sf:${num(from)};--fx-st:${num(to)}}`;
          supportsScroll.push(`${bp === 'base' ? '' : `@media ${queryOf(bp)}{`}${c}{animation:${kf} linear both;animation-timeline:view();animation-range:entry 0% cover 45%}${bp === 'base' ? '' : '}'}@keyframes ${kf}{from{${prop}:${num(from)}}to{${prop}:${num(to)}}}`);
        } else if (prevS) { sr = `${c}{--fx-sk:none}`; supportsScroll.push(`@media ${queryOf(bp)}{${c}{animation:none}}`); }
        if (sr && sr !== prevS) { motion[bp].push(sr); any = true; }
        prevS = sc?.kind && sc.kind !== 'none' ? sr : '';
      }
    }
  }
  let out = '';
  for (const b of BREAKPOINTS) {
    if (at[b.id].length) out += b.id === 'base' ? at.base.join('') : `@media ${b.query}{${at[b.id].join('')}}`;
  }
  for (const b of BREAKPOINTS) if (motion[b.id].length) out += `@media ${andMotion(b.id)}{${motion[b.id].join('')}}`;
  if (supportsScroll.length) out += `@supports (animation-timeline: view()){@media ${MOTION}{${supportsScroll.join('')}}}`;
  const KF: Record<string, string> = {
    'fx-float': '@keyframes fx-float{0%,100%{translate:0 0}50%{translate:0 -10px}}',
    'fx-pulse': '@keyframes fx-pulse{0%,100%{scale:1}50%{scale:1.06}}',
    'fx-spin': '@keyframes fx-spin{to{rotate:360deg}}',
  };
  keyframes.forEach((k) => { out += KF[k]; });
  if (ticker) out += '.fx-track{display:flex;flex:none;width:max-content;max-width:none}.fx-set{display:flex;flex:none;align-items:center}@keyframes fx-ticker{to{transform:translateX(-50%)}}';
  return any || out ? out : '';
}

/** does a page need the script (an appear, a scroll-linked effect, a parallax)? */
export const needsFxScript = (list: FxNode[]): boolean => list.some(({ n, p, index }) => fxAttrs(n, p, index, 'publish') !== '');

/** The script: fx-on on <html> at once (before the body is drawn), then an IntersectionObserver adds fx-in to what
 *  enters the screen (fx-done once it came in: the hover timing takes over); parallax and the scroll-linked effects
 *  where CSS scroll-driven animations are missing. Reduced motion: nothing is hidden, nothing moves.
 *  window.__jehreFx.scan() looks at the page again (the canvas draws a new page at each change); the canvas sets
 *  window.__jehreFxStill (its frames do not scroll: no parallax there). */
export const FX_JS = `(function(){var w=window,d=document,h=d.documentElement;if(!('IntersectionObserver' in w)||w.__jehreFx)return;
var rm=w.matchMedia&&w.matchMedia('(prefers-reduced-motion: reduce)').matches;
try{h.classList.add('fx-on');
var done=function(e){e.classList.add('fx-done')};
var io=new IntersectionObserver(function(es){es.forEach(function(x){var e=x.target,r=e.hasAttribute('data-fx-r');
if(x.isIntersecting){if(!e.classList.contains('fx-in')){e.classList.add('fx-in');var t=setTimeout(function(){done(e)},4000);
e.addEventListener('transitionend',function f(v){if(v.target!==e)return;clearTimeout(t);done(e);e.removeEventListener('transitionend',f)})}if(!r)io.unobserve(e)}
else if(r&&x.boundingClientRect.top>0){e.classList.remove('fx-in','fx-done')}})},{rootMargin:'0px 0px -6% 0px'});
var par=[],scr=[],cssScroll=w.CSS&&CSS.supports&&CSS.supports('animation-timeline','view()');
var num=function(e,k){return parseFloat(getComputedStyle(e).getPropertyValue(k))||0};
function frame(){var vh=w.innerHeight;
par.forEach(function(e){var r=e.getBoundingClientRect(),s=num(e,'--fx-ps');e.style.setProperty('--fx-py',(s?Math.round(-(r.top+r.height/2-vh/2)*s):0)+'px')});
if(!cssScroll)scr.forEach(function(e){var k=getComputedStyle(e).getPropertyValue('--fx-sk').trim();if(k!=='fade'&&k!=='scale'){e.style.opacity='';e.style.scale='';return}
var r=e.getBoundingClientRect(),q=Math.max(0,Math.min(1,(vh-r.top)/(vh*.45+r.height*.45))),f=num(e,'--fx-sf'),t=num(e,'--fx-st'),v=String(f+(t-f)*q);
if(k==='fade')e.style.opacity=v;else e.style.scale=v})}
var ticking=false;function on(){if(!ticking){ticking=true;requestAnimationFrame(function(){ticking=false;frame()})}}
function scan(){io.disconnect();[].forEach.call(d.querySelectorAll('[data-fx~="a"]'),function(e){if(rm){e.classList.add('fx-in','fx-done')}else if(!e.classList.contains('fx-in'))io.observe(e)});
par=rm||w.__jehreFxStill?[]:[].slice.call(d.querySelectorAll('[data-fx~="p"]'));scr=rm?[]:[].slice.call(d.querySelectorAll('[data-fx~="s"]'));frame()}
w.__jehreFx={scan:scan};
w.addEventListener('scroll',on,{passive:true});w.addEventListener('resize',on);
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',scan);else scan();
}catch(x){h.classList.remove('fx-on')}})();`;
