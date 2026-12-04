'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/ui/Icon';
import k from './kit.module.css';

/* Jehre Studio — the panel controls (kit.module.css), the React side of studio-kit.js: a group that folds, a row
   with its label (a dot when the value is set for this size only), a figure dragged by its letter, a choice among
   a few, the house list, a switch. */

const CHEV = <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>;
const CHECK = <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 6.3 5 8.7 9.5 3.6" /></svg>;

export function Group({ title, children, tool, open: start = true }: { title: string; children: ReactNode; tool?: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <section className={k.group} aria-label={title}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <button type="button" className={k.groupHead} aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ flex: 1 }}><span>{title}</span>{CHEV}</button>
        {tool}
      </div>
      {open ? children : null}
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
  return (
    <div className={k.seg} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} aria-label={o.icon ? o.label : undefined} title={o.label} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={14} /> : o.label}
        </button>
      ))}
    </div>
  );
}

export interface Option { value: string; label: string; font?: string; disabled?: boolean }
/** The house list: a quiet button, its choices in a small card (arrows, Entrée, Échap). */
export function Pick({ label, value, options, onChange, placeholder }: { label: string; value: string | undefined; options: Option[]; onChange: (v: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; minWidth: number; maxHeight: number } | null>(null);
  const id = useId();
  const cur = options.find((o) => o.value === value);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect(), vh = window.innerHeight;
    const below = vh - r.bottom - 8, up = below < 180 && r.top > below;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8)), minWidth: Math.max(r.width, 160), maxHeight: Math.max(120, Math.min(320, (up ? r.top : below) - 8)), ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }) });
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
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true);
    requestAnimationFrame(() => (menu.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? menu.current?.querySelector<HTMLButtonElement>('[role="option"]'))?.focus());
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={k.select} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={`${label} : ${cur?.label ?? placeholder ?? ''}`} onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setOpen(true); } }}>
        <span style={cur?.font ? { fontFamily: cur.font } : undefined}>{cur?.label ?? placeholder ?? '—'}</span>{CHEV}
      </button>
      {open && pos ? createPortal(
        <div ref={menu} id={id} className={`${k.root} ${k.menu}`} role="listbox" aria-label={label} style={pos}>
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
export function ActionMenu({ label, icon = 'more', items, className, text }: { label: string; icon?: IconName; items: Action[]; className?: string; /** a word instead of the icon */ text?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect(), vh = window.innerHeight;
    const up = vh - r.bottom < 240 && r.top > vh - r.bottom;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 220)), ...(up ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }) });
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
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key, true);
    requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus());
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={className ?? k.iconbtn} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>{text ?? <Icon name={icon} size={16} />}</button>
      {open && pos ? createPortal(
        <div ref={menu} className={`${k.root} ${k.menu}`} role="menu" aria-label={label} style={{ ...pos, minWidth: 200 }}>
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

export function IconBtn({ icon, label, onClick, pressed, disabled, kbd }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; kbd?: string }) {
  return <button type="button" className={k.iconbtn} aria-label={label} title={kbd ? `${label} (${kbd})` : label} aria-pressed={pressed} disabled={disabled} onClick={onClick}><Icon name={icon} size={16} /></button>;
}
export { k as kit };
