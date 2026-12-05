'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/ui/Icon';
import { reduced } from '@/lib/motion';
import { kit } from './Kit';
import e from './editor.module.css';

export type PaletteGroup = 'Actions' | 'Pages' | 'Calques';
export interface PaletteItem {
  id: string;
  group: PaletteGroup;
  label: string;
  icon: IconName;
  /** a few grey words on the right (the page of a layer) */
  hint?: string;
  kbd?: string;
  /** more words it is found by (not shown) */
  words?: string;
  disabled?: boolean;
  run: () => void;
}
const GROUPS: PaletteGroup[] = ['Actions', 'Pages', 'Calques'];
/** at most this many per group (the list stays short: people do not read) */
const PER_GROUP = 8;

/** « À propos » and « a propos » are the same search */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
/** every word typed is found in the item's label (or its other words), in any order */
export function matches(it: PaletteItem, q: string): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold(`${it.label} ${it.words ?? ''} ${it.hint ?? ''}`);
  return words.every((w) => hay.includes(w));
}

/** Ctrl K (Cmd K on a Mac): look for an action, a page or a layer, by its words. Arrows to move, Entrée to run,
 *  Échap or a click outside to close. It opens from .98 with a fade (180 ms), its first rows come one after the other
 *  (20 ms); a search changes the list at once; « Aucun résultat » fades in (100 ms). Reduced motion: a 120 ms fade. */
export function Palette({ items, onClose, closing }: { items: PaletteItem[]; onClose: () => void; closing?: boolean }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const was = useRef<Element | null>(null);
  useEffect(() => {
    was.current = document.activeElement;
    input.current?.focus();
    // closing gives the focus back where it was
    return () => { const el = was.current as HTMLElement | null; if (el && document.contains(el)) el.focus?.(); };
  }, []);
  const shown = useMemo(() => {
    const out: PaletteItem[] = [];
    for (const g of GROUPS) out.push(...items.filter((it) => it.group === g && !it.disabled && matches(it, q)).slice(0, q ? PER_GROUP : g === 'Actions' ? PER_GROUP : 5));
    return out;
  }, [items, q]);
  useEffect(() => { setActive(0); }, [q]);
  const cur = Math.min(active, Math.max(0, shown.length - 1));
  // the highlight is ONE layer that moves to the row (keyboard and pointer alike)
  useLayoutEffect(() => {
    const box = list.current, hl = layer.current; if (!box || !hl) return;
    const row = box.querySelector<HTMLElement>(`[data-row="${cur}"]`);
    if (!row) { hl.style.opacity = '0'; return; }
    hl.style.opacity = '1';
    hl.style.height = `${row.offsetHeight}px`;
    hl.style.transform = `translateY(${row.offsetTop}px)`;
    const top = row.offsetTop, bottom = top + row.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top - 8; else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 8;
  }, [cur, shown]);
  // the first rows come one after the other, once, at the opening (never while she types)
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (reduced()) return;
    list.current?.querySelectorAll<HTMLElement>('[data-row]').forEach((el, i) => {
      if (i >= 8) return;
      el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, delay: i * 20, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
    });
  }, []);
  const run = (it: PaletteItem | undefined) => { if (!it) return; onClose(); it.run(); };
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive((a) => (shown.length ? (Math.min(a, shown.length - 1) + 1) % shown.length : 0)); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive((a) => (shown.length ? (Math.min(a, shown.length - 1) - 1 + shown.length) % shown.length : 0)); }
    else if (ev.key === 'Enter') { ev.preventDefault(); run(shown[cur]); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); onClose(); }
  };
  let last: PaletteGroup | null = null;
  return createPortal(
    <div className={`${kit.root} ${e.palScrim}`} data-m="" data-closing={closing || undefined} onMouseDown={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div className={e.pal} role="dialog" aria-modal="true" aria-label="Rechercher une action, une page, un calque" data-closing={closing || undefined}>
        <div className={e.palHead}>
          <Icon name="search" size={16} />
          <input ref={input} className={e.palInput} value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={onKey} placeholder="Une action, une page, un calque…" spellCheck={false}
            role="combobox" aria-expanded="true" aria-controls="jehre-palette-list" aria-activedescendant={shown[cur] ? `pal-${cur}` : undefined} aria-label="Rechercher" />
          <span className={kit.kbd}>Échap</span>
        </div>
        <div ref={list} className={e.palList} id="jehre-palette-list" role="listbox" aria-label="Résultats">
          <span ref={layer} className={e.palHl} data-hl="" aria-hidden="true" />
          {shown.map((it, i) => {
            const head = it.group !== last ? it.group : null;
            last = it.group;
            return (
              <div key={`${it.group}:${it.id}`} role="presentation">
                {head ? <div className={e.palGroup} role="presentation">{head}</div> : null}
                <div id={`pal-${i}`} data-row={i} role="option" aria-selected={i === cur} className={e.palRow}
                  onMouseMove={() => { if (i !== cur) setActive(i); }} onMouseDown={(ev) => ev.preventDefault()} onClick={() => run(it)}>
                  <Icon name={it.icon} size={15} />
                  <span className={e.palLabel}>{it.label}</span>
                  {it.hint ? <small className={e.palHint}>{it.hint}</small> : null}
                  {it.kbd ? <span className={kit.kbd}>{it.kbd}</span> : null}
                </div>
              </div>
            );
          })}
          {!shown.length ? <p key={q} className={e.palNone} role="status">Aucun résultat.</p> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
