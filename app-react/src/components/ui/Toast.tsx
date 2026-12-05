'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { reduced, spring } from '@/lib/motion';
import styles from './Toast.module.css';

/** A short word at the bottom of the screen after an action: a white card, grey text, no coloured edge. It comes
 *  up 16 px with a fade (the soft spring), leaves by itself the same way (after 4 s; 6 s when it offers to undo)
 *  and never moves the page. */
export function Toast({ children, action, onDone, ms = 6000, className, stacked, id }: { children: ReactNode; action?: ReactNode; onDone: () => void; ms?: number; className?: string; /** in a ToastStack */ stacked?: boolean; id?: string }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => setLeaving(true), Math.max(0, ms - 180));
    return () => clearTimeout(t);
  }, [ms]);
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => done.current(), 180); return () => clearTimeout(t); }, [leaving]);
  return <div className={[styles.toast, stacked ? styles.stacked : '', className ?? ''].join(' ')} role="status" data-m="" data-toast={id} data-leaving={leaving || undefined}><span>{children}</span>{action}</div>;
}

export interface ToastItem { id: number; text: ReactNode; action?: ReactNode; ms?: number }
/** At most this many at once: a new one sends the oldest away. */
export const MAX_TOASTS = 3;

/** Several toasts at once: they stack, the newest at the bottom; the older ones glide up to make room (the soft
 *  spring) and each leaves by itself. Same cards: white, grey text, no coloured edge. */
export function ToastStack({ items, onDone, className }: { items: ToastItem[]; onDone: (id: number) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const tops = useRef(new Map<string, number>());
  // the cards that stay glide from where they were to their new place (a card came or went)
  useLayoutEffect(() => {
    const root = box.current; if (!root) return;
    const now = new Map<string, number>();
    root.querySelectorAll<HTMLElement>('[data-toast]').forEach((el) => {
      const top = el.getBoundingClientRect().top;
      now.set(el.dataset.toast!, top);
      const was = tops.current.get(el.dataset.toast!);
      if (was === undefined || Math.abs(was - top) < 1 || reduced()) return;
      const t = spring('soft');
      el.animate([{ transform: `translateY(${was - top}px)` }, { transform: 'translateY(0)' }], { duration: t.duration, easing: t.easing, composite: 'add' });
    });
    tops.current = now;
  });
  const shown = items.slice(-MAX_TOASTS);
  return (
    <div ref={box} className={[styles.stack, className ?? ''].join(' ')} aria-live="polite">
      {shown.map((t) => (
        <Toast key={t.id} id={String(t.id)} stacked ms={t.ms ?? 4000} action={t.action} onDone={() => onDone(t.id)}>{t.text}</Toast>
      ))}
    </div>
  );
}
