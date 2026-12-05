/* Jehre Studio — the languages of a site (version 8, doc.ts › locales, tr). Pure.

   The default language is site.lang ('fr' when none): her texts as she writes them. Every other language
   (`locales`) keeps only what she translated (`tr[code]`): a text node's words (or its rich text), a CMS item's text
   fields, a page's title and description. localize(doc, code) gives the document as that language shows it: what is
   not translated shows the default words (never an empty place). Published, each language's pages live under
   /<code>/… (render.ts › renderSite), with hreflang between them. */

import { isPlain, type Collection, type LocaleTr, type RichBlock, type SiteDoc, type StudioNode } from './doc';

/** a short list to pick from (any code may be typed too); the west African languages first */
export const KNOWN_LANGS: { code: string; name: string }[] = [
  { code: 'fr', name: 'Français' }, { code: 'en', name: 'English' }, { code: 'wo', name: 'Wolof' }, { code: 'bm', name: 'Bambara' },
  { code: 'ff', name: 'Peul' }, { code: 'dyu', name: 'Dioula' }, { code: 'ha', name: 'Haoussa' }, { code: 'yo', name: 'Yoruba' },
  { code: 'tw', name: 'Twi' }, { code: 'ee', name: 'Éwé' }, { code: 'mos', name: 'Mooré' }, { code: 'ln', name: 'Lingala' },
  { code: 'pt', name: 'Português' }, { code: 'es', name: 'Español' }, { code: 'ar', name: 'العربية' }, { code: 'de', name: 'Deutsch' },
];
export const langName = (code: string): string => KNOWN_LANGS.find((l) => l.code === code)?.name ?? code.toUpperCase();
export const defaultLang = (doc: SiteDoc): string => doc.site?.lang || 'fr';
/** every language of the site, the default one first */
export function siteLangs(doc: SiteDoc): { code: string; name: string; isDefault: boolean }[] {
  const d = defaultLang(doc);
  return [{ code: d, name: langName(d), isDefault: true }, ...(doc.locales ?? []).filter((l) => l.code !== d).map((l) => ({ ...l, isDefault: false }))];
}
/** the path of a page in a language: /a-propos/ → /en/a-propos/ (the default language: unchanged) */
export const localePath = (doc: SiteDoc, code: string, path: string): string => (code === defaultLang(doc) ? path : `/${code}${path}`);

/* ------------------------------------------------------------------ what is translated */
/** a text node her visitors read (not her store's live words, not a counter): what can be translated */
export function translatable(n: StudioNode | undefined): boolean {
  return !!n && n.type === 'text' && !n.hidden && !['name', 'price', 'desc', 'count'].includes(n.role ?? '') && n.widget?.kind !== 'counter' && !n.bind?.text && !!(n.text ?? '').trim();
}
/** the text nodes of a page (and of what is on every page), in the page's order */
export function pageTexts(doc: SiteDoc, pageId: string): StudioNode[] {
  const pg = doc.pages.find((p) => p.id === pageId); if (!pg) return [];
  const out: StudioNode[] = [];
  const walk = (id: string) => { const n = doc.nodes[id]; if (!n || n.hidden) return; if (translatable(n)) out.push(n); (n.children ?? []).forEach(walk); };
  walk(pg.root);
  return out;
}
export const cmsKey = (coll: string, item: string, field: string): string => `${coll}/${item}/${field}`;
/** the text fields of her collections' items (title, text, rich text as words) */
export function cmsTexts(doc: SiteDoc): { key: string; coll: Collection; item: string; field: string; label: string; text: string }[] {
  const out: { key: string; coll: Collection; item: string; field: string; label: string; text: string }[] = [];
  for (const c of doc.cms ?? []) for (const it of c.items) for (const f of c.fields) {
    if (f.kind !== 'text') continue;
    const v = it.values[f.id];
    if (typeof v === 'string' && v.trim()) out.push({ key: cmsKey(c.id, it.id, f.id), coll: c, item: it.id, field: f.id, label: f.name, text: v });
  }
  return out;
}
/** how much of a language is translated: { done, total }, and the ids / keys missing */
export function coverage(doc: SiteDoc, code: string): { done: number; total: number; missingNodes: string[]; missingCms: string[] } {
  const t = doc.tr?.[code] ?? {};
  const nodes = new Set<string>();
  for (const p of doc.pages) if (isPlain(p) || p.kind === 'cms') pageTexts(doc, p.id).forEach((n) => nodes.add(n.id));
  const missingNodes = [...nodes].filter((id) => !t.nodes?.[id] && !t.rich?.[id]);
  const cms = cmsTexts(doc);
  const missingCms = cms.filter((x) => !t.cms?.[x.key]).map((x) => x.key);
  return { done: nodes.size - missingNodes.length + cms.length - missingCms.length, total: nodes.size + cms.length, missingNodes, missingCms };
}
export const isMissing = (doc: SiteDoc, code: string, id: string): boolean => code !== defaultLang(doc) && translatable(doc.nodes[id]) && !doc.tr?.[code]?.nodes?.[id] && !doc.tr?.[code]?.rich?.[id];

/* ------------------------------------------------------------------ writing */
const withTr = (doc: SiteDoc, code: string, fn: (t: LocaleTr) => LocaleTr): SiteDoc => {
  const next = fn({ ...(doc.tr?.[code] ?? {}) });
  (Object.keys(next) as (keyof LocaleTr)[]).forEach((k) => { const v = next[k]; if (!v || !Object.keys(v).length) delete next[k]; });
  const tr = { ...doc.tr, [code]: next };
  if (!Object.keys(next).length) delete tr[code];
  const out: SiteDoc = { ...doc, tr };
  if (!Object.keys(tr).length) delete out.tr;
  return out;
};
/** a text node's words in a language ('' removes the translation: the default words come back) */
export function setNodeText(doc: SiteDoc, code: string, id: string, text: string, rich?: RichBlock[]): SiteDoc {
  return withTr(doc, code, (t) => {
    const nodes = { ...t.nodes }, r = { ...t.rich };
    if (text.trim()) nodes[id] = text.slice(0, 5000); else delete nodes[id];
    if (rich && text.trim()) r[id] = rich; else delete r[id];
    return { ...t, nodes, rich: r };
  });
}
export function setCmsText(doc: SiteDoc, code: string, key: string, text: string): SiteDoc {
  return withTr(doc, code, (t) => { const cms = { ...t.cms }; if (text.trim()) cms[key] = text.slice(0, 5000); else delete cms[key]; return { ...t, cms }; });
}
export function setPageTr(doc: SiteDoc, code: string, pageId: string, patch: { title?: string; description?: string }): SiteDoc {
  return withTr(doc, code, (t) => {
    const pages = { ...t.pages };
    const p = { ...pages[pageId], ...patch };
    (Object.keys(p) as (keyof typeof p)[]).forEach((k) => { if (!p[k]?.trim()) delete p[k]; });
    if (Object.keys(p).length) pages[pageId] = p; else delete pages[pageId];
    return { ...t, pages };
  });
}
/** « Ajouter une langue »: its code and name (a code already there, or the default one, changes nothing) */
export function addLocale(doc: SiteDoc, code: string, name?: string): SiteDoc {
  if (code === defaultLang(doc) || doc.locales?.some((l) => l.code === code)) return doc;
  return { ...doc, locales: [...(doc.locales ?? []), { code, name: (name ?? langName(code)).slice(0, 40) }] };
}
/** a language removed, its translations with it */
export function removeLocale(doc: SiteDoc, code: string): SiteDoc {
  const out: SiteDoc = { ...doc, locales: (doc.locales ?? []).filter((l) => l.code !== code) };
  if (out.tr) { const tr = { ...out.tr }; delete tr[code]; out.tr = tr; if (!Object.keys(tr).length) delete out.tr; }
  if (!out.locales!.length) delete out.locales;
  return out;
}

/* ------------------------------------------------------------------ the document in a language */
/** The document as a language shows it: its translated words (else the default ones), its page titles and
 *  descriptions, its items' text fields. The default language: the document itself. */
export function localize(doc: SiteDoc, code: string | undefined): SiteDoc {
  if (!code || code === defaultLang(doc) || !doc.locales?.some((l) => l.code === code)) return doc;
  const t = doc.tr?.[code] ?? {};
  const nodes = { ...doc.nodes };
  for (const [id, text] of Object.entries(t.nodes ?? {})) {
    const n = nodes[id]; if (!n || n.type !== 'text') continue;
    const rich = t.rich?.[id];
    const x: StudioNode = { ...n, text };
    if (rich) x.rich = rich; else delete x.rich;
    // an instance's words come from its overrides
    if (n.master && n.over && 'text' in n.over) x.over = { ...n.over, text, ...(rich ? { rich } : {}) };
    nodes[id] = x;
  }
  const pages = doc.pages.map((p) => {
    const pt = t.pages?.[p.id]; if (!pt) return p;
    // its name (its title is « name · site »), its description; an own title of the default language is not kept
    const meta = { ...p.meta, ...(pt.description ? { description: pt.description } : {}) };
    if (pt.title) delete meta.title;
    return { ...p, title: pt.title || p.title, meta };
  }).map((p) => ({ ...p, meta: { ...p.meta, lang: code } }));
  const cms = doc.cms?.map((c) => ({
    ...c,
    items: c.items.map((it) => {
      let values = it.values;
      for (const f of c.fields) { const v = t.cms?.[cmsKey(c.id, it.id, f.id)]; if (v) values = { ...values, [f.id]: v }; }
      return values === it.values ? it : { ...it, values };
    }),
  }));
  return { ...doc, nodes, pages, ...(cms ? { cms } : {}) };
}
