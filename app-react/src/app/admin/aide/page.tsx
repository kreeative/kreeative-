'use client';

import { useEffect, useMemo, useState } from 'react';
import { PageHead } from '@/components/admin/AdminShell';
import { HelpList, HelpNone } from '@/components/help/HelpAnswers';
import { ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { HELP_THEMES, helpItems, contactLink, searchHelp, type HelpItem } from '@/lib/help';
import admin from '../admin.module.css';
import styles from './aide.module.css';

/* « Aide » : les questions qui reviennent, rangées par thème, chacune avec ses étapes, une vraie capture et un bouton
   vers le bon écran. La recherche est locale (src/lib/help.ts) : les réponses remontent pendant qu'elle tape.
   /admin/aide/#<id> ouvre et montre une question. */
export default function HelpPage() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const results = useMemo(() => searchHelp(query), [query]);
  const asking = query.trim().length > 0;
  const contact = contactLink(asking ? query : '');

  // a direct link (/admin/aide/#wave): that answer opens, and comes into view
  useEffect(() => {
    const show = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id || !helpItems().some((x) => x.id === id)) return;
      setQuery('');
      setOpen((o) => (o.includes(id) ? o : [...o, id]));
      window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, []);

  const toggle = (id: string) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const list = (items: HelpItem[]) => <HelpList items={items} open={open} onToggle={toggle} />;

  return (
    <>
      <PageHead title="Aide" sub="Les réponses aux questions fréquentes." />
      <div className={styles.page}>
        <div className={styles.search} role="search">
          <Field label="Posez votre question" type="search" enterKeyHint="search" autoComplete="off" placeholder="Ex. changer les couleurs" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>

        {asking ? (results.length ? (
          <section className={admin.card} aria-label="Réponses">
            <div className={admin.cardHead}><h2>{results.length > 1 ? `${results.length} réponses` : '1 réponse'}</h2></div>
            {list(results)}
          </section>
        ) : (
          <HelpNone query={query} />
        )) : HELP_THEMES.map((t) => {
          const items = helpItems().filter((x) => x.theme === t.id);
          return items.length ? (
            <section key={t.id} className={admin.card} aria-labelledby={`aide-${t.id}`}>
              <div className={admin.cardHead}><h2 id={`aide-${t.id}`}>{t.title}</h2></div>
              {list(items)}
            </section>
          ) : null;
        })}

        {asking && !results.length ? null : (
          <p className={styles.more}>
            <span>Pas trouvé ?</span>
            <ButtonLink variant="secondary" href={contact.href} target="_blank" rel="noopener" icon={contact.whatsapp ? 'chat' : 'mail'}>{contact.label}</ButtonLink>
          </p>
        )}
      </div>
    </>
  );
}
