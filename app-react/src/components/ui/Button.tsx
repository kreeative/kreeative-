import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'quiet' | 'rainbow' | 'ink';

interface Common { variant?: Variant; block?: boolean; icon?: IconName; iconEnd?: IconName; busy?: boolean; children: ReactNode }

const cls = (variant: Variant, block?: boolean, extra?: string) =>
  [styles.btn, styles[variant === 'primary' ? 'rainbow' : variant === 'ink' ? 'primary' : variant], block ? styles.block : '', extra ?? ''].filter(Boolean).join(' ');

/** A button. The main action of a screen (« primary ») wears the logo's full rainbow on white, as everywhere on Jehre;
 *  « ink » is the plain black one. Its motion: a press scales it to .97 (back with the snappy spring); loading, its
 *  words fade and a spinner grows in their place — its width never changes; `done`: a check pops in (bouncy
 *  spring), held while `done` is true. */
export function Button({ variant = 'primary', block, icon, iconEnd, busy, done, children, className, disabled, ...rest }: Common & { done?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const state = busy ? 'busy' : done ? 'done' : undefined;
  return (
    <button type="button" {...rest} className={cls(variant, block, className)} disabled={disabled || busy} aria-busy={busy || undefined} data-state={state}>
      <span className={styles.face}>
        {icon ? <Icon name={icon} size={18} /> : null}
        <span>{children}</span>
        {iconEnd ? <Icon name={iconEnd} size={18} /> : null}
      </span>
      {busy ? <span className={styles.spinner} aria-hidden="true" /> : null}
      {done && !busy ? <span className={styles.check} aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.4 6.6 11.4 12.5 4.8" /></svg></span> : null}
    </button>
  );
}

/** The same look on a link. */
export function ButtonLink({ variant = 'primary', block, icon, iconEnd, children, className, ...rest }: Omit<Common, 'busy'> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a {...rest} className={cls(variant, block, className)}>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
      {iconEnd ? <Icon name={iconEnd} size={18} /> : null}
    </a>
  );
}
