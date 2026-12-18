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
import { addSavedOption, productsWithOption, removeSavedOption, removeSavedValue, renameSavedOption, sameName, savedOptions } from '@/lib/optionLibrary';
import { productPhoto, type Fiche } from '@/lib/stores';
import admin from '../admin.module.css';
import styles from '../collections/collections.module.css';
import own from './options.module.css';

const words = (s: string) => s.split(/[,;\n]/).map((w) => w.trim()).filter(Boolean);

/** « Options »: her options (Taille, Closure, Couleur…) and their values, written once and offered in every product
 *  sheet (one tap adds one with all its values). Each one shows the products that use it. A change here is for the
 *  next products: the ones already made keep their options, prices and stock. Every change is saved at once. */
export default function OptionsPage() { return <ShopGate title="Options" icon="gridCells"><OptionsPageBody /></ShopGate>; }
function OptionsPageBody() {
  const { store } = useAdmin();
  const { busy, problem, write } = useSave();
  const [name, setName] = useState('');
  const [values, setValues] = useState('');
  const [open, setOpen] = useState('');
  const [renaming, setRenaming] = useState('');
  const [newName, setNewName] = useState('');
  const [more, setMore] = useState('');

  if (!store) return <><PageHead title="Options" /><Empty icon="gridCells" title="Pas encore de boutique">Créez votre boutique pour y ajouter vos options.</Empty></>;
  const fiche = store.fiche as Fiche;
  const list = savedOptions(fiche);
  const canEdit = ['owner', 'agency', 'editor'].includes(String(store.role));
  const save = async (next: Fiche) => { if (next !== fiche && !busy) return write(next); return false; };
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

  async function add() {
    const n = name.trim();
    if (!n) return;
    if (await save(addSavedOption(fiche, { name: n, values: words(values) }))) { setName(''); setValues(''); setOpen(list.find((x) => sameName(x.name, n))?.name ?? n); }
  }
  async function addValues(n: string) {
    const w = words(more);
    if (!w.length) return;
    if (await save(addSavedOption(fiche, { name: n, values: w }))) setMore('');
  }
  async function rename(from: string) {
    const n = newName.trim();
    if (n && n !== from) await save(renameSavedOption(fiche, from, n));
    setRenaming(''); if (open === from) setOpen(n || from);
  }
  async function remove(n: string) {
    if (!window.confirm(`Supprimer l’option ${n} de votre liste ? Vos produits la gardent.`)) return;
    await save(removeSavedOption(fiche, n));
    if (open === n) setOpen('');
  }

  return (
    <>
      <PageHead title="Options" sub="Écrites une fois, proposées dans chaque produit." />
      <div className={styles.page}>
        {problem ? <Notice tone="error">{problem === 'conflict' ? 'Votre boutique a changé entre-temps. Rechargez la page.' : 'Rien n’a été enregistré. Vérifiez votre connexion.'}</Notice> : null}
        {canEdit ? (
          <section className={admin.card} aria-label="Créer une option">
            <form className={own.add} onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <Field label="Nouvelle option" maxLength={30} placeholder="Closure" value={name} onChange={(e) => setName(e.target.value)} />
              <Field label="Ses valeurs" maxLength={400} placeholder="4x4, 5x5, 13x4" hint="Séparez par des virgules." value={values} onChange={(e) => setValues(e.target.value)} />
              <Button type="submit" icon="plus" busy={busy && !!name} disabled={!name.trim()}>Ajouter</Button>
            </form>
          </section>
        ) : null}

        <section className={admin.card} aria-label="Vos options">
          <div className={admin.cardHead}><h2>Vos options</h2><span className={admin.muted}>{list.length}</span></div>
          {!list.length ? <p className={admin.muted}>Aucune option pour l’instant. Celles de vos produits viennent ici toutes seules.</p> : null}
          <ul className={styles.list}>
            {list.map((o) => {
              const used = productsWithOption(fiche, o.name), isOpen = open === o.name;
              return (
                <li key={o.name} className={styles.item} data-open={isOpen ? '' : undefined}>
                  <div className={`${styles.row} ${own.row}`}>
                    {renaming === o.name ? (
                      <form className={styles.rename} onSubmit={(e) => { e.preventDefault(); void rename(o.name); }}>
                        <Field label={`Nouveau nom de ${o.name}`} maxLength={30} autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} />
                        <Button type="submit" variant="ink">OK</Button>
                        <Button variant="secondary" onClick={() => setRenaming('')}>Annuler</Button>
                      </form>
                    ) : (
                      <button type="button" className={styles.name} aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? '' : o.name); setMore(''); }}>
                        <b>{o.name}</b><small>{[plural(o.values.length, 'valeur', 'valeurs'), used.length ? plural(used.length, 'produit', 'produits') : ''].filter(Boolean).join(' · ')}</small>
                        <Icon name="down" size={16} />
                      </button>
                    )}
                    {canEdit && renaming !== o.name ? (
                      <span className={styles.tools}>
                        <button type="button" className={admin.close} aria-label={`Renommer ${o.name}`} onClick={() => { setRenaming(o.name); setNewName(o.name); }}><Icon name="edit" size={18} /></button>
                        <button type="button" className={admin.close} aria-label={`Supprimer ${o.name}`} disabled={busy} onClick={() => void remove(o.name)}><Icon name="trash" size={18} /></button>
                      </span>
                    ) : null}
                  </div>
                  {isOpen ? (
                    <div className={own.body}>
                      {o.values.length ? (
                        <ul className={own.values} aria-label={`Valeurs de ${o.name}`}>
                          {o.values.map((v) => (
                            <li key={v}>{v}{canEdit ? <button type="button" aria-label={`Retirer ${v}`} disabled={busy} onClick={() => void save(removeSavedValue(fiche, o.name, v))}><Icon name="close" size={12} /></button> : null}</li>
                          ))}
                        </ul>
                      ) : <p className={admin.muted}>Aucune valeur.</p>}
                      {canEdit ? (
                        <form className={own.more} onSubmit={(e) => { e.preventDefault(); void addValues(o.name); }}>
                          <Field label={`Ajouter à ${o.name}`} maxLength={400} placeholder="6x6, 13x6" value={more} onChange={(e) => setMore(e.target.value)} />
                          <Button type="submit" variant="secondary" icon="plus" disabled={!more.trim()}>Ajouter</Button>
                        </form>
                      ) : null}
                      {used.length ? (
                        <div className={own.used}>
                          <span className={admin.muted}>Dans vos produits</span>
                          <ul aria-label={`Produits avec ${o.name}`}>
                            {used.map((p) => { const img = productPhoto(p); return <li key={p.id}>{img ? <img src={img} alt="" /> : <i aria-hidden="true" />}<b>{p.name}</b></li>; })}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className={own.note}>Un changement ici sert aux prochains produits. Vos produits déjà faits ne changent pas.</p>
        </section>
        <div><ButtonLink href="/admin/produits/" variant="secondary">Voir les produits</ButtonLink></div>
      </div>
    </>
  );
}
