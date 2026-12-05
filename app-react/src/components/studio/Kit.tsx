'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/ui/Icon';
import { originFrom, useCollapse, usePill, usePresence } from '@/lib/motion';
import k from './kit.module.css';

/* Jehre Studio — the panel controls (kit.module.css), the React side of studio-kit.js: a group that folds, a row
   with its label (a dot when the value is set for this size only), a figure dragged by its letter, a choice among
   a few, the house list, a switch. */

const CHEV = <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>;
const CHECK = <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 6.3 5 8.7 9.5 3.6" /></svg>;

export function Group({ title, children, tool, open: start = true, reveal }: { title: string; children: ReactNode; tool?: ReactNode; open?: boolean; /** changed: the group opens and comes into view */ reveal?: number }) {
  const [open, setOpen] = useState(start);
  const me = useRef<HTMLElement>(null);
  useEffect(() => { if (!reveal) return; setOpen(true); requestAnimationFrame(() => me.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })); }, [reveal]);
  // its body folds: the height moves (the groups below follow), the chevron turns, the content fades first / after
  const body = useCollapse(open);
  return (
    <section ref={me} className={k.group} aria-label={title}>
      <div className={k.groupRow}>
        <button type="button" className={k.groupHead} aria-expanded={open} onClick={() => setOpen((v) => !v)} title={title}><span>{title}</span><i>{CHEV}</i></button>
        {tool}
      </div>
      {body.render ? <div ref={body.ref} className={k.groupBody} inert={body.closing || undefined} aria-hidden={body.closing || undefined}>{children}</div> : null}
    </section>
  );
}

export function Row({ label, over, children, htmlFor }: { label: string; over?: boolean; children: ReactNode; htmlFor?: string }) {
  return (
    <div className={k.row}>
      <label className={k.label} htmlFor={htmlFor} title={over ? `${label} : changé pour cette taille` : label}>{over ? <i className={k.dot} aria-label="changé pour cette taille" /> : null}{label}</label>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

/** A figure. Typed, or dragged by its letter (left / right; Maj ×10). Empty = not set (`placeholder` shows the value
 *  in use). Arrow keys add or take away a step. */
export function Num({ label, value, onChange, pre, unit = '', min = -99999, max = 99999, step = 1, placeholder, dragKey }: {
  label: string; value: number | undefined; onChange: (v: number | undefined, key?: string) => void; pre?: string; unit?: string; min?: number; max?: number; step?: number; placeholder?: string; dragKey?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  const round = (n: number) => Math.round(n * 100) / 100;
  const shown = draft ?? (value === undefined ? '' : String(round(value)));
  const commit = () => {
    if (draft === null) return;
    const t = draft.trim().replace(',', '.');
    setDraft(null);
    if (t === '') { onChange(undefined); return; }
    const n = Number(t);
    if (isFinite(n)) onChange(clamp(n));
  };
  const scrub = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    const x0 = e.clientX, v0 = value ?? (Number(placeholder) || 0);
    const el = e.currentTarget; el.setPointerCapture(e.pointerId);
    document.documentElement.classList.add('jk-scrubbing');
    const key = dragKey ?? `num-${label}-${Date.now()}`;
    const move = (ev: PointerEvent) => { const d = Math.round((ev.clientX - x0) / 2) * step * (ev.shiftKey ? 10 : 1); onChange(clamp(v0 + d), key); };
    const up = () => { document.documentElement.classList.remove('jk-scrubbing'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  return (
    <div className={k.num}>
      {pre ? <span className={k.pre} onPointerDown={scrub} aria-hidden="true" title="Glisser pour changer">{pre}</span> : null}
      <input aria-label={label} inputMode="decimal" value={shown} placeholder={placeholder} spellCheck={false}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const b = value ?? (Number(placeholder) || 0); setDraft(null); onChange(clamp(b + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)), `num-${label}`); }
        }} />
      {unit ? <span className={k.unit} aria-hidden="true">{unit}</span> : null}
    </div>
  );
}

export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T | undefined; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void }) {
  // the thumb: one, it slides to the choice (the snappy spring)
  const box = useRef<HTMLDivElement>(null);
  usePill(box, ':scope > button[aria-pressed="true"]', value);
  return (
    <div ref={box} className={k.seg} role="group" aria-label={label} data-thumb="">
      <span data-pill="" className={k.thumb} aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} aria-label={o.icon ? o.label : undefined} title={o.label} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={14} /> : o.label}
        </button>
      ))}
    </div>
  );
}

/** The keyboard's highlight in a menu: a layer that moves to the item reached by the arrows (keyboard only; the
 *  mouse has its own quick hover). */
function highlight(ev: React.FocusEvent<HTMLDivElement>) {
  const menu = ev.currentTarget, item = ev.target as HTMLElement, hl = menu.querySelector<HTMLElement>(':scope > [data-pill]');
  if (!hl || item === menu) return;
  let kb = false;
  try { kb = item.matches(':focus-visible'); } catch { /* old browser */ }
  if (!kb) { hl.style.opacity = '0'; return; }
  const first = hl.dataset.pill !== 'ready' || hl.style.opacity !== '1';
  if (first) hl.style.transition = 'none';
  hl.style.width = `${item.offsetWidth}px`; hl.style.height = `${item.offsetHeight}px`;
  hl.style.transform = `translate(${item.offsetLeft}px, ${item.offsetTop}px)`; hl.style.opacity = '1';
  if (first) { void hl.offsetWidth; hl.style.transition = ''; hl.dataset.pill = 'ready'; }
}

export interface Option { value: string; label: string; font?: string; disabled?: boolean }
/** The house list: a quiet button, its choices in a small card (arrows, Entrée, Échap). */
export function Pick({ label, value, options, onChange, placeholder }: { label: string; value: string | undefined; options: Option[]; onChange: (v: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const shown = usePresence(open);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; minWidth: number; maxHeight: number; transformOrigin: string; '--m-dir': string } | null>(null);
  const id = useId();
  const cur = options.find((o) => o.value === value);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect(), vh = window.innerHeight;
    const below = vh - r.bottom - 8, up = below < 180 && r.top > below;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8));
    setPos({ left, minWidth: Math.max(r.width, 160), maxHeight: Math.max(120, Math.min(320, (up ? r.top : below) - 8)), ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }), transformOrigin: originFrom(r, { left }, up), '--m-dir': up ? '4px' : '-4px' });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    // a click in the canvas (its frames) takes the focus away from the page: it closes too
    const blur = () => setOpen(false);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true); window.addEventListener('blur', blur);
    requestAnimationFrame(() => (menu.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? menu.current?.querySelector<HTMLButtonElement>('[role="option"]'))?.focus());
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', blur); };
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={k.select} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={`${label} : ${cur?.label ?? placeholder ?? ''}`} onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setOpen(true); } }}>
        <span style={cur?.font ? { fontFamily: cur.font } : undefined}>{cur?.label ?? placeholder ?? '—'}</span>{CHEV}
      </button>
      {shown.mounted && pos ? createPortal(
        <div ref={menu} id={id} className={`${k.root} ${k.menu}`} role={shown.closing ? undefined : 'listbox'} aria-label={label} style={pos as React.CSSProperties}
          data-m="" data-m-pop="" data-closing={shown.closing || undefined} aria-hidden={shown.closing || undefined} inert={shown.closing || undefined} onFocus={highlight}>
          <span data-pill="" className={k.hl} aria-hidden="true" />
          {options.map((o) => (
            <button key={o.value} type="button" role="option" className={k.item} aria-selected={o.value === value} disabled={o.disabled}
              onClick={() => { setOpen(false); btn.current?.focus(); if (o.value !== value) onChange(o.value); }}>
              <span className={k.check}>{o.value === value ? CHECK : null}</span><span style={o.font ? { fontFamily: o.font } : undefined}>{o.label}</span>
            </button>
          ))}
        </div>, document.body) : null}
    </>
  );
}

export interface Action { label: string; icon?: IconName; onSelect: () => void; disabled?: boolean; danger?: boolean; /** a colour shown before the label */ swatch?: string }
/** A small button that opens a list of actions (the house menu: arrows, Entrée, Échap). */
export function ActionMenu({ label, icon = 'more', items, className, text, pressed, toolBtn }: { label: string; icon?: IconName; items: Action[]; className?: string; /** a word instead of the icon */ text?: string;
  /** shown pressed (a tool of the bottom bar kept in it is the one in use) */ pressed?: boolean; /** one of the bottom bar's tools (its pill comes to it) */ toolBtn?: boolean }) {
  const [open, setOpen] = useState(false);
  const shown = usePresence(open);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; transformOrigin: string; '--m-dir': string } | null>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect(), vh = window.innerHeight;
    const up = vh - r.bottom < 240 && r.top > vh - r.bottom;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 208));
    setPos({ left, ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }), transformOrigin: originFrom(r, { left }, up), '--m-dir': up ? '4px' : '-4px' });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const list = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    };
    const blur = () => setOpen(false);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true); window.addEventListener('blur', blur);
    requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus());
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', blur); };
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={className ?? k.iconbtn} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} aria-pressed={pressed} data-tool-btn={toolBtn ? '' : undefined}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>{text ?? <Icon name={icon} size={toolBtn ? 18 : 16} />}</button>
      {shown.mounted && pos ? createPortal(
        <div ref={menu} className={`${k.root} ${k.menu}`} role={shown.closing ? undefined : 'menu'} aria-label={label} style={{ ...pos, minWidth: 200 } as React.CSSProperties}
          data-m="" data-m-pop="" data-closing={shown.closing || undefined} aria-hidden={shown.closing || undefined} inert={shown.closing || undefined} onFocus={highlight}>
          <span data-pill="" className={k.hl} aria-hidden="true" />
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={k.item} disabled={it.disabled} data-danger={it.danger || undefined}
              onClick={() => { setOpen(false); it.onSelect(); }}>
              <span className={k.check}>{it.swatch ? <i className={k.sw} style={{ background: it.swatch }} /> : it.icon ? <Icon name={it.icon} size={14} /> : null}</span><span>{it.label}</span>
            </button>
          ))}
        </div>, document.body) : null}
    </>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return <button type="button" role="switch" className={k.switch} aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Text({ label, value, onChange, placeholder, area }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; area?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [value]);
  const commit = () => { if (draft !== null && draft !== value) onChange(draft); setDraft(null); };
  const p = { 'aria-label': label, className: k.input, value: draft ?? value, placeholder, spellCheck: false, onBlur: commit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value) };
  return area ? <textarea {...p} rows={3} /> : <input {...p} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

/** A few yes / no choices side by side (italic, underline…): each its own pressed state. */
export function Toggles({ label, items }: { label: string; items: { label: string; icon?: IconName; text?: string; on: boolean; onChange: (v: boolean) => void }[] }) {
  return (
    <div className={k.seg} role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.label} type="button" aria-pressed={it.on} aria-label={it.label} title={it.label} onClick={() => it.onChange(!it.on)}>
          {it.icon ? <Icon name={it.icon} size={14} /> : <span style={{ fontSize: 11.5 }}>{it.text}</span>}
        </button>
      ))}
    </div>
  );
}

const PIN_LABEL: Record<string, string> = { tl: 'En haut à gauche', tc: 'En haut au centre', tr: 'En haut à droite', ml: 'Au milieu à gauche', mc: 'Au centre', mr: 'Au milieu à droite', bl: 'En bas à gauche', bc: 'En bas au centre', br: 'En bas à droite' };
/** The 3 × 3 square: where an element is pinned (or where its transforms turn from). */
export function PinPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className={k.pins} role="radiogroup" aria-label={label}>
      {['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'].map((p) => (
        <button key={p} type="button" role="radio" aria-checked={value === p} aria-label={`${label} : ${PIN_LABEL[p]}`} title={PIN_LABEL[p]} onClick={() => onChange(p)}><i /></button>
      ))}
    </div>
  );
}

export interface MenuItem { label: string; icon?: IconName; kbd?: string; onSelect: () => void; disabled?: boolean; danger?: boolean; sep?: boolean }
/** The right-click menu: at a point of the screen, kept inside it (arrows, Entrée, Échap). */
export function ContextMenu({ x, y, items, onClose, label = 'Menu', closing }: { x: number; y: number; items: MenuItem[]; onClose: () => void; label?: string; /** playing its way out */ closing?: boolean }) {
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const m = menu.current; if (!m) return;
    const w = m.offsetWidth, h = m.offsetHeight;
    setPos({ left: Math.max(8, Math.min(x, window.innerWidth - w - 8)), top: Math.max(8, Math.min(y, window.innerHeight - h - 8)) });
  }, [x, y]);
  useEffect(() => {
    if (closing) return;
    const away = (ev: MouseEvent) => { if (!menu.current?.contains(ev.target as Node)) onClose(); };
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); onClose(); return; }
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault(); ev.stopPropagation();
      const list = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(at + (ev.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    };
    const blur = () => onClose();
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true); window.addEventListener('blur', blur);
    requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true }));
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', blur); };
  }, [onClose, closing]);
  // it grows from the point clicked
  const origin = pos ? `${Math.round(x - pos.left)}px ${Math.round(y - pos.top)}px` : '0 0';
  return createPortal(
    <div ref={menu} className={`${k.root} ${k.menu} jk-noflash`} role={closing ? undefined : 'menu'} aria-label={label} style={{ left: pos?.left ?? x, top: pos?.top ?? y, minWidth: 236, visibility: pos ? undefined : 'hidden', transformOrigin: origin }} onContextMenu={(ev) => ev.preventDefault()}
      data-m="" data-m-pop={pos ? '' : undefined} data-closing={closing || undefined} aria-hidden={closing || undefined} inert={closing || undefined} onFocus={highlight}>
      <span data-pill="" className={k.hl} aria-hidden="true" />
      {items.map((it) => (
        <span key={it.label} style={{ display: 'contents' }}>
          {it.sep ? <i className={k.menuSep} /> : null}
          <button type="button" role="menuitem" className={k.item} disabled={it.disabled} data-danger={it.danger || undefined} onClick={() => { onClose(); it.onSelect(); }}>
            <span className={k.check}>{it.icon ? <Icon name={it.icon} size={14} /> : null}</span><span style={{ flex: 1 }}>{it.label}</span>{it.kbd ? <span className={k.itemKbd}>{it.kbd}</span> : null}
          </button>
        </span>
      ))}
    </div>, document.body);
}

export function IconBtn({ icon, label, onClick, pressed, disabled, kbd }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; kbd?: string }) {
  return <button type="button" className={k.iconbtn} aria-label={label} title={kbd ? `${label} (${kbd})` : label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Icon name={icon} size={16} /></button>;
}
export { k as kit };
