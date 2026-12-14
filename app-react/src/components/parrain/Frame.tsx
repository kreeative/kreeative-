'use client';

import type { ReactNode } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import styles from './frame.module.css';

/** A step of the ambassador's welcome. Right after signing up it is a page of its own in his space (not a window
 *  over it); opened again later from his account, it is a sheet. */
export function Frame({ page, title, sub, onClose, children }: { page?: boolean; title: string; sub: string; onClose: () => void; children: ReactNode }) {
  if (!page) return <Sheet title={title} sub={sub} onClose={onClose}>{children}</Sheet>;
  return (
    <section className={styles.page} aria-labelledby="welcome-title">
      <div className={styles.card}>
        <header className={styles.head}>
          <h1 id="welcome-title" className={styles.title}>{title}</h1>
          <p className={styles.sub}>{sub}</p>
        </header>
        {children}
      </div>
    </section>
  );
}
