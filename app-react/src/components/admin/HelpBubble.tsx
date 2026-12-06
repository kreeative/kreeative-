'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { HelpList, HelpNone } from '@/components/help/HelpAnswers';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { helpForPage, searchHelp } from '@/lib/help';
import styles from './HelpBubble.module.css';

/** The help of the dashboard, in a small round button at the bottom right (above the bar of a phone). It opens the
 *  same answers as the page « Aide » (../../lib/help.ts) in a panel: the questions of the page she is on, and a search
 *  that answers while she types. Échap or a click beside it closes it, and the focus comes back to the button. */
export function HelpBubble({ path, helpPage }: { path: string; helpPage: string }) {
  const [shown, setShown] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => { setShown(false); button.current?.focus(); };
  return (
    <>
      <button ref={button} type="button" className={styles.bubble} data-open={shown || undefined} aria-label="Une question ?" title="Une question ?" aria-haspopup="dialog" aria-expanded={shown} onClick={() => setShown(true)}>
        <Icon name="chat" size={24} />
      </button>
      {shown ? <HelpPanel path={path} helpPage={helpPage} onClose={close} /> : null}
    </>
  );
}

function HelpPanel({ path, helpPage, onClose }: { path: string; helpPage: string; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const asking = query.trim().length > 0;
  const results = useMemo(() => searchHelp(query), [query]);
  const here = useMemo(() => helpForPage(path), [path]);
  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  return (
    <Sheet title="Aide" label="Aide de Jehre" onClose={onClose} expandable>
      <div className={styles.search} role="search">
        <Field label="Posez votre question" type="search" enterKeyHint="search" autoComplete="off" autoFocus placeholder="Ex. changer les couleurs" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {asking ? (results.length ? (
        <section className={styles.block} aria-label="Réponses">
          <h3 className={styles.title}>{results.length > 1 ? `${results.length} réponses` : '1 réponse'}</h3>
          <HelpList items={results} open={open} onToggle={toggle} />
        </section>
      ) : <HelpNone query={query} />) : (
        <section className={styles.block} aria-label="Questions de cette page">
          <h3 className={styles.title}>Pour cette page</h3>
          <HelpList items={here} open={open} onToggle={toggle} />
        </section>
      )}
      <Link className={styles.all} href={helpPage} onClick={onClose}>Toutes les questions<Icon name="chevron" size={16} /></Link>
    </Sheet>
  );
}
