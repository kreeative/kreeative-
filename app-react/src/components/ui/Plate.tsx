import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Plate.module.css';

/** The classes of a plate, for an element that is not a <section> (a figure of « Vos ventes », a link…). */
export const plate = styles;

/** One section of a page on its own floating plate of clear glass, with its title when it has one. */
export function Plate({ title, aside, className, children, ...rest }: { title?: ReactNode; aside?: ReactNode; children?: ReactNode } & HTMLAttributes<HTMLElement>) {
  return (
    <section className={[styles.plate, styles.flow, className ?? ''].join(' ').trim()} {...rest}>
      {title || aside ? <div className={styles.head}>{title ? <h2>{title}</h2> : <span />}{aside}</div> : null}
      {children}
    </section>
  );
}
