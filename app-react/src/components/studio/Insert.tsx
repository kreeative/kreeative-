'use client';

import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { INSERT_ITEMS, searchItems, type InsertId, type InsertSection } from '@/lib/studio/blocks';
import { iconLabel, searchIcons } from '@/lib/studio/iconNames';
import { productsOf, type StoreData } from '@/lib/studio/jehre';
import { kit } from './Kit';
import e from './editor.module.css';

const SECTIONS: InsertSection[] = ['Éléments', 'Médias', 'Jehre'];

/** « Insérer »: what can be put on the page, found by a word. A click puts it into the selected container (or
 *  just after the selected element; else at the end of the page). */
export function Insert({ onInsert, onIcon, data }: { onInsert: (id: InsertId) => void; onIcon: (name: IconName) => void; data: StoreData | null }) {
  const [q, setQ] = useState('');
  const items = useMemo(() => searchItems(q), [q]);
  const icons = useMemo(() => (q.trim() ? searchIcons(q).slice(0, 24) : []), [q]);
  const count = productsOf(data?.fiche ?? null).length;
  return (
    <div className={e.insert}>
      <div className={e.insertSearch}>
        <Icon name="search" size={14} />
        <input className={kit.input} type="search" aria-label="Rechercher un élément" placeholder="Rechercher" value={q} onChange={(ev) => setQ(ev.target.value)} spellCheck={false} />
      </div>
      {SECTIONS.map((sec) => {
        const list = items.filter((it) => it.section === sec);
        if (!list.length) return null;
        return (
          <section key={sec} className={e.insertSec} aria-label={sec}>
            <h3>{sec}</h3>
            {sec === 'Jehre' ? <p className={e.insertNote}>{data?.fiche ? `${data.slug} · ${count} produit${count > 1 ? 's' : ''}` : data ? 'Boutique non publiée : les blocs montrent un exemple.' : 'Lecture de la boutique…'}</p> : null}
            <div className={e.insertGrid}>
              {list.map((it) => (
                <button key={`${sec}-${it.id}`} type="button" className={e.insertTile} onClick={() => onInsert(it.id)} title={it.label}>
                  <Icon name={it.icon} size={18} /><span>{it.label}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {icons.length ? (
        <section className={e.insertSec} aria-label="Icônes">
          <h3>Icônes</h3>
          <div className={e.iconGrid}>
            {icons.map((n) => <button key={n} type="button" aria-label={`Icône ${iconLabel(n)}`} title={iconLabel(n)} onClick={() => onIcon(n)}><Icon name={n} size={18} /></button>)}
          </div>
        </section>
      ) : null}
      {!items.length && !icons.length ? <p className={e.nothing}>Rien ne correspond.</p> : null}
    </div>
  );
}
export { INSERT_ITEMS };
