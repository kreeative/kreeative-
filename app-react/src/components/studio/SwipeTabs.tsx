'use client';

/* Jehre Studio — the left panel's tabs (« Pages · Calques · Insérer · Ressources · CMS »), in their own short card
   above the panel: each tab is its own pill, the row slides sideways (finger, trackpad, mouse drag, wheel) and snaps
   on a tab; the edges fade the pills away as they pass (the fade of a side goes when the row is at its end). One black
   pill slides under the chosen tab; a click (or ← →) chooses a tab and brings it to the middle. */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { reduced, usePill } from '@/lib/motion';
import { Icon, type IconName } from '@/components/ui/Icon';
import e from './editor.module.css';

/** with an icon, a tab not chosen shows its icon alone (its name in a tooltip): the five fit in the panel */
export type SwipeTab<K extends string> = { key: K; label: string; icon?: IconName };

export function SwipeTabs<K extends string>({ tabs, value, onChange, label }: { tabs: readonly SwipeTab<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  const row = useRef<HTMLDivElement>(null);
  usePill(row, '[role="tab"][aria-selected="true"]', value);
  const [edges, setEdges] = useState({ l: false, r: false });

  /* which sides fade, and the pills near an edge shrink and pale a little (not with « réduire les animations ») */
  const look = useCallback(() => {
    const el = row.current; if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const l = el.scrollLeft > 1, r = el.scrollLeft < max - 1;
    setEdges((p) => (p.l === l && p.r === r ? p : { l, r }));
    const calm = reduced();
    const box = el.getBoundingClientRect();
    el.querySelectorAll<HTMLElement>('[role="tab"]').forEach((b) => {
      if (calm || b.getAttribute('aria-selected') === 'true') { b.style.transform = ''; b.style.opacity = ''; return; }
      const t = b.getBoundingClientRect();
      // only an edge that fades swallows (at the row's end, the last pill stays whole); < 0: partly under that edge
      const near = Math.min(l ? t.left - box.left : Infinity, r ? box.right - t.right : Infinity);
      const k = Math.max(0, Math.min(1, (28 - near) / 56));              // 0 inside, 1 well under the edge
      b.style.transform = k ? `scale(${(1 - 0.12 * k).toFixed(3)})` : '';
      b.style.opacity = k ? (1 - 0.45 * k).toFixed(3) : '';
    });
  }, []);
  useLayoutEffect(() => { look(); }, [look, value]);
  useEffect(() => {
    const el = row.current; if (!el) return;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => look());
    ro?.observe(el);
    void document.fonts?.ready.then(() => look());
    /* a vertical wheel slides the row sideways (a trackpad's sideways move does it on its own) */
    const wheel = (ev: WheelEvent) => {
      if (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY) || el.scrollWidth <= el.clientWidth) return;
      ev.preventDefault();
      el.scrollBy({ left: ev.deltaY * (ev.deltaMode === 1 ? 16 : 1) });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { ro?.disconnect(); el.removeEventListener('wheel', wheel); };
  }, [look]);

  /* the chosen tab comes to the middle of the row (also when chosen elsewhere: a shortcut, Ctrl K) */
  const first = useRef(true);
  useEffect(() => {
    const el = row.current; const on = el?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!el || !on) return;
    const left = on.offsetLeft + on.offsetWidth / 2 - el.clientWidth / 2;
    el.scrollTo({ left, behavior: first.current || reduced() ? 'auto' : 'smooth' });
    first.current = false;
  }, [value]);

  /* the mouse drags the row (a finger and a trackpad slide it natively); a drag is never a click */
  const drag = useRef<{ x: number; at: number; moved: boolean; id: number } | null>(null);
  const dragged = useRef(false);
  const down = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
    drag.current = { x: ev.clientX, at: row.current?.scrollLeft ?? 0, moved: false, id: ev.pointerId };
    dragged.current = false;
  };
  const move = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = row.current; if (!d || !el || d.id !== ev.pointerId) return;
    const dx = ev.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 4) return;
    if (!d.moved) { d.moved = true; el.setPointerCapture(ev.pointerId); el.dataset.dragging = ''; }
    el.scrollLeft = d.at - dx;
  };
  const up = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = row.current; if (!d || d.id !== ev.pointerId) return;
    drag.current = null;
    if (!d.moved || !el) return;
    dragged.current = true;
    if (el.hasPointerCapture(ev.pointerId)) el.releasePointerCapture(ev.pointerId);
    /* the snap comes back: the row settles on the tab nearest its middle */
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = el.scrollLeft, gap = Infinity;
    el.querySelectorAll<HTMLElement>('[role="tab"]').forEach((b) => {
      const c = b.offsetLeft + b.offsetWidth / 2;
      if (Math.abs(c - mid) < gap) { gap = Math.abs(c - mid); best = c - el.clientWidth / 2; }
    });
    best = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, best));
    el.scrollTo({ left: best, behavior: reduced() ? 'auto' : 'smooth' });
    window.setTimeout(() => { delete el.dataset.dragging; }, reduced() ? 0 : 320);
  };

  const choose = (k: K) => { if (dragged.current) { dragged.current = false; return; } onChange(k); };
  const keys = (ev: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.key === value);
    const to = ev.key === 'ArrowRight' ? Math.min(tabs.length - 1, i + 1) : ev.key === 'ArrowLeft' ? Math.max(0, i - 1) : ev.key === 'Home' ? 0 : ev.key === 'End' ? tabs.length - 1 : -1;
    if (to < 0) return;
    ev.preventDefault(); ev.stopPropagation();   // never a nudge of the selection on the canvas
    const k = tabs[to]!.key;
    onChange(k);
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>(`[data-tab="${k}"]`)?.focus({ preventScroll: true }));
  };

  return (
    <div className={e.tabCard}>
      <div ref={row} className={e.tabs} role="tablist" aria-label={label} aria-orientation="horizontal"
        data-fade-l={edges.l ? '' : undefined} data-fade-r={edges.r ? '' : undefined}
        onScroll={look} onKeyDown={keys} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span data-pill="" className={e.tabPill} aria-hidden="true" />
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" data-tab={t.key} aria-selected={value === t.key} tabIndex={value === t.key ? 0 : -1}
            aria-label={t.icon ? t.label : undefined} title={t.icon && value !== t.key ? t.label : undefined} data-icon={t.icon ? '' : undefined}
            onClick={() => choose(t.key)} onDragStart={(ev) => ev.preventDefault()}>{t.icon ? <Icon name={t.icon} size={15} /> : null}{t.icon && value !== t.key ? null : <span>{t.label}</span>}</button>
        ))}
      </div>
    </div>
  );
}
