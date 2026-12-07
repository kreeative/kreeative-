import type { ChangeEvent, ReactNode } from 'react';
import styles from './ChoiceCard.module.css';

interface ChoiceCardProps {
  type: 'radio' | 'checkbox';
  name?: string;
  value?: string;
  checked: boolean;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  /** in bold */
  title: ReactNode;
  /** on the right of the title (a price) */
  aside?: ReactNode;
  text?: ReactNode;
  /** a short grey line under the text */
  hint?: ReactNode;
}

/** A choice drawn as a card: its box (or round) on the left, a bold title, a short text. The chosen one is circled
 *  by the logo's rainbow (as the page she is on in the dashboard's menu); the others by a thin light grey edge. */
export function ChoiceCard({ type, name, value, checked, onChange, title, aside, text, hint }: ChoiceCardProps) {
  return (
    <label className={styles.card} data-on={checked || undefined}>
      <input type={type} name={name} value={value} checked={checked} onChange={onChange} className={type === 'checkbox' ? styles.box : styles.round} />
      <span className={styles.body}>
        <span className={styles.title}>{title}{aside ? <b>{aside}</b> : null}</span>
        {text ? <span className={styles.text}>{text}</span> : null}
        {hint ? <small className={styles.hint}>{hint}</small> : null}
      </span>
    </label>
  );
}
