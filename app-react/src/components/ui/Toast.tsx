'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Toast.module.css';

/** A short word at the bottom of the screen after an action: a white card, grey text, no coloured edge. It comes
 *  up 16 px with a fade (the soft spring), leaves by itself the same way (after 4 s; 6 s when it offers to undo)
 *  and never moves the page. */
export function Toast({ children, action, onDone, ms = 6000, className }: { children: ReactNode; action?: ReactNode; onDone: () => void; ms?: number; className?: string }) {
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => setLeaving(true), Math.max(0, ms - 180));
    return () => clearTimeout(t);
  }, [ms]);
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => done.current(), 180); return () => clearTimeout(t); }, [leaving]);
  return <div className={[styles.toast, className ?? ''].join(' ')} role="status" data-m="" data-leaving={leaving || undefined}><span>{children}</span>{action}</div>;
}
