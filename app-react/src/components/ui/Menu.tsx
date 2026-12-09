'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { usePresence } from '@/lib/motion';
import styles from './Menu.module.css';

export interface MenuOption { value: string; label: string }

/** A drop-down list with the house look (never the browser's raw one): a quiet button showing the choice, and
 *  the choices in a small card under it. Escape, a click outside or a choice closes it; the arrows move in it. */
export function Menu({ label, options, value, onChange }: { label: string; options: MenuOption[]; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const shown = usePresence(open);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <div className={styles.menu} ref={box}>
      <button type="button" className={styles.button} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={`${label} : ${current?.label ?? ''}`} onClick={() => setOpen((v) => !v)}>
        <span>{current?.label}</span><Icon name="down" size={14} />
      </button>
      {shown.mounted ? (
        <div className={styles.list} role={shown.closing ? undefined : 'listbox'} id={id} aria-label={label} data-m="" data-closing={shown.closing || undefined} aria-hidden={shown.closing || undefined} inert={shown.closing || undefined}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={styles.option} onClick={() => { setOpen(false); if (o.value !== value) onChange(o.value); }}>
              <span>{o.label}</span>{o.value === value ? <Icon name="check" size={16} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The same list for several choices (a filter): the button says what is chosen (« Métier · 2 ») and wears the
 *  rainbow edge on light glass while something is chosen; the list floats in light glass, scrolls (no bar drawn),
 *  and a choice is ticked or unticked without closing it. Escape or a click outside closes it; the arrows move in it,
 *  Enter or Space ticks. On a phone it opens full width at the bottom of the screen. */
export function MultiMenu({ label, options, values, onChange }: { label: string; options: MenuOption[]; values: string[]; onChange: (values: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const shown = usePresence(open);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus();
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  return (
    <div className={`${styles.menu} ${styles.multi}`} ref={box}>
      <button type="button" className={styles.chip} data-on={values.length ? '' : undefined} aria-haspopup="listbox" aria-expanded={open} aria-controls={id}
        aria-label={values.length ? `${label} : ${values.length} choisi${values.length > 1 ? 's' : ''}` : label} onClick={() => setOpen((v) => !v)}>
        <span>{label}{values.length ? ` · ${values.length}` : ''}</span><Icon name="down" size={14} />
      </button>
      {shown.mounted ? (
        <div className={`${styles.list} ${styles.glassList}`} role={shown.closing ? undefined : 'listbox'} aria-multiselectable="true" id={id} aria-label={label} data-m="" data-closing={shown.closing || undefined} aria-hidden={shown.closing || undefined} inert={shown.closing || undefined}>
          {options.map((o) => {
            const on = values.includes(o.value);
            return (
              <button key={o.value} type="button" role="option" aria-selected={on} className={styles.option} onClick={() => toggle(o.value)}>
                <span className={styles.tick} data-on={on || undefined} aria-hidden="true">{on ? <Icon name="check" size={14} /> : null}</span><span>{o.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
