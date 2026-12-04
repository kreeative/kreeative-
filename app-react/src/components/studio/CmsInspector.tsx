'use client';

import { Icon } from '@/components/ui/Icon';
import { parentOf, setStyle, updateNode, type CmsFilter, type CmsList, type CmsOp, type SiteDoc, type StudioNode } from '@/lib/studio/doc';
import { allCollections, bindable, bindContext, collectionOf, fieldOf, OPS, opsFor } from '@/lib/studio/cms';
import { hasItemPage, setListCollection } from '@/lib/studio/blocks';
import type { StoreData } from '@/lib/studio/jehre';
import { Group, Num, Pick, Row, Seg, Text, kit } from './Kit';
import cm from './cms.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const PROP_LABEL = { text: 'Relier le texte à un champ', src: 'Relier l’image à un champ', href: 'Relier le lien à un champ' } as const;

/** « relier à un champ »: a text, an image or a link of a list's card (or of a « Page de collection ») takes the
 *  item's field. A small row at the top of its group; « Aucun » gives it back its own value. */
export function BindRow({ doc, n, pageId, data, change, prop }: { doc: SiteDoc; n: StudioNode; pageId: string; data: StoreData | null; change: Change; prop: 'text' | 'src' | 'href' }) {
  const ctx = bindContext(doc, n.id, pageId, data);
  if (!ctx) return null;
  const opts = [{ value: '', label: 'Aucun' }, ...bindable(ctx.coll, prop).map((f) => ({ value: f.id, label: f.name }))];
  if (prop === 'href' && hasItemPage(doc, ctx.coll.id)) opts.splice(1, 0, { value: '@page', label: 'Page de l’élément' });
  if (ctx.page && hasItemPage(doc, ctx.coll.id)) {
    if (prop === 'text') opts.push({ value: 'prev:title', label: 'Titre précédent' }, { value: 'next:title', label: 'Titre suivant' });
    if (prop === 'href') opts.push({ value: 'prev:@page', label: 'Élément précédent' }, { value: 'next:@page', label: 'Élément suivant' });
  }
  if (opts.length < 2) return null;
  const cur = n.bind?.[prop] ?? '';
  const set = (v: string) => change((d) => {
    const b = { ...d.nodes[n.id]!.bind, [prop]: v || undefined };
    Object.keys(b).forEach((k) => { if (!b[k as keyof typeof b]) delete b[k as keyof typeof b]; });
    return updateNode(d, n.id, { bind: Object.keys(b).length ? b : undefined });
  });
  return (
    <Row label="Champ">
      <div className={cm.bound} title={`${ctx.coll.name} : ${PROP_LABEL[prop].toLowerCase()}`}>
        <Pick label={PROP_LABEL[prop]} value={cur} onChange={set} options={opts.some((o) => o.value === cur) ? opts : [...opts, { value: cur, label: 'Champ supprimé' }]} />
        <Icon name="link" size={13} />
      </div>
    </Row>
  );
}

/** « Liste CMS »: its collection, its look (grid, list, carousel), how many, the order, filters, what is past the
 *  first ones (« Voir plus », page numbers). A part of it (its card, its empty state…): the way back to the list. */
export function CmsListGroup({ doc, n, change, data, select }: { doc: SiteDoc; n: StudioNode; change: Change; data: StoreData | null; select: (ids: string[]) => void }) {
  if (!n.cmsList) {
    const list = parentOf(doc, n.id);
    return (
      <Group title="Liste CMS">
        <p className={kit.hint}>{n.cmsRole === 'item' ? 'La carte, une fois par élément. Reliez ses textes, images et liens à des champs.' : n.cmsRole === 'empty' ? 'Montré quand la liste est vide.' : 'Montré quand il reste des éléments.'}</p>
        {list?.cmsList ? <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={() => select([list.id])}>Sélectionner la liste</button> : null}
      </Group>
    );
  }
  const l = n.cmsList;
  const colls = allCollections(doc, data);
  const c = collectionOf(doc, l.coll, data);
  const setList = (patch: Partial<CmsList>, key?: string) => change((d) => {
    const next = { ...d.nodes[n.id]!.cmsList!, ...patch };
    (Object.keys(next) as (keyof CmsList)[]).forEach((k) => { if (next[k] === undefined) delete next[k]; });
    return updateNode(d, n.id, { cmsList: next });
  }, key);
  const cards = (n.children ?? []).filter((x) => doc.nodes[x]?.cmsRole === 'item');
  const layout = (v: 'grid' | 'list' | 'carousel') => change((d0) => {
    let d = updateNode(d0, n.id, { cmsList: { ...l, layout: v } });
    if (v === 'grid') {
      d = setStyle(d, [n.id], 'base', { layout: 'grid', columns: 3, direction: undefined, overflow: undefined, wrap: undefined, align: 'start' });
      d = setStyle(d, [n.id], 'tablet', { columns: 2 }); d = setStyle(d, [n.id], 'phone', { columns: 1 });
      d = setStyle(d, cards, 'base', { widthMode: 'fill', width: undefined });
    } else if (v === 'list') {
      d = setStyle(d, [n.id], 'base', { layout: 'stack', direction: 'column', align: 'stretch', overflow: undefined, wrap: undefined, columns: undefined });
      d = setStyle(d, [n.id], 'tablet', { columns: undefined }); d = setStyle(d, [n.id], 'phone', { columns: undefined });
      d = setStyle(d, cards, 'base', { widthMode: 'fill', width: undefined });
    } else {
      d = setStyle(d, [n.id], 'base', { layout: 'stack', direction: 'row', align: 'start', overflow: 'scroll', wrap: undefined, columns: undefined });
      d = setStyle(d, [n.id], 'tablet', { columns: undefined }); d = setStyle(d, [n.id], 'phone', { columns: undefined });
      d = setStyle(d, cards, 'base', { widthMode: 'fixed', width: 300 });
      d = setStyle(d, cards, 'phone', { width: 260 });
    }
    return d;
  });
  const flt = l.filters ?? [];
  const setFlt = (i: number, patch: Partial<CmsFilter>) => setList({ filters: flt.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const sortable = c ? c.fields.filter((f) => f.kind !== 'rich' && f.kind !== 'gallery' && f.kind !== 'refs') : [];
  const filterable = c ? c.fields.filter((f) => opsFor(f).length) : [];
  return (
    <Group title="Liste CMS">
      <Row label="Collection">
        <Pick label="Collection de la liste" value={l.coll} placeholder="Choisir" onChange={(v) => { const x = colls.find((y) => y.id === v); if (x) change((d) => setListCollection(d, n.id, x)); }}
          options={colls.map((x) => ({ value: x.id, label: x.builtin ? `${x.name} · Jehre` : x.name }))} />
      </Row>
      <Row label="Affichage">
        <Seg label="Affichage de la liste" value={l.layout ?? 'grid'} onChange={layout} options={[{ value: 'grid', label: 'Grille' }, { value: 'list', label: 'Liste' }, { value: 'carousel', label: 'Carrousel' }]} />
      </Row>
      <Row label="Nombre"><Num label="Nombre d’éléments" value={l.limit || undefined} min={0} max={500} placeholder="Tous" onChange={(v) => setList({ limit: v || undefined }, `cms-limit-${n.id}`)} /></Row>
      <Row label="Tri">
        <div className={kit.cols}>
          <Pick label="Trier par" value={l.sort?.field ?? ''} onChange={(v) => setList({ sort: v ? { field: v, dir: l.sort?.dir ?? 'asc' } : undefined })}
            options={[{ value: '', label: 'Son ordre' }, ...sortable.map((f) => ({ value: f.id, label: f.name }))]} />
          <Seg label="Sens du tri" value={l.sort?.dir ?? 'asc'} onChange={(v) => setList({ sort: { field: l.sort?.field ?? '', dir: v } })} options={[{ value: 'asc', label: 'Croissant', icon: 'up' }, { value: 'desc', label: 'Décroissant', icon: 'down' }]} />
        </div>
      </Row>
      {flt.map((x, i) => {
        const f = fieldOf(c, x.field);
        const ops = opsFor(f);
        return (
          <Row key={i} label={i ? 'Et' : 'Filtre'}>
            <div className={cm.filterRow}>
              <Pick label={`Filtre ${i + 1} : champ`} value={x.field} onChange={(v) => { const nf = fieldOf(c, v); setFlt(i, { field: v, op: opsFor(nf)[0] ?? 'eq', value: undefined }); }} options={filterable.map((y) => ({ value: y.id, label: y.name }))} />
              <Pick label={`Filtre ${i + 1} : condition`} value={x.op} onChange={(v) => setFlt(i, { op: v as CmsOp })} options={ops.map((o) => ({ value: o, label: OPS[o] }))} />
              <button type="button" className={kit.iconbtn} aria-label={`Retirer le filtre ${i + 1}`} title="Retirer" onClick={() => setList({ filters: flt.filter((_, j) => j !== i).length ? flt.filter((_, j) => j !== i) : undefined })}><Icon name="close" size={13} /></button>
              {x.op === 'yes' || x.op === 'no' ? null : (
                <div className={cm.filterVal}>
                  {f?.kind === 'choice' ? <Pick label={`Filtre ${i + 1} : valeur`} value={x.value ?? ''} placeholder="Choisir" onChange={(v) => setFlt(i, { value: v })} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} />
                    : (f?.kind === 'ref' || f?.kind === 'refs') ? <Pick label={`Filtre ${i + 1} : valeur`} value={x.value ?? ''} placeholder="Choisir" onChange={(v) => setFlt(i, { value: v })} options={(colls.find((y) => y.id === f.ref)?.items ?? []).map((it) => ({ value: it.id, label: String(it.values.title ?? it.slug) }))} />
                    : <Text label={`Filtre ${i + 1} : valeur`} placeholder={f?.kind === 'date' ? 'AAAA-MM-JJ' : 'Valeur'} value={x.value ?? ''} onChange={(v) => setFlt(i, { value: v.trim() })} />}
                </div>
              )}
            </div>
          </Row>
        );
      })}
      {filterable.length && flt.length < 4 ? (
        <button type="button" className={`${kit.btn} ${kit.btnBlock} ${kit.btnGhost}`} onClick={() => { const f = filterable[0]!; setList({ filters: [...flt, { field: f.id, op: opsFor(f)[0] ?? 'eq' }] }); }}><Icon name="plus" size={14} />Ajouter un filtre</button>
      ) : null}
      <Row label="La suite">
        <Pick label="Après les premiers éléments" value={l.more ?? 'none'} onChange={(v) => setList({ more: v === 'none' ? undefined : v as CmsList['more'], ...(v !== 'none' && !l.perPage ? { perPage: 6 } : {}) })}
          options={[{ value: 'none', label: 'Tout montrer' }, { value: 'more', label: '« Voir plus »' }, { value: 'pages', label: 'Pages numérotées' }]} />
      </Row>
      {l.more && l.more !== 'none' ? <Row label="Par page"><Num label="Éléments par page" value={l.perPage ?? 6} min={1} max={60} onChange={(v) => setList({ perPage: v || 6 }, `cms-per-${n.id}`)} /></Row> : null}
      {c?.builtin ? <p className={kit.hint}>{c.name} : se gère dans le tableau de bord.</p> : !c ? <p className={kit.hint}>Choisissez une collection.</p> : null}
    </Group>
  );
}
