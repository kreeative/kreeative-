/* Jehre Studio — « Publier › Avant de publier »: what is worth a look before the site goes online. Pure. Each warning
   says where it is (a node: « Voir » selects it on its page; a page: « Voir » opens its settings; the redirections:
   « Voir » opens « Réglages du site › Redirections »). Nothing here stops a publication: only a home page over 2 Mo. */

import { anchorsOf, cmsTemplates, isPlain, pageLink, pathTo, type SiteDoc, type StudioNode } from './doc';
import { collectionOf, publishedItems } from './cms';
import { checkRedirects } from './redirects';
import type { StoreData } from './jehre';
import type { SiteBuild } from './render';

export type WarnKind = 'link' | 'anchor' | 'alt' | 'title' | 'desc' | 'cms' | 'limit' | 'size' | 'form' | 'redirect';
export interface Warning { key: string; kind: WarnKind; text: string; node?: string; page?: string; where?: 'redirects' }

/** the page a node is on (its page's id; a node on every page: the home page's), or undefined (a component) */
export function pageOfNode(doc: SiteDoc, id: string): string | undefined {
  const root = pathTo(doc, id)[0];
  return doc.pages.find((p) => p.root === root)?.id;
}
const label = (n: StudioNode) => (n.text?.trim() ? `« ${n.text.trim().slice(0, 28)}${n.text.trim().length > 28 ? '…' : ''} »` : `« ${n.name} »`);

export function publishWarnings(doc: SiteDoc, site: SiteBuild, data: StoreData | null): Warning[] {
  const out: Warning[] = [];
  const seen = new Set<string>();
  const add = (w: Warning) => { if (!seen.has(w.key)) { seen.add(w.key); out.push(w); } };
  const onPage = new Map<string, string>();
  for (const p of doc.pages) { const walk = (id: string) => { const n = doc.nodes[id]; if (!n || onPage.has(id)) return; onPage.set(id, p.id); (n.children ?? []).forEach(walk); }; walk(p.root); }

  for (const [id, pg] of onPage) {
    const n = doc.nodes[id]!;
    if (n.hidden) continue;
    // links to a page or a section that is gone (the node's own link, and the links in its rich text)
    const hrefs = [n.href, ...(n.rich ?? []).flatMap((b) => b.s.map((s) => s.href))].filter((h): h is string => !!h);
    for (const h of hrefs) {
      const pl = pageLink(h);
      if (!pl) continue;
      const target = doc.pages.find((p) => p.id === pl.page && isPlain(p));
      if (!target) add({ key: `link-${id}`, kind: 'link', text: `Lien ${label(n)} vers une page supprimée.`, node: id, page: pg });
      else if (pl.anchor && !anchorsOf(doc, target.id).some((a) => a.anchor === pl.anchor)) add({ key: `anchor-${id}`, kind: 'anchor', text: `Lien ${label(n)} vers une section supprimée.`, node: id, page: pg });
    }
    // an image with no words for those who cannot see it (her product photos take the product's name)
    if (n.type === 'image' && n.src && !n.role && !n.bind?.src && !(n.alt ?? '').trim() && !n.aria?.trim()) add({ key: `alt-${id}`, kind: 'alt', text: `Image ${label(n)} sans texte alternatif.`, node: id, page: pg });
    // a form that only keeps its answers here
    if (n.widget?.kind === 'form' && !n.widget.mail && !n.widget.wa) add({ key: `form-${id}`, kind: 'form', text: `Formulaire « ${n.widget.name || n.name} » : réponses seulement dans Entrées.`, node: id, page: pg });
  }
  // her pages: a name, a description (her own, or the site's)
  for (const p of doc.pages.filter(isPlain)) {
    if (!p.title.trim() || /^nouvelle page( copie)?$/i.test(p.title.trim())) add({ key: `title-${p.id}`, kind: 'title', text: `Page ${p.path} : pas de titre.`, page: p.id });
    if (!p.meta?.description?.trim() && !doc.seo?.description?.trim()) add({ key: `desc-${p.id}`, kind: 'desc', text: `Page « ${p.title} » : pas de description.`, page: p.id });
  }
  // a « Page de collection » with nothing published: no page at all
  for (const t of cmsTemplates(doc)) {
    const c = collectionOf(doc, t.coll, data);
    if (!c || !publishedItems(c).length) add({ key: `cms-${t.id}`, kind: 'cms', text: `« ${t.title} » : aucun élément publié, aucune page.`, page: t.id });
  }
  // what does not fit
  for (const o of site.overflow) add({ key: `over-${o.coll}`, kind: 'limit', text: `« ${o.name} » : ${o.count} élément${o.count > 1 ? 's' : ''} sans page (40 pages au plus).` });
  for (const o of site.langOverflow) add({ key: `lang-${o.code}`, kind: 'limit', text: `${o.name} : ${o.count} page${o.count > 1 ? 's' : ''} non publiée${o.count > 1 ? 's' : ''} (40 pages au plus).` });
  for (const path of site.tooBig) add({ key: `big-${path}`, kind: 'size', text: `${path} : plus de 2 Mo.`, page: doc.pages.find((p) => p.path === path)?.id });
  for (const path of site.taken) add({ key: `taken-${path}`, kind: 'limit', text: `${path} : adresse déjà prise.` });
  // redirections that cannot work
  const bad = checkRedirects(doc.redirects);
  const loops = Object.values(bad).filter((x) => x === 'loop').length, others = Object.keys(bad).length - loops;
  if (loops) add({ key: 'redir-loop', kind: 'redirect', text: `${loops} redirection${loops > 1 ? 's' : ''} en boucle.`, where: 'redirects' });
  if (others) add({ key: 'redir-bad', kind: 'redirect', text: `${others} redirection${others > 1 ? 's' : ''} à corriger.`, where: 'redirects' });
  return out;
}
