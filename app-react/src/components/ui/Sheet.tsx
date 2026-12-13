'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { reduced } from '@/lib/motion';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useSwipeDown } from './useSwipeDown';
import styles from './Sheet.module.css';

const PHONE = '(max-width: 820px)';

interface SheetProps {
  title: string;
  sub?: string;
  /** read by screen readers when it differs from the title */
  label?: string;
  onClose: () => void;
  /** offers « Ouvrir en grand »: the panel takes the whole page, and comes back to the side */
  expandable?: boolean;
  /** opens already « en grand » (a table) */
  defaultFull?: boolean;
  /** « en grand », its content uses a wider column (a table) */
  wide?: boolean;
  children: ReactNode;
}

/** A window over the page. On a computer it opens in the middle of the screen (and can open full page, like a Notion
 *  page); on a phone it is a bottom sheet: full width, rounded top, a handle, the page dimmed behind. Pulled up by
 *  its handle it takes the whole height; pulled down it comes back, then closes.
 *  Échap or a tap outside closes it. */
export function Sheet({ title, sub, label, onClose, expandable, defaultFull, wide, children }: SheetProps) {
  const [full, setFullNow] = useState(!!defaultFull);
  /* the whole height and back: the sheet glides from where it was to its new place (240 ms), never jumps */
  const panel = useRef<HTMLElement>(null);
  const fromTop = useRef<number | null>(null);
  const setFull = useCallback((v: boolean | ((x: boolean) => boolean)) => { fromTop.current = panel.current?.getBoundingClientRect().top ?? null; setFullNow(v); }, []);
  useLayoutEffect(() => {
    const el = panel.current, was = fromTop.current;
    fromTop.current = null;
    if (!el || was === null || reduced()) return;
    const dy = was - el.getBoundingClientRect().top;
    if (Math.abs(dy) >= 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 240, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  }, [full]);
  const [leaving, setLeaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => { setMounted(true); }, []);
  // closing plays the way out first (a short fade and slide), then tells the page
  const timer = useRef(0);
  const leave = useCallback(() => {
    setLeaving((was) => { if (!was) timer.current = window.setTimeout(() => done.current(), 180); return true; });
  }, []);
  // gone before its way out ended (another panel took its place): it says nothing
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    window.addEventListener('keydown', onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';            // the page behind does not scroll
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = before; };
  }, [leave]);

  // a bottom sheet on a phone: pulled up, the whole height; pulled down, back to its height, then it closes
  useSwipeDown(panel, leave, mounted, PHONE, { full, setFull: (v) => setFull(v) });

  if (!mounted) return null;
  return createPortal(
    <div className={styles.scrim} data-m="" data-full={full || undefined} data-wide={wide || undefined} data-leaving={leaving || undefined} onMouseDown={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <aside className={styles.sheet} ref={panel} role="dialog" aria-modal="true" aria-label={label ?? title} data-full={full || undefined}>
        <span className={styles.handle} aria-hidden="true" />
        <div className={styles.inner}>
          <header className={styles.head}>
            <div className={styles.titles}><h2>{title}</h2>{sub ? <p>{sub}</p> : null}</div>
            <div className={styles.tools}>
              {expandable ? (
                <button type="button" className={`${styles.tool} ${styles.expand}`} aria-pressed={full} aria-label={full ? 'Revenir au panneau' : 'Ouvrir en grand'} title={full ? 'Revenir au panneau' : 'Ouvrir en grand'} onClick={() => setFull((v) => !v)}>
                  <Icon name={full ? 'shrink' : 'expand'} size={18} />
                </button>
              ) : null}
              <button type="button" className={styles.tool} aria-label="Fermer" title="Fermer" onClick={leave}><Icon name="close" size={18} /></button>
            </div>
          </header>
          {children}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
