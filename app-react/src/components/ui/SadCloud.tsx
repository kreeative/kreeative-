import type { ReactNode } from 'react';
import triste from './nuage-triste.png';
import styles from './SadCloud.module.css';

/** Jehre is sad (Kelly's drawing): a page that does not exist, a page that broke, a subscription she wants to stop.
 *  The cloud sways a little, its tear falls; a short title, a short line, then what to do. */
export function SadCloud({ title, children, action, full }: { title: string; children?: ReactNode; action?: ReactNode; full?: boolean }) {
  return (
    <div className={styles.wrap} data-full={full || undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.cloud} src={triste.src} alt="" width={180} height={133} />
      {full ? <h1 className={styles.title}>{title}</h1> : <h2 className={styles.title}>{title}</h2>}
      {children ? <p className={styles.text}>{children}</p> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
