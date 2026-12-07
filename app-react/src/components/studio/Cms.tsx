'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFlip } from '@/lib/motion';
import { ColorField } from '@/components/ui/ColorField';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import type { CmsField, CmsFieldKind, CmsItem, CmsValue, Collection, RichBlock, SiteDoc } from '@/lib/studio/doc';
import {
  addCollection, addField, addItem, allCollections, autoMapping, builtinCollections, duplicateItem, FIELD_KINDS, FIELD_LABEL, importRows, itemTitle, itemWords,
  moveField, moveItem, moveItemTo, parseCsv, removeCollection, removeField, removeItems, sortItems, templateOf, toCsv, updateCollection, updateField, updateItem, userCollections,
  valueText, type ValueCtx,
} from '@/lib/studio/cms';
import { currencyOf, type StoreData } from '@/lib/studio/jehre';
import { cleanRich, richHtml } from '@/lib/studio/rich';
import { ActionMenu, IconBtn, Num, Pick, Seg, Switch, Text, kit } from './Kit';
import type { Upload } from './Inspector';
import c from './cms.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const vcOf = (doc: SiteDoc, data: StoreData | null): ValueCtx => ({ currency: currencyOf(data?.fiche ?? null), colls: allCollections(doc, data) });
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/** « CMS »: her collections, and Jehre's (her store's products, services, active codes: read only). A click opens the
 *  collection in a full panel. */
export function CmsPanel({ doc, change, data, onOpen }: { doc: SiteDoc; change: Change; data: StoreData | null; onOpen: (id: string) => void }) {
  const mine = userCollections(doc);
  const jehre = builtinCollections(data);
  return (
    <div className={c.panel}>
      <div className={c.head}>
        <span>{count(mine.length, 'collection')}</span>
        <IconBtn icon="plus" label="Nouvelle collection" onClick={() => { const r = addCollection(doc, mine.length ? `Collection ${mine.length + 1}` : 'Articles'); if (!r.id) return; change(() => r.doc); onOpen(r.id); }} />
      </div>
      {!mine.length ? <p className={c.empty}>Articles, recettes, réalisations… Une collection, puis ses éléments.</p> : null}
      <ul className={c.colls} aria-label="Vos collections">
        {mine.map((x) => (
          <li key={x.id}><button type="button" onClick={() => onOpen(x.id)}><Icon name="layers" size={14} /><b>{x.name}</b><small>{x.items.length}</small></button></li>
        ))}
      </ul>
      <h3 className={c.sub}>Jehre</h3>
      <ul className={c.colls} aria-label="Collections Jehre">
        {jehre.map((x) => (
          <li key={x.id}><button type="button" onClick={() => onOpen(x.id)}><Icon name={x.id === '@produits' ? 'tag' : x.id === '@prestations' ? 'check' : 'sparkle'} size={14} /><b>{x.name}</b><small>{data ? x.items.length : '…'}</small></button></li>
        ))}
      </ul>
      <p className={c.note}>Lecture seule : elles se gèrent dans le tableau de bord.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ the collection: its items, its fields */
type View = 'items' | 'fields' | 'import';
export function CollectionSheet({ doc, id, change, data, upload, onClose, onDeleted, onTemplate, onOpenPage, onProduct }: {
  doc: SiteDoc; id: string; change: Change; data: StoreData | null; upload: Upload; onClose: () => void;
  /** an item deleted: the editor says so, with « Annuler » */
  onDeleted: (text: string) => void;
  /** « Créer la page de collection » */
  onTemplate: (collId: string) => void;
  onOpenPage: (pageId: string) => void;
  /** « Produits »: a product opened as its own page in the Studio (when she may change her products) */
  onProduct?: (productId: string) => void;
}) {
  const coll = allCollections(doc, data).find((x) => x.id === id);
  const [view, setView] = useState<View>('items');
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [flt, setFlt] = useState('');
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' }>({ field: '', dir: 'asc' });
  const [csv, setCsv] = useState<{ rows: string[][]; map: string[] } | null>(null);
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!msg) return; const t = window.setTimeout(() => setMsg(''), 5000); return () => window.clearTimeout(t); }, [msg]);
  const vc = useMemo(() => vcOf(doc, data), [doc, data]);
  /* « Glisser-déposer »: a row taken by its handle, dropped before or after another (the others glide to their place) */
  const [drag, setDrag] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  useFlip(body);
  if (!coll) return null;
  const ro = !!coll.builtin;
  const openProduct = coll.id === '@produits' ? onProduct : undefined;
  const item = open ? coll.items.find((x) => x.id === open) : undefined;
  const tpl = ro ? undefined : templateOf(doc, coll.id);

  // the table: searched, filtered, sorted
  const filters = [
    { value: '', label: 'Tous' },
    ...(ro ? [] : [{ value: 'st:pub', label: 'Publiés' }, { value: 'st:draft', label: 'Brouillons' }]),
    ...coll.fields.flatMap((f) => (f.kind === 'choice' ? (f.options ?? []).map((o) => ({ value: `f:${f.id}:${o}`, label: `${f.name} : ${o}` })) : f.kind === 'bool' ? [{ value: `b:${f.id}`, label: `${f.name} : oui` }] : [])),
  ];
  const words = q.trim().toLowerCase();
  let rows = coll.items.filter((it) => {
    if (words && !itemWords(coll, it, vc).includes(words)) return false;
    if (flt === 'st:pub') return !it.draft;
    if (flt === 'st:draft') return !!it.draft;
    if (flt.startsWith('f:')) { const [, fid, ...o] = flt.split(':'); return it.values[fid!] === o.join(':'); }
    if (flt.startsWith('b:')) return it.values[flt.slice(2)] === true;
    return true;
  });
  rows = sortItems(coll, rows, sort.field, sort.dir, vc);
  const cols = coll.fields.filter((f) => f.kind !== 'rich' && f.kind !== 'gallery').slice(0, ro ? 6 : 5);
  const sortBy = (field: string) => setSort((s) => (s.field === field ? (s.dir === 'asc' ? { field, dir: 'desc' } : { field: '', dir: 'asc' }) : { field, dir: 'asc' }));
  const manual = !sort.field && !words && !flt;
  const canDrag = manual && !ro && coll.items.length > 1;
  const dropRow = () => {
    if (!drag || !dropAt || drag === dropAt.id) return;
    const others = coll.items.filter((x) => x.id !== drag);
    const k = others.findIndex((x) => x.id === dropAt.id);
    if (k >= 0) change((d) => moveItemTo(d, coll.id, drag, k + (dropAt.after ? 1 : 0)));
  };

  const exportCsv = () => {
    const blob = new Blob([toCsv(coll, vc.colls)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${coll.slug}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const readCsv = async (f: File) => {
    const text = await f.text();
    const all = parseCsv(text);
    if (all.length < 2) { setMsg('Ce fichier est vide.'); return; }
    setCsv({ rows: all, map: autoMapping(coll, all[0]!) });
    setView('import');
  };
  const remove = (it: CmsItem) => { change((d) => removeItems(d, coll.id, [it.id])); setOpen(null); setAsk(false); onDeleted(`« ${itemTitle(it)} » supprimé.`); };
  const add = () => { const r = addItem(doc, coll.id); if (!r.id) { setMsg('500 éléments au plus.'); return; } change(() => r.doc); setOpen(r.id); setView('items'); };

  const rowMenu = (it: CmsItem, i: number) => [
    { label: 'Modifier', icon: 'edit' as const, onSelect: () => setOpen(it.id) },
    { label: 'Dupliquer', icon: 'copy' as const, onSelect: () => { const r = duplicateItem(doc, coll.id, it.id); if (r.id) change(() => r.doc); } },
    { label: 'Monter', icon: 'up' as const, disabled: !manual || i === 0, onSelect: () => change((d) => moveItem(d, coll.id, it.id, -1)) },
    { label: 'Descendre', icon: 'down' as const, disabled: !manual || i === rows.length - 1, onSelect: () => change((d) => moveItem(d, coll.id, it.id, 1)) },
    { label: 'Supprimer', icon: 'trash' as const, danger: true, onSelect: () => remove(it) },
  ];

  return (
    <Sheet title={item ? itemTitle(item) : coll.name} sub={item ? coll.name : ro ? 'Collection Jehre' : count(coll.items.length, 'élément')} onClose={onClose} expandable defaultFull wide>
      <div className={`${kit.root} ${c.sheet}`}>
        {item && !ro ? (
          <ItemEditor key={item.id} doc={doc} coll={coll} item={item} change={change} upload={upload} vc={vc} prefix={tpl?.path}
            onBack={() => { setOpen(null); setAsk(false); }} ask={ask} setAsk={setAsk} onRemove={() => remove(item)}
            onDuplicate={() => { const r = duplicateItem(doc, coll.id, item.id); if (r.id) { change(() => r.doc); setOpen(r.id); } }} />
        ) : view === 'import' && csv ? (
          <ImportView coll={coll} csv={csv} setCsv={setCsv} onCancel={() => { setCsv(null); setView('items'); }}
            onImport={() => { const r = importRows(doc, coll.id, csv.rows.slice(1), csv.map); change(() => r.doc); setCsv(null); setView('items'); setMsg(`${count(r.added, 'élément ajouté', 'éléments ajoutés')}${r.updated ? `, ${r.updated} mis à jour` : ''}.`); }} />
        ) : (
          <>
            {ro ? (
              <div className={c.ro} role="note">
                <Icon name={openProduct ? 'edit' : 'lock'} size={14} /><span>{openProduct ? 'Cliquez un produit pour le modifier.' : 'Lecture seule. Elles se gèrent dans le tableau de bord.'}</span>
                <a className={`${kit.btn} ${kit.btnPrimary}`} href={coll.edit} target="_blank" rel="noopener">Modifier dans le tableau de bord<Icon name="external" size={13} /></a>
              </div>
            ) : (
              <Seg label="Vue de la collection" value={view} onChange={(v) => setView(v)} options={[{ value: 'items', label: 'Éléments' }, { value: 'fields', label: 'Champs' }]} />
            )}
            {view === 'fields' && !ro ? (
              <FieldsView doc={doc} coll={coll} change={change} tpl={tpl} onTemplate={() => onTemplate(coll.id)} onOpenPage={onOpenPage} onDelete={() => { change((d) => removeCollection(d, coll.id)); onClose(); }} />
            ) : (
              <>
                <div className={c.bar}>
                  <div className={c.search}><Icon name="search" size={14} /><input className={kit.input} type="search" aria-label="Rechercher dans la collection" placeholder="Rechercher" value={q} onChange={(ev) => setQ(ev.target.value)} spellCheck={false} /></div>
                  {filters.length > 1 ? <div className={c.filter}><Pick label="Filtre" value={flt} onChange={setFlt} options={filters} /></div> : null}
                  <span className={c.grow} />
                  {!ro ? <button type="button" className={kit.btn} onClick={() => file.current?.click()}><Icon name="upload" size={14} />Importer</button> : null}
                  <button type="button" className={kit.btn} disabled={!coll.items.length} onClick={exportCsv}><Icon name="downArrow" size={14} />Exporter</button>
                  {!ro ? <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={add}><Icon name="plus" size={14} />Nouvel élément</button> : null}
                  <input ref={file} type="file" hidden accept=".csv,text/csv" aria-label="Choisir un fichier CSV" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void readCsv(f); }} />
                </div>
                {!coll.items.length ? <p className={c.none}>{ro ? (data ? 'Rien pour l’instant.' : 'Lecture de la boutique…') : 'Aucun élément. « Nouvel élément » ou « Importer ».'}</p> : (
                  <div className={c.tableBox}>
                    <table className={c.table} aria-label={`Éléments de ${coll.name}`}>
                      <thead>
                        <tr>
                          {canDrag ? <th className={c.gripCell} aria-label="Ordre" /> : null}
                          {cols.map((f) => (
                            <th key={f.id} aria-sort={sort.field === f.id ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                              <button type="button" onClick={() => sortBy(f.id)}>{f.name}<i aria-hidden="true">{sort.field === f.id ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</i></button>
                            </th>
                          ))}
                          {!ro ? <th aria-sort="none"><span>Statut</span></th> : null}
                          {!ro ? <th aria-label="Actions" /> : null}
                        </tr>
                      </thead>
                      <tbody ref={body}>
                        {rows.map((it, i) => (
                          <tr key={it.id} data-flip={it.id} data-draft={it.draft || undefined} data-dragging={drag === it.id || undefined} data-drop={dropAt?.id === it.id && drag && drag !== it.id ? (dropAt.after ? 'after' : 'before') : undefined}
                            draggable={canDrag || undefined}
                            onDragStart={canDrag ? (ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', it.id); setDrag(it.id); } : undefined}
                            onDragOver={canDrag ? (ev) => { if (!drag) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; const r = ev.currentTarget.getBoundingClientRect(); const after = ev.clientY > r.top + r.height / 2; setDropAt((x) => (x?.id === it.id && x.after === after ? x : { id: it.id, after })); } : undefined}
                            onDrop={canDrag ? (ev) => { ev.preventDefault(); dropRow(); setDrag(null); setDropAt(null); } : undefined}
                            onDragEnd={canDrag ? () => { setDrag(null); setDropAt(null); } : undefined}
                            onClick={ro ? (openProduct ? () => openProduct(it.id) : undefined) : (ev) => { if (!(ev.target as HTMLElement).closest('button,a,[role="menu"]')) setOpen(it.id); }}>
                            {canDrag ? <td className={c.gripCell}><span className={c.grip} title="Glisser pour changer l’ordre" aria-label={`Déplacer ${itemTitle(it)}`}><Icon name="grip" size={14} /></span></td> : null}
                            {cols.map((f, k) => (
                              <td key={f.id}>
                                {k === 0 && !ro ? <button type="button" className={c.open} onClick={() => setOpen(it.id)}>{itemTitle(it)}</button>
                                  : k === 0 && openProduct ? <button type="button" className={c.open} onClick={(ev) => { ev.stopPropagation(); openProduct(it.id); }}>{itemTitle(it)}</button>
                                  : f.kind === 'image' ? (typeof it.values[f.id] === 'string' && it.values[f.id] ? <img className={c.thumb} src={it.values[f.id] as string} alt="" /> : null)
                                  : f.kind === 'color' && typeof it.values[f.id] === 'string' ? <span className={c.swatchCell}><i style={{ background: it.values[f.id] as string }} />{it.values[f.id] as string}</span>
                                  : <span>{valueText(f, it.values[f.id], vc)}</span>}
                              </td>
                            ))}
                            {!ro ? <td className={c.state}>{it.draft ? 'Brouillon' : 'Publié'}</td> : null}
                            {!ro ? <td className={c.act}><ActionMenu label={`Actions : ${itemTitle(it)}`} items={rowMenu(it, i)} /></td> : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className={c.count}>{rows.length === coll.items.length ? count(coll.items.length, 'élément') : `${rows.length} sur ${coll.items.length}`}{!ro && !manual && coll.items.length > 1 ? ' · triés : l’ordre se change sans tri' : canDrag ? ' · glissez pour changer l’ordre' : ''}</p>
              </>
            )}
          </>
        )}
        {msg ? <p className={c.msg} role="status">{msg}</p> : null}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ an item: every field */
function ItemEditor({ doc, coll, item, change, upload, vc, prefix, onBack, ask, setAsk, onRemove, onDuplicate }: {
  doc: SiteDoc; coll: Collection; item: CmsItem; change: Change; upload: Upload; vc: ValueCtx; prefix?: string;
  onBack: () => void; ask: boolean; setAsk: (v: boolean) => void; onRemove: () => void; onDuplicate: () => void;
}) {
  const set = (fid: string, v: CmsValue | undefined, key?: string) => change((d) => updateItem(d, coll.id, item.id, { values: { [fid]: v } }), key ?? `cms-${item.id}-${fid}`);
  return (
    <div className={c.item}>
      <div className={c.bar}>
        <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={onBack}><Icon name="back" size={14} />Tous les éléments</button>
        <span className={c.grow} />
        <Seg label="État de l’élément" value={item.draft ? 'draft' : 'pub'} onChange={(v) => change((d) => updateItem(d, coll.id, item.id, { draft: v === 'draft' }))} options={[{ value: 'draft', label: 'Brouillon' }, { value: 'pub', label: 'Publié' }]} />
        <button type="button" className={kit.btn} onClick={onDuplicate}><Icon name="copy" size={14} />Dupliquer</button>
        {ask ? <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={onRemove}>Confirmer</button>
          : <button type="button" className={`${kit.btn} ${kit.btnDanger}`} onClick={() => setAsk(true)}><Icon name="trash" size={14} />Supprimer</button>}
      </div>
      <div className={c.form}>
        {coll.fields.map((f) => (
          <div key={f.id} className={c.field}>
            <label className={c.flabel} htmlFor={`f-${f.id}`}>{f.name}<small>{FIELD_LABEL[f.kind]}</small></label>
            <div className={c.fval}><FieldInput doc={doc} coll={coll} f={f} item={item} set={set} upload={upload} vc={vc} /></div>
          </div>
        ))}
        <div className={c.field}>
          <label className={c.flabel} htmlFor="f-slug">Adresse<small>{prefix ? `${prefix}…` : 'Sans page'}</small></label>
          <div className={c.fval}>
            <div className={c.slug}>{prefix ? <span>{prefix}</span> : null}<SlugInput value={item.slug} onChange={(v) => change((d) => updateItem(d, coll.id, item.id, { slug: v }))} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
function SlugInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Text label="Adresse de l’élément" value={value} onChange={onChange} />;
}

function FieldInput({ doc, coll, f, item, set, upload, vc }: { doc: SiteDoc; coll: Collection; f: CmsField; item: CmsItem; set: (fid: string, v: CmsValue | undefined, key?: string) => void; upload: Upload; vc: ValueCtx }) {
  const v = item.values[f.id];
  const label = `${f.name} (${FIELD_LABEL[f.kind].toLowerCase()})`;
  switch (f.kind) {
    case 'text': return <Text label={f.name} area={f.id !== 'title' && typeof v === 'string' && v.length > 60} value={typeof v === 'string' ? v : ''} onChange={(x) => set(f.id, f.id === 'title' ? (x.trim() || itemTitle(item)) : x)} />;
    case 'link': return <Text label={label} placeholder="https://…" value={typeof v === 'string' ? v : ''} onChange={(x) => set(f.id, x.trim() ? (/^(https?:|mailto:|tel:|\/|#)/i.test(x.trim()) ? x.trim() : `https://${x.trim()}`) : undefined)} />;
    case 'number': return <Num label={label} value={typeof v === 'number' ? v : undefined} unit={f.money ? currencyLabel(vc.currency) : ''} min={-1e12} max={1e12} step={f.money ? 1 : 0.01} onChange={(x, key) => set(f.id, x, key ?? `cms-${item.id}-${f.id}`)} />;
    case 'date': return <input className={kit.input} type="date" aria-label={label} value={typeof v === 'string' ? v : ''} onChange={(ev) => set(f.id, ev.target.value || undefined)} />;
    case 'bool': return <Switch label={label} on={v === true} onChange={(x) => set(f.id, x)} />;
    case 'color': return <div className={c.color}><ColorField label={label} noneLabel="Aucune" value={typeof v === 'string' ? v : ''} onChange={(x) => set(f.id, x || undefined)} /></div>;
    case 'choice': return <Pick label={label} value={typeof v === 'string' ? v : ''} placeholder="Choisir" onChange={(x) => set(f.id, x || undefined)} options={[{ value: '', label: 'Aucun' }, ...(f.options ?? []).map((o) => ({ value: o, label: o }))]} />;
    case 'image': return <ImageInput label={label} value={typeof v === 'string' ? v : ''} upload={upload} onChange={(x) => set(f.id, x || undefined)} />;
    case 'file': return <FileInput label={label} value={typeof v === 'string' ? v : ''} upload={upload} onChange={(x) => set(f.id, x || undefined)} />;
    case 'gallery': return <GalleryInput label={label} value={Array.isArray(v) ? (v as string[]) : []} upload={upload} onChange={(x) => set(f.id, x.length ? x : undefined)} />;
    case 'rich': return <RichInput label={label} value={cleanRich(v) ?? []} onChange={(x) => set(f.id, x.length ? x : undefined)} />;
    case 'ref': case 'refs': {
      const target = allCollections(doc, null).find((x) => x.id === f.ref) ?? (f.ref === coll.id ? coll : undefined);
      if (!target) return <span className={kit.hint}>Collection introuvable.</span>;
      const opts = target.items.filter((x) => x.id !== item.id || target.id !== coll.id).map((x) => ({ value: x.id, label: itemTitle(x) }));
      if (f.kind === 'ref') return <Pick label={label} value={typeof v === 'string' ? v : ''} placeholder="Choisir" onChange={(x) => set(f.id, x || undefined)} options={[{ value: '', label: 'Aucun' }, ...opts]} />;
      const list = Array.isArray(v) ? (v as string[]) : [];
      return (
        <div className={c.chips}>
          {list.map((rid) => <span key={rid} className={c.chip}>{opts.find((o) => o.value === rid)?.label ?? '—'}<button type="button" aria-label={`Retirer ${opts.find((o) => o.value === rid)?.label ?? ''}`} onClick={() => set(f.id, list.filter((x) => x !== rid))}><Icon name="close" size={11} /></button></span>)}
          <div className={c.chipAdd}><Pick label={`Ajouter : ${f.name}`} value="" placeholder="Ajouter" onChange={(x) => { if (x && !list.includes(x)) set(f.id, [...list, x]); }} options={opts.filter((o) => !list.includes(o.value))} /></div>
        </div>
      );
    }
    default: return null;
  }
}
const currencyLabel = (cur: string): string => ({ XOF: 'FCFA', CAD: '$ CA', USD: '$ US', EUR: '€', MAD: 'DH' } as Record<string, string>)[cur] ?? cur;

function ImageInput({ label, value, upload, onChange }: { label: string; value: string; upload: Upload; onChange: (v: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={c.media}>
      {value ? <img src={value} alt="" /> : <span className={c.blank}><Icon name="image" size={16} /></span>}
      <div className={c.mediaTools}>
        <button type="button" className={kit.btn} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : value ? 'Changer' : 'Envoyer'}</button>
        {value ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => onChange('')}>Retirer</button> : null}
      </div>
      <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label={label} onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; setBusy(true); const u = await upload(f, 'image'); setBusy(false); if (u) onChange(u); }} />
    </div>
  );
}
function FileInput({ label, value, upload, onChange }: { label: string; value: string; upload: Upload; onChange: (v: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={c.mediaTools}>
      {value ? <a className={c.fileName} href={value} target="_blank" rel="noopener">{decodeURIComponent(value.split('/').pop() ?? 'Fichier')}</a> : null}
      <button type="button" className={kit.btn} disabled={busy} onClick={() => file.current?.click()}><Icon name="file" size={14} />{busy ? 'Envoi…' : value ? 'Changer' : 'Envoyer un PDF'}</button>
      {value ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => onChange('')}>Retirer</button> : null}
      <input ref={file} type="file" hidden accept="application/pdf" aria-label={label} onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; setBusy(true); const u = await upload(f, 'file'); setBusy(false); if (u) onChange(u); }} />
    </div>
  );
}
function GalleryInput({ label, value, upload, onChange }: { label: string; value: string[]; upload: Upload; onChange: (v: string[]) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={c.gallery}>
      {value.map((u, i) => (
        <span key={`${u}-${i}`} className={c.gItem}><img src={u} alt="" /><button type="button" aria-label={`Retirer l’image ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon name="close" size={11} /></button></span>
      ))}
      <button type="button" className={c.gAdd} disabled={busy} aria-label={`Ajouter des images : ${label}`} onClick={() => file.current?.click()}>{busy ? '…' : <Icon name="plus" size={16} />}</button>
      <input ref={file} type="file" hidden multiple accept="image/jpeg,image/png,image/webp" aria-label={label} onChange={async (ev) => {
        const fs = [...(ev.target.files ?? [])]; ev.target.value = ''; if (!fs.length) return;
        setBusy(true); const out: string[] = [];
        for (const f of fs.slice(0, 20)) { const u = await upload(f, 'image'); if (u) out.push(u); }
        setBusy(false); if (out.length) onChange([...value, ...out].slice(0, 30));
      }} />
    </div>
  );
}

/** A rich text written in place: bold, italic, a link, lists; read back into blocks (as the canvas does), never HTML. */
function toRich(root: HTMLElement): RichBlock[] {
  const blocks: RichBlock[] = []; let cur: RichBlock | null = null;
  type M = { b?: boolean; i?: boolean; u?: boolean; s?: boolean; href?: string };
  const block = (k: RichBlock['k'], list?: 'ul' | 'ol') => { cur = { k, s: [], ...(list ? { list } : {}) }; blocks.push(cur); return cur; };
  const add = (t: string, m: M, qt: boolean) => { if (!t) return; const b = cur ?? block(qt ? 'quote' : 'p'); b.s.push({ t, ...(m.b ? { b: true } : {}), ...(m.i ? { i: true } : {}), ...(m.u ? { u: true } : {}), ...(m.s ? { s: true } : {}), ...(m.href ? { href: m.href } : {}) }); };
  const walk = (n: Node, m: M, qt: boolean) => {
    if (n.nodeType === 3) { add((n.nodeValue ?? '').replace(/ /g, ' ').replace(/\n/g, ' '), m, qt); return; }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement, tag = el.tagName;
    if (tag === 'BR') { if (!cur) block(qt ? 'quote' : 'p'); cur = null; return; }
    const fw = el.style.fontWeight;
    const mm: M = { b: m.b || tag === 'B' || tag === 'STRONG' || fw === 'bold' || +fw >= 600, i: m.i || tag === 'I' || tag === 'EM', u: m.u || tag === 'U', s: m.s || tag === 'S' || tag === 'STRIKE', href: tag === 'A' ? el.getAttribute('href') ?? '' : m.href };
    if (tag === 'UL' || tag === 'OL') { cur = null; [...el.children].forEach((li) => { block('li', tag === 'OL' ? 'ol' : 'ul'); li.childNodes.forEach((x) => walk(x, mm, false)); cur = null; }); return; }
    if (tag === 'BLOCKQUOTE') { cur = null; el.childNodes.forEach((x) => walk(x, mm, true)); cur = null; return; }
    const blk = el !== root && (tag === 'DIV' || tag === 'P' || /^H[1-6]$/.test(tag));
    if (blk && cur && (cur as RichBlock).s.length) cur = null;
    el.childNodes.forEach((x) => walk(x, mm, qt));
    if (blk) cur = null;
  };
  walk(root, {}, false);
  return cleanRich(blocks) ?? [];
}
function RichInput({ label, value, onChange }: { label: string; value: RichBlock[]; onChange: (v: RichBlock[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const html = useMemo(() => richHtml(value, (h) => h), [value]);
  useEffect(() => { const el = box.current; if (el && document.activeElement !== el) el.innerHTML = html; }, [html]);
  const cmd = (name: string, arg?: string) => { box.current?.focus(); document.execCommand(name, false, arg); };
  // « Lien »: its address typed in the bar (the words chosen are kept meanwhile)
  const [linking, setLinking] = useState(false);
  const range = useRef<Range | null>(null);
  const link = (u: string) => {
    setLinking(false);
    const sel = window.getSelection();
    box.current?.focus();
    if (range.current && sel) { sel.removeAllRanges(); sel.addRange(range.current); }
    const t = u.trim();
    document.execCommand(t ? 'createLink' : 'unlink', false, t ? (/^(https?:|mailto:|tel:|\/|#)/i.test(t) ? t : `https://${t}`) : undefined);
    if (box.current) onChange(toRich(box.current));
  };
  return (
    <div className={c.rich}>
      <div className={c.richBar} role="toolbar" aria-label={`Mise en forme : ${label}`} onMouseDown={(ev) => ev.preventDefault()}>
        <button type="button" aria-label="Gras" title="Gras" onClick={() => cmd('bold')}><Icon name="bold" size={14} /></button>
        <button type="button" aria-label="Italique" title="Italique" onClick={() => cmd('italic')}><Icon name="italic" size={14} /></button>
        <button type="button" aria-label="Liste à puces" title="Liste à puces" onClick={() => cmd('insertUnorderedList')}><Icon name="listBullet" size={14} /></button>
        <button type="button" aria-label="Liste numérotée" title="Liste numérotée" onClick={() => cmd('insertOrderedList')}><Icon name="listNumber" size={14} /></button>
        <button type="button" aria-label="Lien" title="Lien" aria-pressed={linking} onClick={() => { const sel = window.getSelection(); range.current = sel && sel.rangeCount && box.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null; setLinking((x) => !x); }}><Icon name="link" size={14} /></button>
        {linking ? (
          <form className={c.richLink} onMouseDown={(ev) => ev.stopPropagation()} onSubmit={(ev) => { ev.preventDefault(); link(String(new FormData(ev.currentTarget).get('u') ?? '')); }}>
            <input name="u" className={kit.input} autoFocus aria-label="Adresse du lien" placeholder="https://…" onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setLinking(false); } }} />
            <button type="submit" className={`${kit.btn} ${kit.btnPrimary}`}>OK</button>
          </form>
        ) : null}
      </div>
      <div ref={box} className={c.richBox} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label}
        onBlur={(ev) => { const next = toRich(ev.currentTarget); if (JSON.stringify(next) !== JSON.stringify(value)) onChange(next); }}
        onPaste={(ev) => { ev.preventDefault(); document.execCommand('insertText', false, ev.clipboardData.getData('text/plain')); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ the fields of a collection */
function FieldsView({ doc, coll, change, tpl, onTemplate, onOpenPage, onDelete }: {
  doc: SiteDoc; coll: Collection; change: Change; tpl: ReturnType<typeof templateOf>; onTemplate: () => void; onOpenPage: (id: string) => void; onDelete: () => void;
}) {
  const [ask, setAsk] = useState(false);
  const others = userCollections(doc);
  const kinds = FIELD_KINDS.map((k) => ({ label: FIELD_LABEL[k], onSelect: () => { const r = addField(doc, coll.id, k); if (r.id) change(() => r.doc); } }));
  return (
    <div className={c.fields}>
      <div className={c.form}>
        <div className={c.field}><label className={c.flabel}>Nom</label><div className={c.fval}><Text label="Nom de la collection" value={coll.name} onChange={(v) => change((d) => updateCollection(d, coll.id, { name: v }))} /></div></div>
        <div className={c.field}><label className={c.flabel}>Page<small>Une par élément</small></label>
          <div className={c.fval}>
            {tpl ? <button type="button" className={kit.btn} onClick={() => onOpenPage(tpl.id)}><Icon name="pages" size={14} />Ouvrir la page · {tpl.path}:slug</button>
              : <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={onTemplate}><Icon name="plus" size={14} />Créer la page de collection</button>}
          </div>
        </div>
      </div>
      <h3 className={c.sub}>Champs</h3>
      <ul className={c.fieldList} aria-label="Champs">
        {coll.fields.map((f, i) => (
          <li key={f.id}>
            <div className={c.fname}><Text label={`Nom du champ ${f.name}`} value={f.name} onChange={(v) => change((d) => updateField(d, coll.id, f.id, { name: v }))} /></div>
            <div className={c.fkind}>
              {f.id === 'title' ? <span className={kit.label}>Texte · titre</span> : (
                <Pick label={`Type du champ ${f.name}`} value={f.kind} onChange={(v) => change((d) => updateField(d, coll.id, f.id, { kind: v as CmsFieldKind, ...(v === 'ref' || v === 'refs' ? { ref: f.ref ?? others.find((x) => x.id !== coll.id)?.id ?? coll.id } : {}), ...(v === 'choice' && !f.options ? { options: ['Option 1', 'Option 2'] } : {}) }))}
                  options={FIELD_KINDS.map((k) => ({ value: k, label: FIELD_LABEL[k] }))} />
              )}
            </div>
            <div className={c.fextra}>
              {f.kind === 'choice' ? <Text label={`Choix de ${f.name}`} placeholder="Option 1, Option 2" value={(f.options ?? []).join(', ')} onChange={(v) => change((d) => updateField(d, coll.id, f.id, { options: v.split(',') }))} /> : null}
              {f.kind === 'ref' || f.kind === 'refs' ? <Pick label={`Collection de ${f.name}`} value={f.ref ?? ''} onChange={(v) => change((d) => updateField(d, coll.id, f.id, { ref: v }))} options={others.map((x) => ({ value: x.id, label: x.name }))} /> : null}
              {f.kind === 'number' ? <label className={c.inline}><Switch label={`${f.name} : un prix`} on={!!f.money} onChange={(v) => change((d) => updateField(d, coll.id, f.id, { money: v || undefined }))} /><span>Prix</span></label> : null}
            </div>
            <div className={c.ftools}>
              <IconBtn icon="up" label={`Monter ${f.name}`} disabled={i < 2} onClick={() => change((d) => moveField(d, coll.id, f.id, -1))} />
              <IconBtn icon="down" label={`Descendre ${f.name}`} disabled={i === 0 || i === coll.fields.length - 1} onClick={() => change((d) => moveField(d, coll.id, f.id, 1))} />
              <IconBtn icon="trash" label={`Supprimer ${f.name}`} disabled={f.id === 'title'} onClick={() => change((d) => removeField(d, coll.id, f.id))} />
            </div>
          </li>
        ))}
      </ul>
      <div className={c.bar}>
        <ActionMenu label="Ajouter un champ" icon="plus" items={kinds} className={`${kit.btn}`} text="+ Ajouter un champ" />
        <span className={c.grow} />
        {ask ? <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={onDelete}>Confirmer la suppression</button>
          : <button type="button" className={`${kit.btn} ${kit.btnDanger}`} onClick={() => setAsk(true)}><Icon name="trash" size={14} />Supprimer la collection</button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ « Importer »: each column to a field */
function ImportView({ coll, csv, setCsv, onCancel, onImport }: { coll: Collection; csv: { rows: string[][]; map: string[] }; setCsv: (v: { rows: string[][]; map: string[] }) => void; onCancel: () => void; onImport: () => void }) {
  const head = csv.rows[0]!, first = csv.rows[1] ?? [];
  const opts = [{ value: '', label: 'Ignorer' }, { value: 'slug', label: 'Adresse' }, { value: 'status', label: 'Statut' }, ...coll.fields.map((f) => ({ value: f.id, label: f.name }))];
  const n = csv.rows.length - 1;
  return (
    <div className={c.import}>
      <p className={kit.hint}>{count(n, 'ligne')}. Choisissez le champ de chaque colonne.</p>
      <ul className={c.mapList} aria-label="Colonnes du fichier">
        {head.map((h, i) => (
          <li key={`${h}-${i}`}>
            <span className={c.mapCol}><b>{h || `Colonne ${i + 1}`}</b><small>{(first[i] ?? '').slice(0, 60)}</small></span>
            <Icon name="arrowRight" size={14} />
            <Pick label={`Champ de la colonne ${h || i + 1}`} value={csv.map[i] ?? ''} onChange={(v) => setCsv({ ...csv, map: csv.map.map((x, j) => (j === i ? v : x === v && v ? '' : x)) })} options={opts} />
          </li>
        ))}
      </ul>
      <div className={c.bar}>
        <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={onCancel}>Annuler</button>
        <span className={c.grow} />
        <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} disabled={!csv.map.some(Boolean)} onClick={onImport}>Importer {count(n, 'ligne')}</button>
      </div>
    </div>
  );
}
