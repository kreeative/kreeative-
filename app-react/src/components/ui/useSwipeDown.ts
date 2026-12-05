'use client';

import { useEffect, useRef, type RefObject } from 'react';

export interface SwipeUp {
  /** the sheet takes the whole height (pulled up), or not */
  full: boolean;
  /** pulled up far enough: the whole height; pulled down from the whole height: its usual height */
  setFull: (v: boolean) => void;
}

/** A bottom sheet follows the finger. Pulled down (far enough, or with a flick) it closes; with `up`, it can also be
 *  pulled up to take the whole height, and pulled down from there it comes back to its usual height (a second pull
 *  closes it). Only on a phone, where the sheet comes from the bottom. A pull down only starts when the sheet itself
 *  is scrolled to its top; a pull up only from its handle and title (or when nothing in it scrolls), so its content
 *  still scrolls. Released too early, the sheet goes back to its place. */
export function useSwipeDown(ref: RefObject<HTMLElement | null>, close: () => void, on = true, phone = '(max-width: 820px)', up?: SwipeUp) {
  const upRef = useRef(up);
  upRef.current = up;
  const canUp = !!up;
  useEffect(() => {
    const el = ref.current;
    if (!el || !on || !window.matchMedia(phone).matches) return;
    let y0 = 0, dy = 0, t0 = 0, drag: '' | 'down' | 'up' = '', top = false;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      y0 = e.touches[0]!.clientY; dy = 0; drag = ''; t0 = Date.now();
      // from its handle or its title (the top 72 px of the sheet), or a sheet that does not scroll
      const r = el.getBoundingClientRect();
      top = y0 - r.top < 72 || el.scrollHeight <= el.clientHeight + 1;
    };
    const move = (e: TouchEvent) => {
      const d = (e.touches[0]?.clientY ?? y0) - y0;
      if (!drag) {
        if (d > 8 && el.scrollTop <= 0) drag = 'down';
        else if (d < -8 && canUp && top && !upRef.current?.full) drag = 'up';
        else return;
      }
      // down: it follows the finger; up: it follows a little (it is held by the bottom of the screen)
      dy = drag === 'down' ? Math.max(0, d) : Math.min(0, d);
      if (e.cancelable) e.preventDefault();
      el.style.animation = 'none'; el.style.transition = 'none';
      el.style.transform = `translateY(${drag === 'down' ? dy : Math.round(dy / 3)}px)`;
    };
    const end = () => {
      if (!drag) return;
      const was = drag;
      drag = '';
      const speed = Math.abs(dy) / Math.max(1, Date.now() - t0);
      const flick = speed > 0.5;
      const back = () => { el.style.transition = 'transform 200ms cubic-bezier(.22, 1, .36, 1)'; el.style.transform = ''; };
      const u = upRef.current;
      if (was === 'up') {
        if (u && (dy < -60 || (flick && dy < -24))) { el.style.transition = 'none'; el.style.transform = ''; u.setFull(true); } else back();
        return;
      }
      if (dy > 90 || (flick && dy > 30)) {
        // from the whole height: back to its usual height; else it closes
        if (u?.full) { el.style.transition = 'none'; el.style.transform = ''; u.setFull(false); return; }
        el.style.transition = 'transform 170ms cubic-bezier(.22, 1, .36, 1)'; el.style.transform = 'translateY(100%)'; close();
      } else back();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [ref, close, on, phone, canUp]);
}
