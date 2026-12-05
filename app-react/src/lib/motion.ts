'use client';

/* Jehre — the motion system (the owner's spec of 4 December 2026), the JavaScript side of the tokens in
   styles/tokens.css. Small on purpose (no library): a spring solver that draws the same curves as the CSS tokens,
   a presence (something that closes plays its way out before it goes), ONE moving selection pill, a section that
   folds, rows that glide to their new place (FLIP), a tween for the zoom.
   Rules: only `transform` and `opacity` move (a fold also changes its height); everything is interruptible (a new
   target starts from where the old movement was); « reduce motion » turns every movement into a 120 ms fade;
   nothing in the editor lasts more than 400 ms. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

export const DUR = { instant: 80, fast: 120, base: 180, panel: 240, modal: 280, page: 320 } as const;
export const EASE = {
  out: 'cubic-bezier(.22, 1, .36, 1)', inOut: 'cubic-bezier(.65, 0, .35, 1)', in: 'cubic-bezier(.55, 0, 1, .45)', press: 'cubic-bezier(.34, 1.56, .64, 1)',
} as const;
/** the three springs of the spec: stiffness / damping / mass */
export const SPRINGS = { snappy: { k: 550, c: 38, m: 1 }, soft: { k: 320, c: 30, m: 1 }, bouncy: { k: 380, c: 22, m: 1 } } as const;
export type SpringName = keyof typeof SPRINGS;
/** never longer than this in the editor */
export const MAX_MS = 400;

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The system asks for less motion: every movement becomes a 120 ms fade. */
export function reduced(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** A spring from 0 to 1 (with a starting speed, in units per second), sampled every millisecond until it rests
 *  (or 400 ms). Returns its positions and how long it lasts. */
export function solveSpring(name: SpringName, v0 = 0, cap = MAX_MS): { at: (ms: number) => number; ms: number; easing: string } {
  const { k, c, m } = SPRINGS[name];
  const dt = 1 / 1000; let x = 0, v = v0; const pts: number[] = []; let rest = 0;
  for (let i = 0; i < 2000; i++) {
    const a = (-k * (x - 1) - c * v) / m; v += a * dt; x += v * dt; pts.push(x);
    if (Math.abs(x - 1) > 0.002 || Math.abs(v) > 0.05) rest = i + 1;
  }
  const ms = Math.min(cap, Math.ceil(rest / 10) * 10);
  const n = 24, stops: string[] = [];
  for (let i = 0; i <= n; i++) stops.push(i === 0 ? '0' : i === n ? '1' : String(+pts[Math.round((i / n) * ms)]!.toFixed(3)));
  return { at: (t: number) => (t >= ms ? 1 : pts[Math.max(0, Math.round(t))]!), ms, easing: `linear(${stops.join(', ')})` };
}
const springCache: Partial<Record<SpringName, ReturnType<typeof solveSpring>>> = {};
/** a spring as WAAPI timing (a 120 ms fade's timing when motion is reduced) */
export function spring(name: SpringName): { duration: number; easing: string } {
  if (reduced()) return { duration: DUR.fast, easing: 'linear' };
  const s = (springCache[name] ??= solveSpring(name));
  return { duration: s.ms, easing: s.easing };
}

/* ------------------------------------------------------------------ presence: something that closes plays its way out */

/** `open` true: shown at once. `open` false: still shown for `ms` with `closing` true (its way out), then gone.
 *  Reopened during its way out: it comes back from where it was. */
export function usePresence(open: boolean, ms: number = DUR.fast): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useIso(() => {
    if (open) { setMounted(true); setClosing(false); return; }
    if (!mounted) return;
    setClosing(true);
    const t = window.setTimeout(() => { setMounted(false); setClosing(false); }, reduced() ? DUR.fast : ms);
    return () => window.clearTimeout(t);
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { mounted: mounted || open, closing: closing && !open };
}

/** The same for a value (a menu's position…): the last value stays while it plays its way out. */
export function useLatched<T>(value: T | null | undefined, ms: number = DUR.fast): { value: T | null; closing: boolean } {
  const last = useRef<T | null>(value ?? null);
  if (value != null) last.current = value;
  const p = usePresence(value != null, ms);
  if (!p.mounted) last.current = null;
  return { value: p.mounted ? last.current : null, closing: p.closing };
}

/** where a menu grows from: the middle of its trigger, at the edge it opens from */
export function originFrom(trigger: DOMRect | { left: number; top: number; width: number; height: number } | null, menu: { left: number; top?: number; bottom?: number }, up: boolean): string {
  if (!trigger) return up ? '50% 100%' : '50% 0';
  const x = Math.round(trigger.left + trigger.width / 2 - menu.left);
  return `${x}px ${up ? '100%' : '0'}`;
}

/* ------------------------------------------------------------------ ONE selection pill that moves */

/** One pill (`[data-pill]`, inside `box`) slides and resizes under the chosen element (`selector`) with the snappy
 *  spring; clicked fast several times, it retargets from where it is (never two pills, never a blink). The first
 *  placement does not move. */
export function usePill(box: RefObject<HTMLElement | null>, selector: string, dep: unknown) {
  const place = useCallback((animate: boolean) => {
    const root = box.current; if (!root) return;
    const pill = root.querySelector<HTMLElement>(':scope > [data-pill]') ?? root.querySelector<HTMLElement>('[data-pill]');
    if (!pill) return;
    const on = root.querySelector<HTMLElement>(selector);
    if (!on || !on.offsetParent) { pill.style.opacity = '0'; return; }
    // the pill and the chosen element share the same positioned parent: their offsets are in the same frame
    const host = pill.offsetParent as HTMLElement | null;
    let x = 0, y = 0, el: HTMLElement | null = on;
    while (el && el !== host) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent as HTMLElement | null; }
    if (!animate || pill.dataset.pill !== 'ready') pill.style.transition = 'none';
    pill.style.width = `${on.offsetWidth}px`; pill.style.height = `${on.offsetHeight}px`;
    pill.style.transform = `translate(${x}px, ${y}px)`;
    pill.style.opacity = '1';
    if (pill.style.transition === 'none') { void pill.offsetWidth; pill.style.transition = ''; pill.dataset.pill = 'ready'; }
  }, [box, selector]);
  useIso(() => { place(true); }, [dep, place]);
  useEffect(() => {
    const root = box.current; if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(root);
    // the fonts arrive: the words change width
    void document.fonts?.ready.then(() => place(false));
    return () => ro.disconnect();
  }, [box, place]);
}

/* ------------------------------------------------------------------ a section that folds */

/** A body that folds: opening, its height grows (200 ms, ease-in-out) and its content fades in after; closing, its
 *  content fades out first, then its height goes, and it is no longer rendered. Interrupted, it turns back from
 *  where it is. Returns whether to render the body, and the ref to put on it. */
export function useCollapse(open: boolean): { render: boolean; ref: RefObject<HTMLDivElement | null>; closing: boolean } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [render, setRender] = useState(open);
  const prev = useRef(open);
  const grow = useRef(false);
  const anim = useRef<Animation | null>(null);
  const run = (el: HTMLElement, frames: Keyframe[], ms: number, end?: () => void) => {
    anim.current?.cancel();
    el.style.overflow = 'hidden';           // only while it moves: a list or a colour card inside may pass its edge
    const a = el.animate(frames, { duration: reduced() ? DUR.fast : ms, easing: EASE.inOut });
    anim.current = a;
    a.onfinish = () => { if (anim.current === a) { anim.current = null; el.style.overflow = ''; } end?.(); };
  };
  useIso(() => {
    if (prev.current === open) return;
    prev.current = open;
    const el = ref.current;
    if (open) {
      if (!el) { grow.current = true; setRender(true); return; }
      // reopened while folding: back up from where it is
      const from = el.getBoundingClientRect().height;
      run(el, reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [{ height: `${from}px`, opacity: .4 }, { height: `${el.scrollHeight}px`, opacity: 1 }], 200);
      return;
    }
    if (!el) { setRender(false); return; }
    const from = el.getBoundingClientRect().height;
    run(el, reduced() ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ height: `${from}px`, opacity: 1 }, { height: `${from}px`, opacity: 0, offset: .3 }, { height: '0px', opacity: 0 }], 220,
    () => { if (!prev.current) setRender(false); });
  }, [open]);
  useIso(() => {
    const el = ref.current;
    if (!grow.current || !el) return;
    grow.current = false;
    run(el, reduced() ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ height: '0px', opacity: 0 }, { height: `${el.scrollHeight * .7}px`, opacity: 0, offset: .45 }, { height: `${el.scrollHeight}px`, opacity: 1 }], 220);
  }, [render]);
  return { render: render || open, ref, closing: render && !open };
}

/* ------------------------------------------------------------------ rows that glide to their new place (FLIP) */

/** After each render, the children of `box` carrying `data-flip="<id>"` that moved glide from their old place to
 *  the new one (the soft spring), the others don't move. */
export function useFlip(box: RefObject<HTMLElement | null>) {
  const last = useRef<Map<string, number>>(new Map());
  const lastSig = useRef('');
  useIso(() => {
    const root = box.current; if (!root) return;
    const now = new Map<string, number>();
    const els = root.querySelectorAll<HTMLElement>('[data-flip]');
    const rootTop = root.getBoundingClientRect().top;
    els.forEach((el) => now.set(el.dataset.flip!, el.getBoundingClientRect().top - rootTop));
    // only when the rows changed (moved, added, removed): a fold animating its height is not a move
    const sig = [...now.keys()].join('|');
    const changed = sig !== lastSig.current;
    lastSig.current = sig;
    if (changed && last.current.size && !reduced()) {
      const t = spring('soft');
      els.forEach((el) => {
        const was = last.current.get(el.dataset.flip!), is = now.get(el.dataset.flip!)!;
        if (was === undefined) return;
        const dy = was - is;
        if (Math.abs(dy) < 1) return;
        el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: t.duration, easing: t.easing, composite: 'add' });
      });
    }
    last.current = now;
  });
}

/** A box whose content grows or shrinks (a row added or removed): its height follows in 180 ms instead of jumping,
 *  so what is below is pushed smoothly. */
export function useHeight(box: RefObject<HTMLElement | null>) {
  const last = useRef<number | null>(null);
  useIso(() => {
    const el = box.current; if (!el) { last.current = null; return; }
    const h = el.getBoundingClientRect().height;
    const was = last.current;
    last.current = h;
    if (was === null || Math.abs(was - h) < 1 || reduced()) return;
    el.style.overflow = 'hidden';
    const a = el.animate([{ height: `${was}px` }, { height: `${h}px` }], { duration: DUR.base, easing: EASE.inOut });
    a.onfinish = a.oncancel = () => { el.style.overflow = ''; };
  });
}

/* ------------------------------------------------------------------ a tween (the zoom by a button or a key) */

/** From 0 to 1 over `ms` with an ease-out, calling `frame(t)` each frame. Returns a stop. */
const running = new Map<string, () => void>();
/** Stops the tween running under this key (the wheel stops a zoom that was moving: it is 1:1). */
export function stopTween(key: string) { running.get(key)?.(); running.delete(key); }
/** the ease-in-out of the tokens (--ease-in-out), close enough: a cubic that starts and ends slowly */
export const easeInOut = (t: number): number => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export function tween(ms: number, frame: (t: number) => void, done?: () => void, key?: string, curve?: (t: number) => number): () => void {
  if (key) stopTween(key);
  if (reduced() || ms <= 0) { frame(1); done?.(); return () => {}; }
  const t0 = performance.now(); let id = 0, stopped = false;
  if (key) running.set(key, () => { stopped = true; cancelAnimationFrame(id); });
  const ease = curve ?? ((t: number) => 1 - Math.pow(1 - t, 3));
  const step = (now: number) => {
    if (stopped) return;
    const t = Math.min(1, (now - t0) / ms);
    frame(ease(t));
    if (t < 1) id = requestAnimationFrame(step); else done?.();
  };
  id = requestAnimationFrame(step);
  return () => { stopped = true; cancelAnimationFrame(id); };
}

/** An element goes: fade and fold (160 ms), then `then`. */
export function leave(el: HTMLElement | null, then: () => void, ms = 160) {
  if (!el) { then(); return; }
  const h = el.getBoundingClientRect().height;
  const r = reduced();
  const a = el.animate(r ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, height: `${h}px` }, { opacity: 0, height: '0px', marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' }],
    { duration: r ? DUR.fast : ms, easing: EASE.inOut, fill: 'forwards' });
  el.style.overflow = 'hidden'; el.style.pointerEvents = 'none';
  // the change is drawn at once (a list keyed by place reuses this element): then the element is itself again
  a.onfinish = () => { flushSync(then); a.cancel(); el.style.overflow = ''; el.style.pointerEvents = ''; };
}
