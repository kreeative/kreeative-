'use client';

import { createContext, useContext } from 'react';
import { Icon } from '@/components/ui/Icon';
import styles from './account-link.module.css';

/* Atlas: an e-mail address, wherever it is written, opens the account of the person (AccountSheet in app/atlas/page.tsx).
   Outside Atlas (the mailbox of The Ivory Sukundu uses the same screens) there is nothing to open: it stays plain text. */
export const OpenAccount = createContext<((key: string) => void) | null>(null);

/** An address inside a line of text. */
export function AccountLink({ id, email }: { id?: string | null; email: string }) {
  const open = useContext(OpenAccount);
  if (!open || !(id || email)) return <>{email}</>;
  return <button type="button" className={styles.link} onClick={() => open(id || email)} aria-label={`Ouvrir le compte de ${email}`}>{email}</button>;
}

/** A person: what she is here (Ambassadeur, Filleul), her name, her whole address; the block opens her account. */
export function AccountCard({ id, email, name, label }: { id?: string | null; email: string; name?: string; label: string }) {
  const open = useContext(OpenAccount);
  const inside = <span className={styles.who}><small>{label}</small><b>{name || email || 'Compte supprimé'}</b>{name && email ? <span>{email}</span> : null}</span>;
  if (!open || !email) return <div className={styles.card}>{inside}</div>;
  return <button type="button" className={styles.card} onClick={() => open(id || email)} aria-label={`Ouvrir le compte de ${name ? `${name}, ` : ''}${email}`}>{inside}<Icon name="chevron" size={16} /></button>;
}
