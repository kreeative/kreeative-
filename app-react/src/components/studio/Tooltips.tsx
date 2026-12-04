'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** The Studio's tooltip: ONE for the whole editor. It shows a button's `title` after 400 ms (a fade and a 4 px rise,
 *  150 ms), slides to the next button without waiting while it is shown (120 ms), and goes in 80 ms. The browser's
 *  own box never shows on top of it: a button's title is set aside while it is pointed, and given back after. */
export function Tooltips({ root }: { root: RefObject<HTMLElement | null> }) {
  const tip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = root.current, el = tip.current;
    if (!host || !el) return;
    let cur: HTMLElement | null = null, timer = 0, hideT = 0, shown = false;
    const give = (b: HTMLElement | null) => { if (b && b.dataset.tip !== undefined) { b.setAttribute('title', b.dataset.tip); delete b.dataset.tip; } };
    const place = (b: HTMLElement, slide: boolean) => {
      el.textContent = b.dataset.tip ?? '';
      const r = b.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
      const above = r.top > 70;
      const x = Math.round(Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)));
      const y = Math.round(above ? r.top - h - 8 : r.bottom + 8);
      el.style.setProperty('--tx', `${x}px`); el.style.setProperty('--ty', `${y}px`);
      if (slide) el.dataset.slide = ''; else delete el.dataset.slide;
      el.dataset.on = '';
      shown = true;
    };
    const hide = () => {
      window.clearTimeout(timer); window.clearTimeout(hideT);
      give(cur); cur = null;
      delete el.dataset.on;
      // shown a moment ago: the next button within 300 ms gets it at once (it slides there)
      hideT = window.setTimeout(() => { shown = false; }, 300);
    };
    const over = (ev: PointerEvent) => {
      if (ev.pointerType === 'touch') return;
      const b = (ev.target as Element | null)?.closest?.('button[title], a[title], [role="button"][title], button[data-tip], a[data-tip]') as HTMLElement | null;
      if (b === cur) return;
      if (!b || !host.contains(b)) { if (cur) hide(); return; }
      const was = !!cur;
      give(cur);
      cur = b;
      b.dataset.tip = b.getAttribute('title') ?? b.dataset.tip ?? '';
      b.removeAttribute('title');
      window.clearTimeout(timer); window.clearTimeout(hideT);
      if (was || shown) place(b, true);
      else timer = window.setTimeout(() => { if (cur === b) place(b, false); }, 400);
    };
    const leave = (ev: PointerEvent) => { if (!cur) return; const to = ev.relatedTarget as Node | null; if (to && cur.contains(to)) return; if (!to || !host.contains(to)) hide(); };
    const down = () => { if (cur) { hide(); shown = false; } };
    host.addEventListener('pointerover', over); host.addEventListener('pointerout', leave); window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', down, true);
    return () => { hide(); host.removeEventListener('pointerover', over); host.removeEventListener('pointerout', leave); window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', down, true); };
  }, [root]);
  if (typeof document === 'undefined') return null;
  return createPortal(<div ref={tip} className="m-tip" role="tooltip" aria-hidden="true" data-m="" />, document.body);
}
