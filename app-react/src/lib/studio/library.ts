/* Jehre Studio — « Ressources › Médias »: the images, videos and files of a site. Those sent from the Studio are kept
   in doc.media (their name and weight); any other picture the site uses (an address pasted, a product photo set by
   hand) shows too. Where each one is used, replace it everywhere, take it out of the site (its uses emptied: the
   panel warns first). The files themselves stay in her storage folder: a product may share them. */

import { BREAKPOINTS, newId, type MediaAsset, type NodeStyle, type SiteDoc, type Style, type StudioNode } from './doc';

export interface MediaItem { url: string; kind: MediaAsset['kind']; name: string; size?: number; id?: string; uses: number }

export const kindOf = (url: string): MediaAsset['kind'] => (/\.(mp4|webm)(\?|#|$)/i.test(url) ? 'video' : /\.pdf(\?|#|$)/i.test(url) ? 'file' : 'image');
export function nameOf(url: string): string {
  try { const p = new URL(url).pathname.split('/').pop() ?? ''; return decodeURIComponent(p) || 'Fichier'; } catch { return 'Fichier'; }
}
export function weight(bytes: number | undefined): string {
  if (!bytes) return '';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

/** every place a style holds a media address, rewritten by `fn` (undefined: the place is emptied) */
function mapStyle(s: Style, fn: (u: string) => string | undefined | false): Style | null {
  let changed = false;
  const next: Style = { ...s };
  if (s.bgImage) { const v = fn(s.bgImage); if (v !== false && v !== s.bgImage) { changed = true; if (v) next.bgImage = v; else delete next.bgImage; } }
  if (s.cursorImg) { const v = fn(s.cursorImg); if (v !== false && v !== s.cursorImg) { changed = true; if (v) next.cursorImg = v; else { delete next.cursorImg; if (next.cursor === 'custom') delete next.cursor; } } }
  if (Array.isArray(s.fills)) {
    const fills = s.fills.flatMap((f) => {
      if (!f?.src) return [f];
      const v = fn(f.src); if (v === false || v === f.src) return [f];
      changed = true;
      return v ? [{ ...f, src: v }] : [];
    });
    next.fills = fills;
  }
  return changed ? next : null;
}
/** walks every media address of the document; `fn` returns the new one, undefined to empty it, false to keep it */
export function mapMedia(doc: SiteDoc, fn: (u: string) => string | undefined | false): SiteDoc {
  const nodes: Record<string, StudioNode> = {};
  let touched = false;
  for (const n of Object.values(doc.nodes)) {
    let m: StudioNode = n;
    if ((n.type === 'image' || n.type === 'video') && n.src) { const v = fn(n.src); if (v !== false && v !== n.src) { m = { ...m, src: v ?? '' }; touched = true; } }
    if (n.over?.src) { const v = fn(n.over.src); if (v !== false && v !== n.over.src) { m = { ...m, over: { ...n.over, src: v ?? '' } }; touched = true; } }
    if (n.href && /^https:\/\//.test(n.href)) { const v = fn(n.href); if (v !== false && v !== n.href) { m = { ...m }; if (v) m.href = v; else delete m.href; touched = true; } }
    let style: NodeStyle = m.style;
    for (const b of BREAKPOINTS) { const s = style[b.id]; if (!s) continue; const x = mapStyle(s, fn); if (x) { style = { ...style, [b.id]: x }; touched = true; } }
    if (style !== m.style) m = { ...m, style };
    nodes[n.id] = m;
  }
  const pages = doc.pages.map((p) => {
    if (!p.meta?.image) return p;
    const v = fn(p.meta.image); if (v === false || v === p.meta.image) return p;
    touched = true;
    const meta = { ...p.meta }; if (v) meta.image = v; else delete meta.image;
    const next = { ...p, meta };
    if (!Object.keys(meta).length) delete (next as { meta?: unknown }).meta;
    return next;
  });
  let site = doc.site;
  if (site?.favicon) { const v = fn(site.favicon); if (v !== false && v !== site.favicon) { touched = true; site = { ...site }; if (v) site.favicon = v; else delete site.favicon; } }
  return touched ? { ...doc, nodes, pages, ...(site ? { site } : {}) } : doc;
}

/** how many places use an address */
export function usesOf(doc: SiteDoc, url: string): number {
  let k = 0;
  mapMedia(doc, (u) => { if (u === url) k++; return false; });
  return k;
}
/** The site's media: what was sent (newest first), then what the site uses besides. */
export function mediaOf(doc: SiteDoc): MediaItem[] {
  const count = new Map<string, number>();
  mapMedia(doc, (u) => { if (/^https:\/\//.test(u) && !/^https:\/\/(www\.)?(youtube|vimeo)/.test(u)) count.set(u, (count.get(u) ?? 0) + 1); return false; });
  const out: MediaItem[] = (doc.media ?? []).map((m) => ({ url: m.url, kind: m.kind, name: m.name, size: m.size, id: m.id, uses: count.get(m.url) ?? 0 }));
  const known = new Set(out.map((m) => m.url));
  for (const [url, uses] of count) if (!known.has(url) && kindOf(url) !== 'file') out.push({ url, kind: kindOf(url), name: nameOf(url), uses });
  return out;
}
/** a file sent from the Studio joins the site's media (first; once) */
export function addMedia(doc: SiteDoc, a: Omit<MediaAsset, 'id'>): SiteDoc {
  const list = doc.media ?? [];
  if (list.some((m) => m.url === a.url)) return doc;
  const id = newId(Object.fromEntries(list.map((m) => [m.id, 1])));
  return { ...doc, media: [{ id, ...a, name: a.name.slice(0, 120) }, ...list].slice(0, 500) };
}
/** « Remplacer »: the new file everywhere the old one was (and in its place in the list) */
export function replaceMedia(doc: SiteDoc, from: string, to: Omit<MediaAsset, 'id'>): SiteDoc {
  const d = mapMedia(doc, (u) => (u === from ? to.url : false));
  const list = d.media ?? [];
  const i = list.findIndex((m) => m.url === from);
  if (i < 0) return addMedia(d, to);
  const media = [...list.filter((m, j) => j === i || m.url !== to.url)];
  const k = media.findIndex((m) => m.url === from);
  media[k] = { ...media[k]!, ...to, name: to.name.slice(0, 120) };
  return { ...d, media };
}
/** « Supprimer »: out of the site; where it was used, the place is emptied */
export function removeMedia(doc: SiteDoc, url: string): SiteDoc {
  const d = mapMedia(doc, (u) => (u === url ? undefined : false));
  const media = (d.media ?? []).filter((m) => m.url !== url);
  const out: SiteDoc = { ...d, media };
  if (!media.length) delete out.media;
  return out;
}
