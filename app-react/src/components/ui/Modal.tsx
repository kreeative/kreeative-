'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import styles from './Modal.module.css';

interface ModalProps {
  title: string;
  sub?: string;
  /** read by screen readers when it differs from the title */
  label?: string;
  onClose: () => void;
  children: ReactNode;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A floating card in the middle of the page (a purchase): a white card, rounded, a soft shadow, the page lightly
 *  dimmed behind; on a phone the same card, 16 px from the edges. It never sits on a side nor opens full page.
 *  Échap, a tap beside it or the cross close it; the keyboard stays inside, then goes back where it was. */
export function Modal({ title, sub, label, onClose, children }: ModalProps) {
  const card = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => { setMounted(true); }, []);
  const timer = useRef(0);
  const leave = useCallback(() => {
    setLeaving((was) => { if (!was) timer.current = window.setTimeout(() => done.current(), 180); return true; });
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!mounted) return;
    const back = document.activeElement as HTMLElement | null;
    const el = card.current;
    // the keyboard starts in the card (on the card itself: the first choice is not ticked by surprise)
    el?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); leave(); return; }
      if (e.key !== 'Tab' || !el) return;
      const list = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0]!, last = list[list.length - 1]!;
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === el || !el.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !el.contains(at))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';            // the page behind does not scroll
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = before;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [mounted, leave]);

  if (!mounted) return null;
  return createPortal(
    <div className={styles.scrim} data-leaving={leaving || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div className={styles.card} ref={card} role="dialog" aria-modal="true" aria-label={label ?? title} tabIndex={-1}>
        <div className={styles.inner}>
        <header className={styles.head}>
          <div className={styles.titles}><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>
          <button type="button" className={styles.close} aria-label="Fermer" title="Fermer" onClick={leave}><Icon name="close" size={18} /></button>
        </header>
        {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
