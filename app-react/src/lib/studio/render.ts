/* Jehre Studio — the renderer: ONE pure function, document → clean semantic HTML + CSS.
   The canvas draws each size with it (with `editor: true`: every element carries data-sid="<id>"), and
   « Publier » builds the full page with it (renderPage: no editor attribute, no script).

   The CSS is desktop first: every element has its class `n<id>`, its desktop rules, then only what changes in
   @media (max-width: 1199px) (tablet) and @media (max-width: 809px) (phone). */

import { BREAKPOINTS, isContainer, resolveStyle, type Breakpoint, type SiteDoc, type Style, type StudioNode } from './doc';
import { fontById, fontsUrl, type SiteFont } from '../fonts';

/** The fonts offered in the Studio (all on Google Fonts): Poppins first, a short choice after. */
export const STUDIO_FONT_IDS = ['poppins', 'inter', 'dm-sans', 'montserrat', 'manrope', 'space-grotesk', 'bricolage-grotesque', 'playfair', 'fraunces', 'lora', 'cormorant-garamond', 'dm-serif-display', 'caveat'];
export const STUDIO_FONTS: SiteFont[] = STUDIO_FONT_IDS.map((id) => fontById(id)).filter((f): f is SiteFont => !!f);
export function fontFamily(id: string | undefined): string | undefined {
  const f = fontById(id); if (!f) return undefined;
  const generic = f.style === 'elegant' ? 'serif' : f.style === 'manuscrit' ? 'cursive' : 'sans-serif';
  return `'${f.name}', ${generic}`;
}

export const cls = (id: string): string => `n${id}`;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const color = (v: string | undefined): string | undefined => (v && (HEX.test(v) || /^rgba?\([\d\s.,%]+\)$/.test(v)) ? v : undefined);
/** A link or a picture's address: the web, a mail, a phone, a place on the page, a path. Never a script. */
export function safeUrl(v: string | undefined, kind: 'link' | 'image' = 'link'): string | undefined {
  const s = (v ?? '').trim(); if (!s) return undefined;
  if (/^https?:\/\//i.test(s) || s.startsWith('/') || (kind === 'link' && (/^(mailto:|tel:)/i.test(s) || s.startsWith('#')))) return s;
  if (kind === 'link' && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) return `https://${s}`;
  return undefined;
}
const px = (n: number | undefined): string | undefined => (n === undefined || !isFinite(n) ? undefined : `${Math.round(n * 100) / 100}px`);

const JUSTIFY = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between', around: 'space-around' } as const;
const ALIGN = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' } as const;

/** The CSS declarations of one node at one size (`s`: its style there, `ps`: its parent's style there). */
export function declarations(n: StudioNode, s: Style, parent: StudioNode | undefined, ps: Style | undefined): Record<string, string> {
  const d: Record<string, string> = {};
  const set = (k: string, v: string | undefined) => { if (v !== undefined) d[k] = v; };
  const pLayout = parent ? (ps?.layout ?? 'none') : 'root';
  const pDir = ps?.direction ?? 'column';
  const free = s.position === 'absolute' || s.position === 'fixed';
  const inStack = pLayout === 'stack' && !free;
  const inGrid = pLayout === 'grid' && !free;

  // display: always written, so a size can show again what another one hides
  const layout = s.layout ?? 'none';
  let display = 'block';
  if (isContainer(n)) display = layout === 'stack' ? 'flex' : layout === 'grid' ? 'grid' : 'block';
  if (s.visible === false) display = 'none';
  d.display = display;

  // position
  if (s.position && s.position !== 'relative') {
    d.position = s.position;
    set('top', px(s.top)); set('left', px(s.left)); set('right', px(s.right)); set('bottom', px(s.bottom));
    if (s.position === 'sticky' && s.top === undefined) d.top = '0px';
  } else if (isContainer(n)) d.position = 'relative';
  if (s.position === 'fixed' || s.position === 'sticky') d['z-index'] = '10';

  // size
  const wm = s.widthMode ?? 'fit', hm = s.heightMode ?? 'fit';
  if (n.type === 'page') { d.width = '100%'; d['min-height'] = '100vh'; }
  else {
    if (wm === 'fixed') { set('width', px(s.width ?? 100)); if (inStack && pDir === 'row') d['flex-shrink'] = '0'; }
    else if (wm === 'relative') set('width', `${s.width ?? 100}%`);
    else if (wm === 'fill') {
      if (inStack && pDir === 'row') { d.flex = '1 1 0px'; d['min-width'] = '0px'; }
      else if (inStack) { d['align-self'] = 'stretch'; d.width = 'auto'; }
      else if (inGrid) { d['justify-self'] = 'stretch'; d.width = 'auto'; }
      else d.width = '100%';
    } else {
      d.width = 'fit-content';
      if (!free) d['max-width'] = '100%';
      if (inStack && pDir === 'row') d['flex-shrink'] = '0';
    }
    if (hm === 'fixed') { set('height', px(s.height ?? 100)); if (inStack && pDir === 'column') d['flex-shrink'] = '0'; }
    else if (hm === 'relative') set('height', `${s.height ?? 100}%`);
    else if (hm === 'fill') {
      if (inStack && pDir === 'column') { d.flex = '1 1 0px'; d['min-height'] = '0px'; }
      else if (inStack || inGrid) d['align-self'] = 'stretch';
      else d.height = '100%';
    }
  }
  set('min-width', px(s.minW)); set('max-width', px(s.maxW)); set('min-height', px(s.minH)); set('max-height', px(s.maxH));

  // layout of its children
  if (isContainer(n) && layout === 'stack') {
    d['flex-direction'] = s.direction ?? 'column';
    d['justify-content'] = JUSTIFY[s.distribute ?? 'start'];
    d['align-items'] = ALIGN[s.align ?? 'start'];
    if (s.wrap) d['flex-wrap'] = 'wrap';
    set('gap', px(s.gap));
  }
  if (isContainer(n) && layout === 'grid') {
    d['grid-template-columns'] = `repeat(${Math.max(1, Math.round(s.columns ?? 2))}, minmax(0, 1fr))`;
    d['align-items'] = s.align ?? 'stretch';
    set('gap', px(s.gap));
  }
  if ([s.padT, s.padR, s.padB, s.padL].some((v) => v !== undefined)) d.padding = [s.padT, s.padR, s.padB, s.padL].map((v) => px(v ?? 0)).join(' ');

  // look
  const empty = n.type === 'image' && !safeUrl(n.src, 'image');
  set('background-color', color(s.fill) ?? (empty ? '#EBEBEB' : undefined));
  const bg = safeUrl(s.bgImage, 'image');
  if (bg && n.type !== 'image') { d['background-image'] = `url("${bg.replace(/"/g, '%22')}")`; d['background-size'] = s.bgSize ?? 'cover'; d['background-position'] = 'center'; }
  set('border-radius', px(s.radius));
  if (s.borderWidth) d.border = `${px(s.borderWidth)} ${s.borderStyle ?? 'solid'} ${color(s.borderColor) ?? '#111111'}`;
  if (s.shadowBlur || s.shadowX || s.shadowY) d['box-shadow'] = `${px(s.shadowX ?? 0)} ${px(s.shadowY ?? 0)} ${px(s.shadowBlur ?? 0)} ${color(s.shadowColor) ?? 'rgba(0,0,0,.18)'}`;
  if (s.opacity !== undefined && s.opacity < 100) d.opacity = String(Math.max(0, s.opacity) / 100);
  if (s.clip) d.overflow = 'hidden';
  if (n.type === 'image') d['object-fit'] = s.fit ?? 'cover';

  // text (inherited by the children of a container)
  set('font-family', fontFamily(s.font));
  if (s.weight) d['font-weight'] = String(s.weight);
  set('font-size', px(s.size));
  if (s.letter !== undefined) d['letter-spacing'] = px(s.letter)!;
  if (s.line !== undefined) d['line-height'] = String(s.line);
  set('text-align', s.textAlign);
  set('color', color(s.color));
  if (n.type === 'text') d['overflow-wrap'] = 'break-word';
  return d;
}

const rule = (sel: string, d: Record<string, string>): string => {
  const body = Object.entries(d).map(([k, v]) => `${k}:${v}`).join(';');
  return body ? `${sel}{${body}}` : '';
};

/** Every visible node of a page, parents first, with its parent. */
function walk(doc: SiteDoc, id: string, parent: StudioNode | undefined, out: { n: StudioNode; p: StudioNode | undefined }[]): void {
  const n = doc.nodes[id];
  if (!n || n.hidden) return;
  out.push({ n, p: parent });
  (n.children ?? []).forEach((c) => walk(doc, c, n, out));
}

export const BASE_CSS = '*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}body{margin:0;-webkit-font-smoothing:antialiased}'
  + 'h1,h2,h3,h4,h5,h6,p{margin:0;font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:none}img{display:block;max-width:100%}';

export function css(doc: SiteDoc, pageId?: string): string {
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]!;
  const list: { n: StudioNode; p: StudioNode | undefined }[] = [];
  walk(doc, page.root, undefined, list);
  const at: Record<Breakpoint, string[]> = { base: [], tablet: [], phone: [] };
  for (const { n, p } of list) {
    let prev: Record<string, string> = {};
    for (const bp of BREAKPOINTS) {
      const d = declarations(n, resolveStyle(n, bp.id), p, p ? resolveStyle(p, bp.id) : undefined);
      if (bp.id === 'base') { at.base.push(rule(`.${cls(n.id)}`, d)); prev = d; continue; }
      const diff: Record<string, string> = {};
      for (const [k, v] of Object.entries(d)) if (prev[k] !== v) diff[k] = v;
      for (const k of Object.keys(prev)) if (!(k in d)) diff[k] = 'unset';
      const r = rule(`.${cls(n.id)}`, diff);
      if (r) at[bp.id].push(r);
      prev = d;
    }
  }
  let out = BASE_CSS + at.base.join('');
  for (const bp of BREAKPOINTS) if (bp.id !== 'base' && at[bp.id].length) out += `@media ${bp.query}{${at[bp.id].join('')}}`;
  return out;
}

function nodeHtml(doc: SiteDoc, id: string, editor: boolean): string {
  const n = doc.nodes[id];
  if (!n || n.hidden) return '';
  const attrs = (extra = '') => `class="${cls(n.id)}"${editor ? ` data-sid="${n.id}" data-type="${n.type}"` : ''}${extra}`;
  const href = safeUrl(n.href);
  if (n.type === 'text') {
    const tag = /^(h[1-6]|p)$/.test(n.tag ?? '') ? n.tag! : 'p';
    const body = esc(n.text ?? '').replace(/\n/g, '<br>');
    return `<${tag} ${attrs()}>${href && !editor ? `<a href="${esc(href)}">${body}</a>` : body}</${tag}>`;
  }
  if (n.type === 'image') {
    const src = safeUrl(n.src, 'image');
    if (!src) return `<div ${attrs(` role="img" aria-label="${esc(n.alt ?? '')}"`)}></div>`;
    const img = `<img ${attrs(` src="${esc(src)}" alt="${esc(n.alt ?? '')}" loading="lazy" decoding="async"`)}>`;
    return img;
  }
  if (n.type === 'rect') return `<div ${attrs(' aria-hidden="true"')}></div>`;
  const tag = n.type === 'page' ? 'div' : href && !editor ? 'a' : /^(div|header|section|footer|nav|main)$/.test(n.tag ?? '') ? n.tag! : 'div';
  const kids = (n.children ?? []).map((c) => nodeHtml(doc, c, editor)).join('');
  return `<${tag} ${attrs(tag === 'a' ? ` href="${esc(href!)}"` : '')}>${kids}</${tag}>`;
}

/** The fonts the page uses (Poppins always: the page's own). */
export function fontsUsed(doc: SiteDoc): SiteFont[] {
  const ids = new Set<string>(['poppins']);
  for (const n of Object.values(doc.nodes)) for (const s of [n.style.base, n.style.tablet, n.style.phone]) if (s?.font && fontById(s.font)) ids.add(s.font);
  return [...ids].map((id) => fontById(id)!).filter(Boolean);
}
export const fontsLink = (doc: SiteDoc): string => fontsUrl(fontsUsed(doc), true);

export interface Rendered { html: string; css: string; fonts: string }
/** The page's body and its stylesheet. `editor`: every element carries data-sid (the canvas finds it by it). */
export function render(doc: SiteDoc, opts: { editor?: boolean; pageId?: string } = {}): Rendered {
  const page = doc.pages.find((p) => p.id === opts.pageId) ?? doc.pages[0]!;
  return { html: nodeHtml(doc, page.root, !!opts.editor), css: css(doc, page.id), fonts: fontsLink(doc) };
}

/** The whole published page: what studio_publish keeps and what her address serves. */
export function renderPage(doc: SiteDoc, { title, pageId }: { title: string; pageId?: string }): string {
  const r = render(doc, { pageId });
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + `<title>${esc(title || 'Site')}</title>`
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    + `<link rel="stylesheet" href="${esc(r.fonts)}"><style>${r.css}</style></head><body>${r.html}</body></html>`;
}
