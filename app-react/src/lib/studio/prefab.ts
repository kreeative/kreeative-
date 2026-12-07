/* Jehre Studio — « Pages toutes faites » (Insérer): pages already filled (the old « Départ », « Services » and
   « Exemple de site » starts), added to the site being edited instead of being chosen when a site is made. Each one is
   built as its own little document, then its pages are copied into hers with new ids; its links between its own
   pages are pointed at the copies. */

import { addPage, cloneTree, isShared, makeNode, MAX_PAGES, startDoc, type SiteDoc, type StudioNode } from './doc';
import { type StoreData } from './jehre';
import { sampleDoc, servicesDoc } from './sections';

export type PrefabId = 'simple' | 'services' | 'boutique';
export const PREFABS: { id: PrefabId; label: string; pages: number }[] = [
  { id: 'simple', label: 'Page simple', pages: 1 },
  { id: 'services', label: 'Services', pages: 1 },
  { id: 'boutique', label: 'Boutique · 3 pages', pages: 3 },
];

/** the store's name, as her fiche has it (else a neutral one she replaces) */
export function prefabName(data: StoreData | null): string {
  const st = data?.fiche?.store as Record<string, unknown> | undefined;
  return (typeof st?.name === 'string' && st.name.trim()) || 'Votre boutique';
}

/** the ready-made pages, as their own document (what the thumbnails draw, and what is copied) */
export function prefabDoc(id: PrefabId, data: StoreData | null): SiteDoc {
  const name = prefabName(data);
  return id === 'simple' ? startDoc(name) : id === 'services' ? servicesDoc(name, data) : sampleDoc(name, data);
}

/** her site with the ready-made pages added after her own (a header and a footer « Sur toutes les pages » of hers stay:
 *  the ready-made ones are then left out; an empty page of hers is filled with the first one); the first page's id,
 *  null when the site has no room left */
export function insertPrefab(doc: SiteDoc, tpl: SiteDoc): { doc: SiteDoc; id: string } | null {
  const own = doc.pages.filter((p) => !p.kind).length;
  const pages = tpl.pages.filter((p) => !p.kind);
  if (own + pages.length - 1 >= MAX_PAGES) return null;
  const hersTop = !!doc.shared?.top.length, hersBottom = !!doc.shared?.bottom.length;
  let d = doc;
  const made: { from: string; to: string }[] = [];
  for (const pg of pages) {
    const root = tpl.nodes[pg.root]!;
    const kids = (root.children ?? []).filter((c) => {
      const n = tpl.nodes[c];
      if (!n) return false;
      // her own header / footer on every page: the ready-made one would be a second one
      if (hersTop && (tpl.shared?.top.includes(c) || (n.tag === 'header' && isShared(tpl, c)))) return false;
      if (hersBottom && (tpl.shared?.bottom.includes(c) || (n.tag === 'footer' && isShared(tpl, c)))) return false;
      return true;
    });
    const nodes = { ...d.nodes };
    const copied: StudioNode[] = [];
    const ids = kids.map((c) => {
      const copy = cloneTree(tpl, c, nodes);
      copy.forEach((x) => { nodes[x.id] = x; copied.push(x); });
      return copy[0]!.id;
    });
    // her site's empty page (a new site): filled, rather than left empty beside a new one
    const empty = d.pages.find((p) => !p.kind && !(d.nodes[p.root]?.children ?? []).some((c) => !isShared(d, c)));
    if (empty && !made.length) {
      const r0 = nodes[empty.root]!;
      const top = d.shared?.top ?? [], bottom = d.shared?.bottom ?? [];
      nodes[r0.id] = { ...r0, children: [...top, ...ids, ...bottom] };
      d = { ...d, nodes };
      made.push({ from: pg.id, to: empty.id });
      continue;
    }
    const page = makeNode('page', nodes);
    page.children = ids;
    const r = addPage(d, { title: pg.title, root: [page, ...copied] });
    d = r.doc;
    made.push({ from: pg.id, to: r.id });
  }
  // its links to its own pages lead to the copies (« page:boutique#produits » → « page:<copy>#produits »)
  const map = new Map(made.map((m) => [m.from, m.to]));
  const relink = (href: string | undefined): string | undefined => {
    if (!href?.startsWith('page:')) return href;
    const [pid, hash] = href.slice(5).split('#') as [string, string | undefined];
    const to = map.get(pid);
    return to ? `page:${to}${hash ? `#${hash}` : ''}` : href;
  };
  const fresh = new Set<string>();
  for (const m of made) {
    const pg = d.pages.find((p) => p.id === m.to)!;
    const walk = (id: string) => { if (fresh.has(id)) return; fresh.add(id); d.nodes[id]?.children?.forEach(walk); };
    (d.nodes[pg.root]?.children ?? []).filter((c) => !isShared(d, c)).forEach(walk);
  }
  const nodes = { ...d.nodes };
  for (const id of fresh) {
    const n = nodes[id]!;
    const href = relink(n.href);
    if (href !== n.href) nodes[id] = { ...n, href };
  }
  return { doc: { ...d, nodes }, id: made[0]!.to };
}
