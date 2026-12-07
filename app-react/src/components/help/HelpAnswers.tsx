'use client';

import { Empty } from '@/components/admin/Empty';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { contactLink, type HelpItem } from '@/lib/help';
import admin from '@/app/admin/admin.module.css';
import styles from './HelpAnswers.module.css';

/* The pieces of the help, shared by the page « Aide » (/admin/aide/) and the help panel of the dashboard (the round
   button at the bottom right): a list of questions that open on their steps, capture and button, and « Aucune réponse ». */

/** A list of questions; `open` holds the ids of those opened. */
export function HelpList({ items, open, onToggle, label }: { items: HelpItem[]; open: string[]; onToggle: (id: string) => void; label?: string }) {
  return <ul className={admin.rows} aria-label={label}>{items.map((x) => <HelpAnswer key={x.id} item={x} open={open.includes(x.id)} onToggle={() => onToggle(x.id)} />)}</ul>;
}

/** One question: its line, and once opened its steps, its capture and the button to the right screen. */
export function HelpAnswer({ item, open, onToggle }: { item: HelpItem; open: boolean; onToggle: () => void }) {
  return (
    <li id={item.id} className={styles.item}>
      <button type="button" className={admin.row} aria-expanded={open} aria-controls={`${item.id}-a`} onClick={onToggle}>
        <span className={admin.rowMain}><b className={styles.q}>{item.q}</b></span>
        <span className={styles.chev} data-open={open ? '' : undefined}><Icon name="down" size={16} /></span>
      </button>
      {open ? <HelpBody item={item} id={`${item.id}-a`} /> : null}
    </li>
  );
}

/** An answer: its steps, the button to the right screen, its capture (a question opened on the page, a message of
 *  the help's conversation). Laid out by the room it has: one column when narrow, two when wide. */
export function HelpBody({ item, id }: { item: HelpItem; id?: string }) {
  return (
    <div className={styles.body}>
      <div className={styles.answer} id={id}>
        <div className={styles.text}>
          <ol className={styles.steps}>{item.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <ButtonLink href={item.action.href} variant="secondary" iconEnd="chevron">{item.action.label}</ButtonLink>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.shot} src={item.shot} alt={item.alt} loading="lazy" decoding="async" />
      </div>
    </div>
  );
}

/** Nothing found: a real person answers, her question goes with the message. */
export function HelpNone({ query }: { query: string }) {
  const contact = contactLink(query);
  return (
    <Empty icon="help" title="Aucune réponse" action={<ButtonLink href={contact.href} target="_blank" rel="noopener" icon={contact.whatsapp ? 'chat' : 'mail'}>{contact.label}</ButtonLink>}>
      Écrivez-nous : une vraie personne vous répond.
    </Empty>
  );
}
