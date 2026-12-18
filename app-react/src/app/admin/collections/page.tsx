'use client';

import { useState } from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { ShopGate } from '@/components/admin/ShopGate';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { useSave } from '@/components/admin/useSave';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { addCollection, collectionsOf, inCollection, moveCollection, removeCollection, renameCollection, setInCollection } from '@/lib/collections';
import { productsOf, type Fiche } from '@/lib/stores';
import admin from '../admin.module.css';
import styles from './collections.module.css';

/** « Collections »: her products put in order (« Perruques », « Tissages »…), apart from the product sheet. Each one
 *  is made, renamed, moved or removed here, and its products are ticked here; an empty one waits for its products.
 *  Their order is the order of the filters of her shop. Every change is saved at once. */
export default function CollectionsPage() { return <ShopGate title="Collections" icon="layers"><CollectionsPageBody /></ShopGate>; }
function CollectionsPageBody() {
  const { store } = useAdmin();
  const { busy, problem, write } = useSave();
  const [name, setName] = useState('');
  const [open, setOpen] = useState('');
  const [renaming, setRenaming] = useState('');
  const [newName, setNewName] = useState('');

  if (!store) return <><PageHead title="Collections" /><Empty icon="layers" title="Pas encore de boutique">Créez votre boutique pour ranger vos produits.</Empty></>;
  const fiche = store.fiche as Fiche;
  const names = collectionsOf(fiche);
  const products = productsOf(store);
  const canEdit = ['owner', 'agency', 'editor'].includes(String(store.role));
  const save = async (next: Fiche) => { if (next !== fiche && !busy) await write(next); };
  const plural = (n: number) => `${n} produit${n > 1 ? 's' : ''}`;

  async function add() {
    const n = name.trim();
    if (!n) return;
    if (names.some((x) => x.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'))) { setOpen(names.find((x) => x.toLocaleLowerCase('fr') === n.toLocaleLowerCase('fr'))!); setName(''); return; }
    await save(addCollection(fiche, n));
    setName(''); setOpen(n);
  }
  async function rename(from: string) {
    const n = newName.trim();
    if (n && n !== from) await save(renameCollection(fiche, from, n));
    setRenaming(''); if (open === from) setOpen(n || from);
  }
  async function remove(n: string) {
    const count = inCollection(fiche, n).length;
    if (!window.confirm(count ? `Supprimer la collection ${n} ? Ses ${plural(count)} restent dans Produits.` : `Supprimer la collection ${n} ?`)) return;
    await save(removeCollection(fiche, n));
    if (open === n) setOpen('');
  }

  return (
    <>
      <PageHead title="Collections" sub="Rangez vos produits. L’ordre ici est celui de votre boutique." />
      <div className={styles.page}>
        {problem ? <Notice tone="error">{problem === 'conflict' ? 'Votre boutique a changé entre-temps. Rechargez la page.' : 'Rien n’a été enregistré. Vérifiez votre connexion.'}</Notice> : null}
        {canEdit ? (
          <section className={admin.card} aria-label="Nouvelle collection">
            <form className={styles.add} onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <Field label="Nouvelle collection" maxLength={40} placeholder="Perruques" value={name} onChange={(e) => setName(e.target.value)} />
              <Button type="submit" icon="plus" busy={busy && !!name} disabled={!name.trim()}>Ajouter</Button>
            </form>
          </section>
        ) : null}

        <section className={admin.card} aria-label="Vos collections">
          <div className={admin.cardHead}><h2>Vos collections</h2><span className={admin.muted}>{names.length}</span></div>
          {!names.length ? <p className={admin.muted}>Aucune collection pour l’instant.</p> : null}
          <ul className={styles.list}>
            {names.map((n, i) => {
              const mine = inCollection(fiche, n), isOpen = open === n;
              return (
                <li key={n} className={styles.item} data-open={isOpen ? '' : undefined}>
                  <div className={styles.row}>
                    {renaming === n ? (
                      <form className={styles.rename} onSubmit={(e) => { e.preventDefault(); void rename(n); }}>
                        <Field label={`Nouveau nom de ${n}`} maxLength={40} autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} />
                        <Button type="submit" variant="ink">OK</Button>
                        <Button variant="secondary" onClick={() => setRenaming('')}>Annuler</Button>
                      </form>
                    ) : (
                      <button type="button" className={styles.name} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : n)}>
                        <b>{n}</b><small>{mine.length ? plural(mine.length) : 'Vide'}</small>
                        <Icon name="down" size={16} />
                      </button>
                    )}
                    {canEdit && renaming !== n ? (
                      <span className={styles.tools}>
                        <button type="button" className={admin.close} aria-label={`Monter ${n}`} disabled={i === 0 || busy} onClick={() => void save(moveCollection(fiche, n, -1))}><Icon name="up" size={18} /></button>
                        <button type="button" className={admin.close} aria-label={`Descendre ${n}`} disabled={i === names.length - 1 || busy} onClick={() => void save(moveCollection(fiche, n, 1))}><Icon name="downArrow" size={18} /></button>
                        <button type="button" className={admin.close} aria-label={`Renommer ${n}`} onClick={() => { setRenaming(n); setNewName(n); }}><Icon name="edit" size={18} /></button>
                        <button type="button" className={admin.close} aria-label={`Supprimer ${n}`} disabled={busy} onClick={() => void remove(n)}><Icon name="trash" size={18} /></button>
                      </span>
                    ) : null}
                  </div>
                  {isOpen ? (
                    products.length ? (
                      <ul className={styles.products} aria-label={`Produits de ${n}`}>
                        {products.map((p) => {
                          const here = mine.some((x) => x.id === p.id), other = !here && p.category ? String(p.category) : '';
                          const img = typeof p.image === 'string' ? p.image : typeof p.photo === 'string' ? p.photo : '';
                          return (
                            <li key={p.id}>
                              <label className={styles.product}>
                                <input type="checkbox" checked={here} disabled={!canEdit || busy} onChange={(e) => void save(setInCollection(fiche, n, p.id, e.target.checked))} />
                                {img ? <img src={img} alt="" /> : <i aria-hidden="true" />}
                                <span><b>{p.name}</b>{other ? <small>Dans {other}</small> : null}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className={admin.muted}>Ajoutez d’abord vos produits.</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
        {!products.length ? <div><ButtonLink href="/admin/produits/" variant="secondary">Ajouter des produits</ButtonLink></div> : null}
      </div>
    </>
  );
}
