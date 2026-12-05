/* Jehre Studio — the CMS (« CMS »; doc.ts › Collection, version 7): her collections, their fields and items, kept in
   the site's document (so « Annuler » works for them as for anything else, and a published page holds what it shows:
   nothing of the CMS is ever read from the base by a visitor). Pure functions: every change returns a new document.

   Jehre's own collections (Produits, Prestations, Codes promo) are made here from her store's data (jehre.ts): read
   only in the Studio, edited in her dashboard; their ids begin with '@'.

   A « Liste CMS » (CmsList on a container) draws its child with cmsRole 'item' once per item (listItems: published
   ones, filtered, sorted, limited); a node of that card takes its words, its picture or its link from a field of the
   item (StudioNode.bind). A « Page de collection » (a page of kind 'cms') is drawn once per published item, at
   <its path><item slug>/; its nodes are bound the same way, and also to the item before and after (prev / next). */

import {
  cmsTemplates, MAX_COLLECTIONS, pageOf, pathTo, MAX_FIELDS, MAX_ITEMS, newId, slugify,
  type CmsField, type CmsFieldKind, type CmsFilter, type CmsItem, type CmsList, type CmsOp, type CmsValue, type Collection, type RichBlock, type SiteDoc,
} from './doc';
import { activePromos, categoriesOf, currencyOf, formatPrice, productsOf, promoAmount, type StoreData } from './jehre';
import { cleanRich, plainRich, richText } from './rich';

export const FIELD_LABEL: Record<CmsFieldKind, string> = {
  text: 'Texte', rich: 'Texte riche', image: 'Image', gallery: 'Galerie', link: 'Lien', number: 'Nombre', date: 'Date', bool: 'Oui / non',
  color: 'Couleur', choice: 'Choix', file: 'Fichier', ref: 'Référence', refs: 'Plusieurs références',
};
export const FIELD_KINDS = Object.keys(FIELD_LABEL) as CmsFieldKind[];
export const BUILTIN = { produits: '@produits', prestations: '@prestations', promos: '@promos' } as const;
export const isBuiltin = (id: string | undefined): boolean => !!id && id.startsWith('@');
/** where her dashboard edits a built-in collection */
export const DASHBOARD: Record<string, string> = { '@produits': '/admin/produits/', '@prestations': '/admin/prestations/', '@promos': '/admin/promos/' };

/* ------------------------------------------------------------------ reading */
export const userCollections = (doc: SiteDoc): Collection[] => doc.cms ?? [];
const durationText = (m: number): string => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`);
/** Jehre's own collections, from her store (empty ones are still listed: she sees what she can bind to) */
export function builtinCollections(data: StoreData | null): Collection[] {
  const f = data?.fiche ?? null;
  const cats = categoriesOf(f);
  const produits: Collection = {
    id: BUILTIN.produits, name: 'Produits', slug: 'produits', builtin: true, edit: DASHBOARD['@produits'],
    fields: [
      { id: 'title', name: 'Nom', kind: 'text' }, { id: 'prix', name: 'Prix', kind: 'number', money: true }, { id: 'description', name: 'Description', kind: 'text' },
      { id: 'image', name: 'Photo', kind: 'image' }, { id: 'photos', name: 'Photos', kind: 'gallery' }, { id: 'categorie', name: 'Catégorie', kind: 'choice', options: cats },
      { id: 'stock', name: 'En stock', kind: 'bool' },
    ],
    items: productsOf(f).map((p) => ({
      id: p.id, slug: p.id, values: { title: p.name, ...(p.price !== null ? { prix: p.price } : {}), description: p.description, image: p.image, photos: p.images, categorie: p.category, stock: p.available },
    })),
  };
  const services = data?.services ?? [];
  const prestations: Collection = {
    id: BUILTIN.prestations, name: 'Prestations', slug: 'prestations', builtin: true, edit: DASHBOARD['@prestations'],
    fields: [
      { id: 'title', name: 'Nom', kind: 'text' }, { id: 'prix', name: 'Prix', kind: 'number', money: true }, { id: 'duree', name: 'Durée', kind: 'text' },
      { id: 'description', name: 'Description', kind: 'text' }, { id: 'categorie', name: 'Catégorie', kind: 'choice', options: [...new Set(services.map((s) => s.category).filter(Boolean))] },
    ],
    items: services.map((s) => ({ id: s.id, slug: s.id, values: { title: s.name, ...(s.price !== null ? { prix: s.price } : {}), duree: s.duration ? durationText(s.duration) : '', description: s.desc, categorie: s.category } })),
  };
  const cur = currencyOf(f);
  const promos: Collection = {
    id: BUILTIN.promos, name: 'Codes promo', slug: 'codes-promo', builtin: true, edit: DASHBOARD['@promos'],
    fields: [{ id: 'title', name: 'Code', kind: 'text' }, { id: 'remise', name: 'Remise', kind: 'text' }, { id: 'fin', name: 'Fin', kind: 'date' }],
    items: activePromos(data?.promos ?? []).map((p) => ({ id: p.code.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) || 'code', slug: p.code.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) || 'code', values: { title: p.code, remise: promoAmount(p, cur), fin: p.endsAt ? p.endsAt.slice(0, 10) : '' } })),
  };
  return [produits, prestations, promos];
}
export const allCollections = (doc: SiteDoc, data: StoreData | null): Collection[] => [...userCollections(doc), ...builtinCollections(data)];
export function collectionOf(doc: SiteDoc, id: string | undefined, data: StoreData | null): Collection | undefined {
  if (!id) return undefined;
  return isBuiltin(id) ? builtinCollections(data).find((c) => c.id === id) : userCollections(doc).find((c) => c.id === id);
}
export const fieldOf = (c: Collection | undefined, id: string | undefined): CmsField | undefined => c?.fields.find((f) => f.id === id);
export const itemTitle = (it: CmsItem): string => (typeof it.values.title === 'string' && it.values.title.trim() ? it.values.title.trim() : 'Sans titre');
/** the items a visitor sees: published, in her order */
export const publishedItems = (c: Collection): CmsItem[] => c.items.filter((i) => !i.draft);
/** the « Page de collection » of a collection */
export const templateOf = (doc: SiteDoc, collId: string): ReturnType<typeof cmsTemplates>[number] | undefined => cmsTemplates(doc).find((p) => p.coll === collId);

/* ------------------------------------------------------------------ values: as words, compared */
export interface ValueCtx { currency: string; colls: Collection[] }
const thousands = (n: number): string => { const r = Math.round(n * 100) / 100; const [w, d] = String(Math.abs(r)).split('.'); return (r < 0 ? '-' : '') + w!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d ? ',' + d : ''); };
export function dateText(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return v;
  const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ''} ${m[1]}`;
}
/** a value as words (a text bound to it, a cell of the table) */
export function valueText(f: CmsField | undefined, v: CmsValue | undefined, ctx: ValueCtx): string {
  if (v === undefined || v === null || !f) return '';
  switch (f.kind) {
    case 'rich': return Array.isArray(v) ? richText(v as RichBlock[]) : String(v);
    case 'number': return typeof v === 'number' ? (f.money ? formatPrice(v, ctx.currency) : thousands(v)) : '';
    case 'date': return typeof v === 'string' ? dateText(v) : '';
    case 'bool': return v === true ? 'Oui' : 'Non';
    case 'gallery': return Array.isArray(v) ? `${v.length} image${v.length > 1 ? 's' : ''}` : '';
    case 'ref': case 'refs': {
      const target = ctx.colls.find((c) => c.id === f.ref);
      const ids = Array.isArray(v) ? (v as string[]) : typeof v === 'string' && v ? [v] : [];
      return ids.map((id) => target?.items.find((x) => x.id === id)).filter((x): x is CmsItem => !!x).map(itemTitle).join(', ');
    }
    default: return typeof v === 'string' ? v : String(v);
  }
}
function compare(f: CmsField | undefined, a: CmsValue | undefined, b: CmsValue | undefined, ctx: ValueCtx): number {
  const none = (x: unknown) => x === undefined || x === '' || x === null;
  if (none(a) && none(b)) return 0; if (none(a)) return 1; if (none(b)) return -1;
  if (f?.kind === 'number') return Number(a) - Number(b);
  if (f?.kind === 'bool') return (a ? 1 : 0) - (b ? 1 : 0);
  if (f?.kind === 'date') return String(a).localeCompare(String(b));
  return valueText(f, a, ctx).localeCompare(valueText(f, b, ctx), 'fr', { sensitivity: 'base', numeric: true });
}
/** sorts items by a field ('' : her order) */
export function sortItems(c: Collection, items: CmsItem[], field: string, dir: 'asc' | 'desc', ctx: ValueCtx): CmsItem[] {
  if (!field) return dir === 'desc' ? [...items].reverse() : items;
  const f = field === 'slug' ? undefined : fieldOf(c, field);
  const get = (it: CmsItem) => (field === 'slug' ? it.slug : it.values[field]);
  const out = [...items].sort((a, b) => compare(f, get(a), get(b), ctx));
  return dir === 'desc' ? out.reverse() : out;
}
export const OPS: Record<CmsOp, string> = { eq: 'est', neq: 'n’est pas', contains: 'contient', yes: 'oui', no: 'non', gt: 'après · plus que', lt: 'avant · moins que' };
/** the operations a field offers in a filter */
export function opsFor(f: CmsField | undefined): CmsOp[] {
  if (!f) return [];
  if (f.kind === 'bool') return ['yes', 'no'];
  if (f.kind === 'number' || f.kind === 'date') return ['eq', 'gt', 'lt'];
  if (f.kind === 'choice' || f.kind === 'ref' || f.kind === 'refs') return ['eq', 'neq'];
  if (f.kind === 'text' || f.kind === 'rich' || f.kind === 'link') return ['eq', 'neq', 'contains'];
  return [];
}
export function matches(c: Collection, it: CmsItem, flt: CmsFilter, ctx: ValueCtx): boolean {
  const f = fieldOf(c, flt.field); if (!f) return true;
  const v = it.values[f.id], want = flt.value ?? '';
  switch (flt.op) {
    case 'yes': return v === true;
    case 'no': return v !== true;
    case 'gt': case 'lt': {
      if (f.kind === 'number') { const a = Number(v), b = Number(want.replace(',', '.')); if (!isFinite(a) || !isFinite(b) || v === undefined) return false; return flt.op === 'gt' ? a > b : a < b; }
      if (typeof v !== 'string' || !v) return false;
      return flt.op === 'gt' ? v > want : v < want;
    }
    case 'contains': return valueText(f, v, ctx).toLowerCase().includes(want.toLowerCase());
    case 'eq': case 'neq': {
      let hit: boolean;
      if (f.kind === 'refs') hit = Array.isArray(v) && (v as string[]).includes(want);
      else if (f.kind === 'number') hit = v !== undefined && Number(v) === Number(want.replace(',', '.'));
      else hit = (typeof v === 'string' ? v : valueText(f, v, ctx)).trim().toLowerCase() === want.trim().toLowerCase();
      return flt.op === 'eq' ? hit : !hit;
    }
    default: return true;
  }
}
/** What a « Liste CMS » shows: published items, filtered, sorted, at most `limit`. */
export function listItems(c: Collection, l: CmsList, ctx: ValueCtx): CmsItem[] {
  let items = publishedItems(c).filter((it) => (l.filters ?? []).every((flt) => matches(c, it, flt, ctx)));
  if (l.sort) items = sortItems(c, items, l.sort.field, l.sort.dir, ctx);
  return l.limit && l.limit > 0 ? items.slice(0, l.limit) : items;
}

/* ------------------------------------------------------------------ a bound node: what it shows of its item */
export interface ItemCtx {
  coll: Collection; item: CmsItem;
  /** the items in her order (published): the one before and after */
  order: CmsItem[];
  /** an item's page (none: the collection has no « Page de collection ») */
  url: (it: CmsItem) => string | undefined;
  vc: ValueCtx;
}
/** 'prev:title' → the item before and its field */
function refOf(ic: ItemCtx, ref: string): { it: CmsItem | undefined; key: string } {
  const m = /^(prev|next):(.+)$/.exec(ref);
  if (!m) return { it: ic.item, key: ref };
  // her order: the first has none before it, the last none after it
  const i = ic.order.findIndex((x) => x.id === ic.item.id);
  const it = i < 0 ? undefined : ic.order[i + (m[1] === 'prev' ? -1 : 1)];
  return { it, key: m[2]! };
}
/** a bound text: its words, or its rich text (a 'rich' field) */
export function boundText(ic: ItemCtx, ref: string): { text: string; rich?: RichBlock[] } | null {
  const { it, key } = refOf(ic, ref);
  if (!it) return null;
  const f = fieldOf(ic.coll, key);
  if (!f) return key === 'slug' ? { text: it.slug } : null;
  const v = it.values[f.id];
  if (f.kind === 'rich') { const r = cleanRich(v); return r ? { text: richText(r), rich: r } : { text: '' }; }
  return { text: valueText(f, v, ic.vc) };
}
export function boundSrc(ic: ItemCtx, ref: string): string | null {
  const { it, key } = refOf(ic, ref);
  if (!it) return null;
  const v = it.values[key];
  if (Array.isArray(v)) return typeof v[0] === 'string' ? v[0] : '';
  return typeof v === 'string' ? v : '';
}
/** a bound link: '@page' (the item's page), a link or a file field; null: no item (the one before / after) */
export function boundHref(ic: ItemCtx, ref: string): string | null {
  const { it, key } = refOf(ic, ref);
  if (!it) return null;
  if (key === '@page') return ic.url(it) ?? '';
  const v = it.values[key];
  return typeof v === 'string' ? v : '';
}
/** the fields a property may be bound to */
export function bindable(c: Collection | undefined, prop: 'text' | 'src' | 'href'): CmsField[] {
  if (!c) return [];
  const kinds: CmsFieldKind[] = prop === 'text' ? ['text', 'rich', 'number', 'date', 'bool', 'choice', 'link', 'ref', 'refs', 'color'] : prop === 'src' ? ['image', 'gallery'] : ['link', 'file'];
  return c.fields.filter((f) => kinds.includes(f.kind));
}

/** The collection a node may be bound to: the list whose card holds it, else its « Page de collection » (or her
 *  product page: « Produits »). `page`: the item of a page (it also has the items before and after it). */
export function bindContext(doc: SiteDoc, nodeId: string, pageId: string, data: StoreData | null): { coll: Collection; page: boolean } | undefined {
  const path = pathTo(doc, nodeId);
  for (let i = path.length - 2; i >= 0; i--) {
    const l = doc.nodes[path[i]!];
    if (!l?.cmsList) continue;
    // only inside its card (not its empty state nor its « Voir plus »)
    if (doc.nodes[path[i + 1]!]?.cmsRole !== 'item') return undefined;
    const c = collectionOf(doc, l.cmsList.coll, data);
    return c ? { coll: c, page: false } : undefined;
  }
  const pg = pageOf(doc, pageId);
  if (pg.kind === 'cms') { const c = collectionOf(doc, pg.coll, data); return c ? { coll: c, page: true } : undefined; }
  if (pg.kind === 'product') { const c = collectionOf(doc, BUILTIN.produits, data); return c ? { coll: c, page: true } : undefined; }
  return undefined;
}

/* ------------------------------------------------------------------ writing (her collections; never a built-in one) */
const withCms = (doc: SiteDoc, cms: Collection[]): SiteDoc => { const d: SiteDoc = { ...doc, cms }; if (!cms.length) delete d.cms; return d; };
function edit(doc: SiteDoc, id: string, fn: (c: Collection) => Collection): SiteDoc {
  if (isBuiltin(id) || !doc.cms?.some((c) => c.id === id)) return doc;
  return withCms(doc, doc.cms.map((c) => (c.id === id ? fn(c) : c)));
}
const ids = (doc: SiteDoc): Record<string, unknown> => Object.fromEntries([...Object.keys(doc.nodes), ...(doc.cms ?? []).flatMap((c) => [c.id, ...c.items.map((i) => i.id)])].map((k) => [k, 1]));
function freeSlug(taken: string[], wanted: string): string {
  const base = slugify(wanted) || 'element';
  if (!taken.includes(base)) return base;
  for (let i = 2; ; i++) if (!taken.includes(`${base}-${i}`)) return `${base}-${i}`;
}
export const itemSlug = (c: Collection, wanted: string, itemId?: string): string => freeSlug(c.items.filter((i) => i.id !== itemId).map((i) => i.slug), wanted);

/** « Nouvelle collection »: a title field, and a few to start with (she can change them) */
export function addCollection(doc: SiteDoc, name = 'Articles'): { doc: SiteDoc; id: string } {
  if ((doc.cms?.length ?? 0) >= MAX_COLLECTIONS) return { doc, id: '' };
  const id = newId(ids(doc));
  const n = name.trim().slice(0, 60) || 'Collection';
  const c: Collection = {
    id, name: n, slug: freeSlug((doc.cms ?? []).map((x) => x.slug), n),
    fields: [{ id: 'title', name: 'Titre', kind: 'text' }, { id: 'image', name: 'Image', kind: 'image' }, { id: 'resume', name: 'Résumé', kind: 'text' }, { id: 'contenu', name: 'Contenu', kind: 'rich' }],
    items: [],
  };
  return { doc: withCms(doc, [...(doc.cms ?? []), c]), id };
}
export function updateCollection(doc: SiteDoc, id: string, patch: { name?: string; slug?: string }): SiteDoc {
  const others = (doc.cms ?? []).filter((x) => x.id !== id).map((x) => x.slug);
  return edit(doc, id, (c) => ({
    ...c, ...(patch.name !== undefined && patch.name.trim() ? { name: patch.name.trim().slice(0, 60) } : {}),
    // an address made from its name follows a new name
    ...(patch.name !== undefined && patch.slug === undefined && slugify(patch.name) && (c.slug === slugify(c.name) || c.slug.startsWith(`${slugify(c.name)}-`)) ? { slug: freeSlug(others, patch.name) } : {}),
    ...(patch.slug !== undefined && slugify(patch.slug) ? { slug: freeSlug((doc.cms ?? []).filter((x) => x.id !== id).map((x) => x.slug), patch.slug) } : {}),
  }));
}
/** a collection goes, with its « Page de collection » (its lists stay, empty, until she binds them elsewhere) */
export function removeCollection(doc: SiteDoc, id: string): SiteDoc {
  if (isBuiltin(id) || !doc.cms?.some((c) => c.id === id)) return doc;
  let d = withCms(doc, doc.cms.filter((c) => c.id !== id).map((c) => ({ ...c, fields: c.fields.map((f) => (f.ref === id ? { ...f, ref: undefined } : f)) })));
  for (const p of d.pages.filter((x) => x.kind === 'cms' && x.coll === id)) {
    const nodes = { ...d.nodes };
    const drop = (nid: string) => { const n = nodes[nid]; if (!n) return; (n.children ?? []).forEach((c) => { if (!(d.shared?.top.includes(c) || d.shared?.bottom.includes(c))) drop(c); }); delete nodes[nid]; };
    drop(p.root);
    d = { ...d, nodes, pages: d.pages.filter((x) => x.id !== p.id) };
  }
  return d;
}

/* fields */
const FIELD_NAME: Partial<Record<CmsFieldKind, string>> = { rich: 'Contenu', gallery: 'Galerie', ref: 'Référence', refs: 'Références', bool: 'Oui / non' };
export function addField(doc: SiteDoc, cid: string, kind: CmsFieldKind, name?: string, ref?: string): { doc: SiteDoc; id: string } {
  const c = doc.cms?.find((x) => x.id === cid);
  if (!c || c.fields.length >= MAX_FIELDS) return { doc, id: '' };
  const label = (name ?? FIELD_NAME[kind] ?? FIELD_LABEL[kind]).trim().slice(0, 40) || FIELD_LABEL[kind];
  let fid = (slugify(label).replace(/-/g, '').slice(0, 10) || 'champ');
  if (c.fields.some((f) => f.id === fid)) { let i = 2; while (c.fields.some((f) => f.id === `${fid.slice(0, 9)}${i}`)) i++; fid = `${fid.slice(0, 9)}${i}`; }
  const names = c.fields.map((f) => f.name);
  let nm = label; for (let i = 2; names.includes(nm); i++) nm = `${label} ${i}`;
  const f: CmsField = { id: fid, name: nm, kind };
  if (kind === 'choice') f.options = ['Option 1', 'Option 2'];
  if (kind === 'ref' || kind === 'refs') f.ref = ref ?? (doc.cms ?? []).find((x) => x.id !== cid)?.id ?? cid;
  return { doc: edit(doc, cid, (x) => ({ ...x, fields: [...x.fields, f] })), id: fid };
}
export function updateField(doc: SiteDoc, cid: string, fid: string, patch: Partial<Omit<CmsField, 'id'>>): SiteDoc {
  return edit(doc, cid, (c) => ({ ...c, fields: c.fields.map((f) => {
    if (f.id !== fid) return f;
    const next: CmsField = { ...f, ...patch };
    if (fid === 'title') next.kind = 'text';      // the title stays a text
    if (patch.name !== undefined) next.name = patch.name.trim().slice(0, 40) || f.name;
    if (next.kind !== 'choice') delete next.options; else next.options = (next.options ?? []).map((o) => o.trim().slice(0, 60)).filter(Boolean).slice(0, 50);
    if (next.kind !== 'ref' && next.kind !== 'refs') delete next.ref;
    if (next.kind !== 'number') delete next.money;
    Object.keys(next).forEach((k) => { if ((next as unknown as Record<string, unknown>)[k] === undefined) delete (next as unknown as Record<string, unknown>)[k]; });
    return next;
  }) }));
}
/** a field goes (never the title), and its values with it */
export function removeField(doc: SiteDoc, cid: string, fid: string): SiteDoc {
  if (fid === 'title') return doc;
  return edit(doc, cid, (c) => ({ ...c, fields: c.fields.filter((f) => f.id !== fid), items: c.items.map((it) => { const values = { ...it.values }; delete values[fid]; return { ...it, values }; }) }));
}
export function moveField(doc: SiteDoc, cid: string, fid: string, by: number): SiteDoc {
  if (fid === 'title') return doc;
  return edit(doc, cid, (c) => {
    const i = c.fields.findIndex((f) => f.id === fid), j = Math.max(1, Math.min(c.fields.length - 1, i + by));
    if (i < 1 || i === j) return c;      // the title stays first
    const fields = [...c.fields]; const [f] = fields.splice(i, 1); fields.splice(j, 0, f!);
    return { ...c, fields };
  });
}

/* items */
export function addItem(doc: SiteDoc, cid: string, values: Record<string, CmsValue> = {}, at?: number): { doc: SiteDoc; id: string } {
  const c = doc.cms?.find((x) => x.id === cid);
  if (!c || c.items.length >= MAX_ITEMS) return { doc, id: '' };
  const id = newId(ids(doc));
  const title = typeof values.title === 'string' && values.title.trim() ? values.title : `Nouvel élément ${c.items.length + 1}`;
  const it: CmsItem = { id, slug: itemSlug(c, title), draft: true, values: { ...values, title } };
  return { doc: edit(doc, cid, (x) => { const items = [...x.items]; items.splice(at === undefined ? items.length : at, 0, it); return { ...x, items }; }), id };
}
/** an item's values, its address, its state. A value set to undefined or '' goes. */
export function updateItem(doc: SiteDoc, cid: string, iid: string, patch: { slug?: string; draft?: boolean; values?: Record<string, CmsValue | undefined> }): SiteDoc {
  return edit(doc, cid, (c) => ({ ...c, items: c.items.map((it) => {
    if (it.id !== iid) return it;
    const next: CmsItem = { ...it, values: { ...it.values } };
    for (const [k, v] of Object.entries(patch.values ?? {})) { if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete next.values[k]; else next.values[k] = v; }
    if (patch.slug !== undefined) { const s = slugify(patch.slug); if (s) next.slug = itemSlug(c, s, iid); }
    // a draft's address made from its title follows a new title (a published one keeps its address: links to it)
    else if (it.draft && typeof patch.values?.title === 'string' && patch.values.title.trim() && slugify(itemTitle(it)) && (it.slug === slugify(itemTitle(it)) || it.slug.startsWith(`${slugify(itemTitle(it))}-`))) next.slug = itemSlug(c, patch.values.title, iid);
    if (patch.draft !== undefined) { if (patch.draft) next.draft = true; else delete next.draft; }
    return next;
  }) }));
}
export function removeItems(doc: SiteDoc, cid: string, list: string[]): SiteDoc {
  return edit(doc, cid, (c) => ({ ...c, items: c.items.filter((it) => !list.includes(it.id)) }));
}
/** « Dupliquer »: a copy just after it, as a draft, with a free address */
export function duplicateItem(doc: SiteDoc, cid: string, iid: string): { doc: SiteDoc; id: string } {
  const c = doc.cms?.find((x) => x.id === cid); const it = c?.items.find((x) => x.id === iid);
  if (!c || !it || c.items.length >= MAX_ITEMS) return { doc, id: '' };
  const id = newId(ids(doc));
  const copy: CmsItem = { id, slug: itemSlug(c, `${it.slug}-copie`), draft: true, values: JSON.parse(JSON.stringify({ ...it.values, title: `${itemTitle(it)} (copie)` })) };
  return { doc: edit(doc, cid, (x) => { const items = [...x.items]; items.splice(items.findIndex((y) => y.id === iid) + 1, 0, copy); return { ...x, items }; }), id };
}
/** « Glisser-déposer » in the table: an item to a place (its index once it left its own) */
export function moveItemTo(doc: SiteDoc, cid: string, iid: string, to: number): SiteDoc {
  return edit(doc, cid, (c) => {
    const i = c.items.findIndex((x) => x.id === iid);
    if (i < 0) return c;
    const items = [...c.items]; const [it] = items.splice(i, 1);
    const j = Math.max(0, Math.min(items.length, Math.round(to)));
    if (j === i) return c;
    items.splice(j, 0, it!);
    return { ...c, items };
  });
}
export function moveItem(doc: SiteDoc, cid: string, iid: string, by: number): SiteDoc {
  return edit(doc, cid, (c) => {
    const i = c.items.findIndex((x) => x.id === iid), j = Math.max(0, Math.min(c.items.length - 1, i + by));
    if (i < 0 || i === j) return c;
    const items = [...c.items]; const [it] = items.splice(i, 1); items.splice(j, 0, it!);
    return { ...c, items };
  });
}

/* ------------------------------------------------------------------ CSV (« Importer », « Exporter ») */
const STATUS = 'Statut', SLUG = 'Adresse';
const cell = (v: string): string => { const s = v.replace(/\r/g, ''); return /[";\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; };
/** a value in a cell: what can be read back (a gallery, references: several separated by « | ») */
function cellOf(f: CmsField, v: CmsValue | undefined, colls: Collection[]): string {
  if (v === undefined) return '';
  if (f.kind === 'rich') return Array.isArray(v) ? richText(v as RichBlock[]) : '';
  if (f.kind === 'bool') return v === true ? 'oui' : 'non';
  if (f.kind === 'number') return typeof v === 'number' ? String(v).replace('.', ',') : '';
  if (f.kind === 'gallery') return Array.isArray(v) ? (v as string[]).join(' | ') : '';
  if (f.kind === 'ref' || f.kind === 'refs') {
    const target = colls.find((c) => c.id === f.ref);
    const list = Array.isArray(v) ? (v as string[]) : typeof v === 'string' ? [v] : [];
    return list.map((id) => target?.items.find((x) => x.id === id)?.slug).filter(Boolean).join(' | ');
  }
  return String(v);
}
/** « Exporter »: every item (her order), its address and state, then a column per field; « ; » (her spreadsheet) */
export function toCsv(c: Collection, colls: Collection[]): string {
  const rows = [[SLUG, STATUS, ...c.fields.map((f) => f.name)], ...c.items.map((it) => [it.slug, it.draft ? 'brouillon' : 'publié', ...c.fields.map((f) => cellOf(f, it.values[f.id], colls))])];
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
/** a CSV file → its rows (quotes, « ; » or « , » or a tab, line breaks inside quotes) */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const first = t.split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => first.split(ch).length;
  const sep = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"' && cur === '') { q = true; continue; }
    if (ch === sep) { row.push(cur); cur = ''; continue; }
    if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== '')).map((r) => r.map((x) => x.replace(/^'(?=[=+\-@])/, '')));
}
/** the target of each column: a field id, 'slug', 'status', or '' (left out); found by its name */
export function autoMapping(c: Collection, headers: string[]): string[] {
  const norm = (s: string) => slugify(s).replace(/-/g, '');
  const used = new Set<string>();
  return headers.map((h) => {
    const n = norm(h);
    let t = n === norm(SLUG) || n === 'slug' ? 'slug' : n === norm(STATUS) || n === 'status' ? 'status' : c.fields.find((f) => norm(f.name) === n || f.id === n)?.id ?? '';
    if (t && used.has(t)) t = '';
    if (t) used.add(t);
    return t;
  });
}
function parseValue(f: CmsField, raw: string, colls: Collection[]): CmsValue | undefined {
  const s = raw.trim(); if (!s) return undefined;
  switch (f.kind) {
    case 'number': { const n = Number(s.replace(/[\s  ]/g, '').replace(/[^\d,.-]/g, '').replace(',', '.')); return isFinite(n) ? n : undefined; }
    case 'bool': return /^(oui|yes|vrai|true|1|x)$/i.test(s);
    case 'date': { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? null; if (m) return `${m[1]}-${m[2]}-${m[3]}`; const f2 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return f2 ? `${f2[3]}-${f2[2]!.padStart(2, '0')}-${f2[1]!.padStart(2, '0')}` : undefined; }
    case 'rich': return plainRich(raw.replace(/\r/g, ''));
    case 'gallery': return s.split('|').map((x) => x.trim()).filter((x) => /^https:\/\//.test(x)).slice(0, 30);
    case 'color': return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s.toUpperCase() : undefined;
    case 'image': case 'file': return /^https:\/\//.test(s) ? s : undefined;
    case 'ref': case 'refs': {
      const target = colls.find((c) => c.id === f.ref);
      const list = s.split('|').map((x) => x.trim()).map((x) => target?.items.find((it) => it.slug === slugify(x) || itemTitle(it).toLowerCase() === x.toLowerCase())?.id).filter((x): x is string => !!x);
      return f.kind === 'ref' ? list[0] : list;
    }
    default: return s.slice(0, 5000);
  }
}
/** « Importer »: each row (after the header) becomes an item, or changes the item of the same address. A new
 *  choice is added to its field's options. */
export function importRows(doc: SiteDoc, cid: string, rows: string[][], mapping: string[]): { doc: SiteDoc; added: number; updated: number } {
  let d = doc, added = 0, updated = 0;
  const c0 = d.cms?.find((x) => x.id === cid); if (!c0) return { doc, added, updated };
  for (const r of rows) {
    const c = d.cms!.find((x) => x.id === cid)!;
    const colls = d.cms ?? [];
    const values: Record<string, CmsValue | undefined> = {};
    let slug = '', status = '';
    mapping.forEach((t, i) => {
      const raw = r[i] ?? '';
      if (!t) return;
      if (t === 'slug') { slug = raw; return; }
      if (t === 'status') { status = raw; return; }
      const f = fieldOf(c, t); if (!f) return;
      const v = parseValue(f, raw, colls);
      if (f.kind === 'choice' && typeof v === 'string' && !(f.options ?? []).includes(v)) d = updateField(d, cid, f.id, { options: [...(f.options ?? []), v] });
      values[f.id] = v;
    });
    const draft = status ? !/^(publi|published|oui|en ligne)/i.test(status.trim()) : undefined;
    const existing = slug ? c.items.find((it) => it.slug === slugify(slug)) : undefined;
    if (existing) { d = updateItem(d, cid, existing.id, { values, ...(draft !== undefined ? { draft } : {}) }); updated++; continue; }
    if (c.items.length >= MAX_ITEMS) break;
    const made = addItem(d, cid, Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Record<string, CmsValue>);
    if (!made.id) break;
    d = updateItem(made.doc, cid, made.id, { ...(slug ? { slug } : {}), draft: draft ?? false });
    added++;
  }
  return { doc: d, added, updated };
}

/* ------------------------------------------------------------------ publishing: one page per published item */
/** the items that get their own page, per « Page de collection », in her order */
export function itemPages(doc: SiteDoc): { page: string; coll: Collection; item: CmsItem; path: string }[] {
  const out: { page: string; coll: Collection; item: CmsItem; path: string }[] = [];
  for (const p of cmsTemplates(doc)) {
    const c = userCollections(doc).find((x) => x.id === p.coll); if (!c) continue;
    for (const it of publishedItems(c)) out.push({ page: p.id, coll: c, item: it, path: `${p.path}${it.slug}/` });
  }
  return out;
}
/** her value as plain text, to search the table */
export const itemWords = (c: Collection, it: CmsItem, vc: ValueCtx): string => [it.slug, ...c.fields.map((f) => valueText(f, it.values[f.id], vc))].join(' ').toLowerCase();
export { cleanRich };
