/* Jehre Studio — the renderer: ONE pure function, document → clean semantic HTML + CSS.
   The canvas draws each size with it (with `editor: true`: every element carries data-sid="<id>"), and
   « Publier » builds every page with it (renderSite → renderPage: no editor attribute; no script of its own, only,
   when the page has Jehre blocks, the store's two known scripts: connect/jeere-connect.js and connect/jeere-booking.js,
   and the JSON-LD search engines read). Each page's <head> (headFor): title, description, canonical address (her
   store's own), og:* and twitter:*, the site's icon and colour, noindex, language. Links to a page are written by its
   id ('page:<id>#ancre' → its path). Her product template is drawn once per product (/produits/<id>/) while the
   site stays within the base's 40 pages, plus /produits/ (?p=<id> picks the product; the connector reads it);
   over 40, only /produits/ and the cards link to /produits/?p=<id>. « Aperçu » asks pageAt for any address.

   The CSS is desktop first: every element has its class `n<id>`, its desktop rules, then only what changes in
   @media (max-width: 1199px) (tablet) and @media (max-width: 809px) (phone).

   Jehre blocks (doc.ts): a product grid draws its card once per product (same classes, so the same look), with
   the data-jeere-* the connector reads; what the fiche said when the page was drawn is written in, and the
   connector brings it up to date in the visitor's browser. A page with blocks carries `data-jeere-note` on its root:
   the connector's own work on a MODEL site (her texts and photos of the model, its sections, its plain photo frames)
   skips what is inside such an element, so it never touches a Studio page; its product, cart and network work does
   not look at it.

   Version 4 (doc.ts): the effects (fx.ts: pure CSS, and one tiny inline script when a page has an appear or a
   scroll effect), the text styles (.ts-<id> before the nodes' rules), the colour tokens (:root --c-<id>), the
   site's extra CSS (made safe again here) and the three known tracking snippets (Google Analytics 4, Meta Pixel,
   TikTok Pixel), written from an ID checked by its pattern: never any other script. */

import {
  blockOf, BREAKPOINTS, EMBED_LABEL, homePage, isContainer, MAX_PAGES, pageLink, pageOf, productTemplate, resolveStyle, subtree, type Breakpoint, type SiteDoc, type SitePage, type Style, type StudioNode, type TextStyle,
} from './doc';
import { FX_JS, fxAttrs, fxCss, needsFxScript, type FxMode, type FxNode } from './fx';
import { embedSrc, youtubeThumb } from './embed';
import {
  blockProducts, BOOKING_SRC, cartUrl, CONNECT_SRC, currencyOf, fillPromo, formatPrice, isCatalog, productsOf, promoFor, scriptsFor, socialLinks, SOCIAL_CSS, storeAddress,
  studioFiche, whatsappNumber, whatsappUrl, type FicheProduct, type StoreData,
} from './jehre';
import { fontById, fontsUrl, type SiteFont } from '../fonts';
import { ICONS, type IconName } from '../../components/ui/icons';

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
/** a colour field: #hex, rgb(a), or a token of « Ressources › Couleurs » ('token:<id>' → var(--c-<id>)) */
const color = (v: string | undefined): string | undefined => {
  if (!v) return undefined;
  const t = /^token:([a-z0-9]{6})$/.exec(v);
  if (t) return `var(--c-${t[1]})`;
  return HEX.test(v) || /^rgba?\([\d\s.,%]+\)$/.test(v) ? v : undefined;
};
export { color as cssColor };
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
  if (n.type === 'image' || n.type === 'video') d['object-fit'] = s.fit ?? 'cover';
  if (s.aspect && s.aspect > 0) { d['aspect-ratio'] = String(Math.round(s.aspect * 10000) / 10000); if (hm === 'fit') d.height = 'auto'; }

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

/** Every visible node of a page, parents first, with its parent and its place among its visible siblings. */
function walk(doc: SiteDoc, id: string, parent: StudioNode | undefined, out: FxNode[], index = 0): void {
  const n = doc.nodes[id];
  if (!n || n.hidden) return;
  out.push({ n, p: parent, index });
  let i = 0;
  (n.children ?? []).forEach((c) => { if (doc.nodes[c] && !doc.nodes[c]!.hidden) walk(doc, c, n, out, i++); });
}
/** the text styles' classes: .ts-<id>, then what changes on a tablet, on a phone (before the nodes' own rules) */
function textStyleCss(list: TextStyle[], used: Set<string>): Record<Breakpoint, string[]> {
  const at: Record<Breakpoint, string[]> = { base: [], tablet: [], phone: [] };
  for (const t of list) {
    if (!used.has(t.id) || !/^[a-z0-9]{6}$/.test(t.id)) continue;
    const d: Record<string, string> = {};
    const f = fontFamily(t.font); if (f) d['font-family'] = f;
    if (t.weight) d['font-weight'] = String(t.weight);
    if (t.size) d['font-size'] = px(t.size)!;
    if (t.line !== undefined) d['line-height'] = String(t.line);
    if (t.letter !== undefined) d['letter-spacing'] = px(t.letter)!;
    const c = color(t.color); if (c) d.color = c;
    at.base.push(rule(`.ts-${t.id}`, d));
    for (const b of ['tablet', 'phone'] as const) {
      const z = t[b]; if (!z) continue;
      const e: Record<string, string> = {};
      if (z.size) e['font-size'] = px(z.size)!;
      if (z.line !== undefined) e['line-height'] = String(z.line);
      if (z.letter !== undefined) e['letter-spacing'] = px(z.letter)!;
      const r = rule(`.ts-${t.id}`, e); if (r) at[b].push(r);
    }
  }
  return at;
}
/** the site's extra CSS, made safe again (doc.ts › Code); its https @import first (CSS wants them before any rule) */
export function customCss(doc: SiteDoc): { imports: string; rules: string } {
  const raw = doc.code?.css; if (!raw) return { imports: '', rules: '' };
  const safe = String(raw).slice(0, 20000).replace(/<\/?\s*style/gi, '').replace(/<!--|-->/g, '').replace(/</g, '')
    .replace(/@import\s+(?!(?:url\(\s*)?['"]?\s*https:\/\/)[^;]*;?/gi, '').replace(/expression\s*\(/gi, '(')
    .replace(/(java|vb)script\s*:/gi, '').replace(/(-moz-binding|behavior)\s*:[^;}]*;?/gi, '');
  const imports: string[] = [];
  const rules = safe.replace(/@import\s+[^;]*;?/gi, (m) => { imports.push(m.trim().replace(/;?$/, ';')); return ''; });
  return { imports: imports.join(''), rules: rules.trim() };
}

export const BASE_CSS = '*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-behavior:smooth}body{margin:0;-webkit-font-smoothing:antialiased}'
  + 'h1,h2,h3,h4,h5,h6,p{margin:0;font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:none}img,video{display:block;max-width:100%}iframe{display:block;border:0;max-width:100%}'
  + 'button{margin:0;padding:0;border:0;background:none;font:inherit;color:inherit;text-align:inherit;cursor:pointer}button:disabled{cursor:default;opacity:.55}'
  + 'a.jl{display:contents}';
/** her product's other photos (the same look as the connector's own row, which takes its place once it runs) */
export const GALLERY_CSS = '.jeere-thumb{flex:none;display:block;width:64px;height:64px;border-radius:10px;overflow:hidden;opacity:.6}.jeere-thumb:first-child{opacity:1;outline:1.5px solid currentColor;outline-offset:2px}.jeere-thumb img{width:100%;height:100%;object-fit:cover}';

export interface CssOpts {
  /** the effects: 'publish' (a page), 'play' (the canvas, « Lire les effets »), 'final' (the canvas) */
  fx?: FxMode;
  /** only these nodes (the « Code » panel) */
  only?: Set<string>;
}
export function css(doc: SiteDoc, pageId?: string, o: CssOpts = {}): string {
  const page = pageOf(doc, pageId);
  const all: FxNode[] = [];
  walk(doc, page.root, undefined, all);
  const list = o.only ? all.filter((x) => o.only!.has(x.n.id)) : all;
  const tsUsed = new Set(list.map((x) => x.n.textStyle).filter((x): x is string => !!x));
  const at = textStyleCss(doc.textStyles ?? [], tsUsed);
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
  const tokens = (doc.colors ?? []).filter((c) => /^[a-z0-9]{6}$/.test(c.id) && HEX.test(c.value)).map((c) => `--c-${c.id}:${c.value}`);
  const extra = o.only ? { imports: '', rules: '' } : customCss(doc);
  let out = extra.imports + (o.only ? '' : BASE_CSS) + (tokens.length && !o.only ? `:root{${tokens.join(';')}}` : '')
    + (list.some(({ n }) => n.block?.kind === 'social') && !o.only ? SOCIAL_CSS : '') + (list.some(({ n }) => n.role === 'gallery') && !o.only ? GALLERY_CSS : '') + at.base.join('');
  for (const bp of BREAKPOINTS) if (bp.id !== 'base' && at[bp.id].length) out += `@media ${bp.query}{${at[bp.id].join('')}}`;
  out += fxCss(list, o.fx ?? 'publish', color);
  out += extra.rules;
  return out;
}

/* ------------------------------------------------------------------ the markup */
interface Ctx {
  editor: boolean;
  fx: FxMode;
  /** the nodes that show their « Survol » look (a component's « Survol » variant in the canvas) */
  hold: Set<string>;
  /** a node's place among its visible siblings (a staggered appear) */
  index: number;
  parent?: StudioNode;
  data: StoreData | null;
  /** the product of the card being drawn (a Jehre block) */
  product?: FicheProduct;
  /** inside a product card with no product (the editor's sample) */
  sample?: boolean;
  /** a product template: the product of the page (none: her store has no products, or was not read) */
  pageProduct?: FicheProduct;
  /** the page being drawn (its Jehre blocks decide its scripts) */
  pageId: string;
  /** where a product's card leads (her product's page), when the site has a product template */
  productUrl: ((id: string) => string) | null;
}

/** Where a link goes: a page of the site (by its id: it follows its address), or an address made safe. */
export function linkHref(doc: SiteDoc, href: string | undefined): string | undefined {
  const pl = pageLink(href);
  if (!pl) return safeUrl(href);
  const pg = doc.pages.find((p) => p.id === pl.page && p.kind !== 'product');
  return pg ? pg.path + (pl.anchor ? `#${pl.anchor}` : '') : undefined;
}
/** a product id that can be a path: /produits/<id>/ */
const PATH_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** How her products' pages are published: one page each (/produits/<id>/) while the site stays within the base's
 *  40 pages, else the template alone at /produits/ (the connector shows the product of ?p=<id>). */
export function productMode(doc: SiteDoc, data: StoreData | null): 'none' | 'each' | 'one' {
  if (!productTemplate(doc)) return 'none';
  const plain = doc.pages.filter((p) => p.kind !== 'product').length;
  const each = productsOf(data?.fiche ?? null).filter((p) => PATH_ID.test(p.id)).length;
  return plain + 1 + each <= MAX_PAGES ? 'each' : 'one';
}
/** the address of a product's page (null: the site has no product template) */
export function productUrlFor(doc: SiteDoc, data: StoreData | null): ((id: string) => string) | null {
  const mode = productMode(doc, data);
  if (mode === 'none') return null;
  return (id: string) => (mode === 'each' && PATH_ID.test(id) ? `/produits/${id}/` : `/produits/?p=${encodeURIComponent(id)}`);
}
const BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const attr = (k: string, v: string | undefined | null): string => (v === undefined || v === null ? '' : v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`);

function iconSvg(name: string | undefined): string {
  const ic = name && Object.prototype.hasOwnProperty.call(ICONS, name) && name !== 'cloud' ? ICONS[name as IconName] : null;
  return ic ? `<svg viewBox="${ic.viewBox}" width="100%" height="100%" aria-hidden="true" focusable="false">${ic.body}</svg>` : '';
}

/** The data-jeere-* a node carries, and what it says, in a block. */
function jehreAttrs(n: StudioNode, ctx: Ctx): string {
  const p = ctx.product, b = n.block;
  let a = '';
  if (b) {
    if (b.kind === 'products' && isCatalog(b) && !ctx.editor) a += ' data-catalog';
    if (b.kind === 'cart') a += ' data-jeere-checkout';
    if (b.kind === 'booking') a += ' data-jeere-booking';
    if (b.kind === 'appointment') a += ' data-jeere-appointment';
    if (b.kind === 'services') a += ' data-jeere-services' + (b.category ? attr('data-category', b.category) : '');
    if (b.kind === 'social') a += ' data-jeere-social';
  }
  if (n.role === 'card' && p) a += attr('data-jeere-product', p.id);
  if (n.role === 'photo' && p) a += ' data-jeere-photo';
  if (n.role === 'name' && p) a += ' data-jeere-name';
  if (n.role === 'desc' && p) a += ' data-jeere-desc';
  if (n.role === 'price' && p) a += ' data-jeere-price' + (p.price !== null ? attr('data-jeere-amount', String(p.price)) : '');
  if (n.role === 'add' && p) a += ' data-jeere-add';
  if (n.role === 'dec' && p) a += ' data-jeere-dec';
  if (n.role === 'inc' && p) a += ' data-jeere-inc';
  if (n.role === 'gallery') a += ' data-jeere-gallery';
  if (b?.kind === 'product' && b.current && p) a += ' data-jeere-page';
  if (n.role === 'count') a += ' data-jeere-count';
  if (n.role === 'hours') a += ' data-jeere-hours';
  if (n.role === 'address') a += ' data-jeere-address';
  return a;
}

function nodeHtml(doc: SiteDoc, id: string, ctx: Ctx): string {
  const n = doc.nodes[id];
  if (!n || n.hidden) return '';
  const { editor, data } = ctx;
  const f = data?.fiche ?? null;
  const cur = currencyOf(f);

  // a block that has nothing to show on the published page is left out
  if (n.block && !editor) {
    const b = n.block;
    if (b.kind === 'product' && !(b.current ? ctx.pageProduct : blockProducts(b, f).length)) return '';
    if (b.kind === 'promo' && !promoFor(b, data?.promos ?? [])) return '';
    if (b.kind === 'whatsapp' && !whatsappUrl(f, b.message)) return '';
  }
  if (n.block?.kind === 'product') {
    const p = n.block.current ? ctx.pageProduct : blockProducts(n.block, f)[0];
    if (p) ctx = { ...ctx, product: p, sample: false }; else ctx = { ...ctx, product: undefined, sample: true };
  }

  const anchor = n.anchor && /^[a-z0-9-]{1,60}$/.test(n.anchor) ? ` id="${n.anchor}"` : '';
  const ts = n.textStyle && /^[a-z0-9]{6}$/.test(n.textStyle) && doc.textStyles?.some((t) => t.id === n.textStyle) ? ` ts-${n.textStyle}` : '';
  const hold = n.instance?.variant === 'hover' || ctx.hold.has(n.id) ? ' fx-hold' : '';
  const fxa = fxAttrs(n, ctx.parent, ctx.index, ctx.fx);
  const attrs = (extra = '') => `class="${cls(n.id)}${ts}${hold}"${anchor}${editor ? ` data-sid="${n.id}" data-type="${n.type}"` : ''}${jehreAttrs(n, ctx)}${fxa}${extra}`;
  const inner = (c: string, i: number, x: Ctx = ctx) => nodeHtml(doc, c, { ...x, parent: n, index: i });
  let vi = 0;
  const kidsOf = (ids: string[], x: Ctx = ctx) => ids.map((c) => (doc.nodes[c] && !doc.nodes[c]!.hidden ? inner(c, vi++, x) : '')).join('');
  let href = linkHref(doc, n.href);
  // a card's photo and name lead to her product's page (the connector keeps them on the product it shows)
  const p0 = ctx.product;
  if (p0 && ctx.productUrl && (n.role === 'photo' || n.role === 'name') && !blockOf(doc, n.id)?.block?.current) href = ctx.productUrl(p0.id);
  if (n.block?.kind === 'whatsapp') href = whatsappUrl(f, n.block.message) || undefined;
  if (n.block?.kind === 'cart') href = data?.slug ? cartUrl(data.slug) : undefined;
  const p = ctx.product;

  if (n.type === 'text') {
    const tag = /^(h[1-6]|p)$/.test(n.tag ?? '') ? n.tag! : 'p';
    let words = n.text ?? '';
    if (p && n.role === 'name') words = p.name;
    else if (p && n.role === 'price') words = p.price !== null ? formatPrice(p.price, cur) : words;
    else if (p && n.role === 'desc') words = p.description || words;
    else if (n.role === 'promo') { const blk = blockOf(doc, n.id)?.block; words = fillPromo(words, blk ? promoFor(blk, data?.promos ?? []) : null, cur); }
    else if (n.role === 'address' && !editor && f) words = words || storeAddress(f);
    const body = esc(words).replace(/\n/g, '<br>');
    return `<${tag} ${attrs()}>${href && !editor ? `<a href="${esc(href)}">${body}</a>` : body}</${tag}>`;
  }
  if (n.type === 'image') {
    const src = p && n.role === 'photo' ? (p.image || safeUrl(n.src, 'image') || BLANK_GIF) : safeUrl(n.src, 'image');
    const alt = p && n.role === 'photo' ? p.name : n.alt ?? '';
    const el = !src ? `<div ${attrs(` role="img" aria-label="${esc(alt)}"`)}></div>` : `<img ${attrs(` src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"`)}>`;
    return href && !editor ? `<a class="jl" href="${esc(href)}">${el}</a>` : el;
  }
  if (n.type === 'rect') return `<div ${attrs(' aria-hidden="true"')}></div>`;
  if (n.type === 'icon') return `<span ${attrs(' aria-hidden="true"')}>${iconSvg(n.icon)}</span>`;
  if (n.type === 'video') {
    const src = safeUrl(n.src, 'image');
    if (!src) return `<div ${attrs(' role="img" aria-label="Vidéo"')}></div>`;
    const o = n.video ?? {};
    const flags = editor ? ' muted preload="metadata"' : `${o.autoplay ? ' autoplay muted' : o.muted ? ' muted' : ''}${o.loop ? ' loop' : ''}${o.controls ? ' controls' : ''} preload="metadata"`;
    return `<video ${attrs(` src="${esc(src)}" playsinline${flags}`)}></video>`;
  }
  if (n.type === 'embed') {
    const kind = n.embed?.kind ?? 'youtube';
    const src = embedSrc(kind, n.embed?.url);
    if (editor) {
      // the canvas shows a picture of it (light, and it can be selected like anything else)
      const thumb = youtubeThumb(src);
      const inner = thumb
        ? `<span style="display:grid;place-items:center;width:100%;height:100%;background:#111 url(&quot;${esc(thumb)}&quot;) center/cover no-repeat;pointer-events:none">`
          + '<span style="position:relative;width:64px;height:44px;border-radius:12px;background:rgba(0,0,0,.72)"><span style="position:absolute;left:26px;top:13px;border-style:solid;border-width:9px 0 9px 15px;border-color:transparent transparent transparent #fff"></span></span></span>'
        : `<span style="display:grid;place-items:center;width:100%;height:100%;padding:12px;box-sizing:border-box;background:#F2F2F2;color:#5E5E5E;font:500 13px/1.4 Poppins,system-ui,sans-serif;text-align:center;pointer-events:none"><span>${esc(EMBED_LABEL[kind])}${src ? '' : '<br><span style="font-weight:400;color:#8A8A8A">Collez le lien dans le panneau.</span>'}</span></span>`;
      return `<div ${attrs(` role="img" aria-label="${esc(EMBED_LABEL[kind])}"`)}>${inner}</div>`;
    }
    if (!src) return '';
    return `<iframe ${attrs(` src="${esc(src)}" title="${esc(EMBED_LABEL[kind])}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"`)}></iframe>`;
  }

  // containers
  let kids: string;
  if (n.block?.kind === 'products') {
    const list = blockProducts(n.block, f);
    kids = (n.children ?? []).map((c) => {
      const child = doc.nodes[c];
      if (!child || child.hidden) return '';
      if (child?.role !== 'card') return inner(c, vi++);
      if (!list.length) return editor ? inner(c, vi++, { ...ctx, product: undefined, sample: true }) : '';
      return list.map((prod) => inner(c, vi++, { ...ctx, product: prod, sample: false })).join('');
    }).join('');
  } else if (n.block?.kind === 'social') {
    kids = socialLinks(f).map((s) => `<a class="jeere-social" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${s.svg}</svg></a>`).join('');
    if (!kids && editor) kids = '<span style="color:#8A8A8A;font-size:13px">Réseaux sociaux</span>';
  } else if (n.role === 'gallery') {
    // her product's photos, small (the connector puts its own, clickable, in their place); none under two
    const imgs = p ? (p.images.length > 1 ? p.images : []) : editor ? ['', '', ''] : [];
    kids = imgs.map((src) => (src ? `<span class="jeere-thumb"><img src="${esc(src)}" alt="" loading="lazy"></span>` : '<span class="jeere-thumb" style="background:#EBEBEB"></span>')).join('');
  } else if (resolveStyle(n, 'base').loop?.kind === 'ticker' && ctx.fx !== 'final' && n.children?.length) {
    // « Boucle › Défilant »: its children twice in a track that slides (the second set is not read out, not selected)
    const set = kidsOf(n.children);
    const copy = set.replace(/ data-sid="[^"]*"/g, '').replace(/ data-type="[^"]*"/g, '').replace(/ id="[^"]*"/g, '');
    kids = `<div class="fx-track"><div class="fx-set">${set}</div><div class="fx-set" aria-hidden="true">${copy}</div></div>`;
  } else kids = kidsOf(n.children ?? []);

  const isButton = (n.role === 'add' || n.role === 'dec' || n.role === 'inc') && !!p;
  let tag = n.type === 'page' ? 'div' : href && !editor ? 'a' : /^(div|header|section|footer|nav|main)$/.test(n.tag ?? '') ? n.tag! : 'div';
  if (isButton) tag = 'button';
  let extra = tag === 'a' ? ` href="${esc(href!)}"${/^https?:/.test(href!) && n.block?.kind === 'whatsapp' ? ' target="_blank" rel="noopener"' : ''}` : '';
  if (tag === 'button') extra = ' type="button"' + (n.role === 'dec' ? ' aria-label="Un de moins"' : n.role === 'inc' ? ' aria-label="Un de plus"' : '');
  if (n.block?.kind === 'social' && !editor && !socialLinks(f).length) extra += ' hidden';
  if (n.type === 'page' && scriptsFor(doc, ctx.pageId).connect) extra += ' data-jeere-note';
  return `<${tag} ${attrs(extra)}>${kids}</${tag}>`;
}

/** The fonts the page uses (Poppins always: the page's own). */
export function fontsUsed(doc: SiteDoc): SiteFont[] {
  const ids = new Set<string>(['poppins']);
  for (const n of Object.values(doc.nodes)) for (const s of [n.style.base, n.style.tablet, n.style.phone]) if (s?.font && fontById(s.font)) ids.add(s.font);
  return [...ids].map((id) => fontById(id)!).filter(Boolean);
}
export const fontsLink = (doc: SiteDoc): string => fontsUrl(fontsUsed(doc), true);


export interface Rendered { html: string; css: string; fonts: string }
export interface RenderOpts {
  /** every element carries data-sid (the canvas finds it by it), embeds are pictures, links are not followed */
  editor?: boolean;
  /** the effects (an editor's default: 'final'; a page: 'publish') */
  fx?: FxMode;
  /** nodes shown in their « Survol » look */
  hold?: string[];
  pageId?: string;
  /** her store (the Jehre blocks): what shows before the connector runs, and in the canvas */
  data?: StoreData | null;
  /** a product template: the product to draw (else the one chosen for the canvas, else her first) */
  product?: string;
}
/** The product a template page shows. */
export function pageProductOf(page: SitePage, data: StoreData | null, want?: string): FicheProduct | undefined {
  if (page.kind !== 'product') return undefined;
  const list = productsOf(data?.fiche ?? null);
  return list.find((p) => p.id === (want ?? page.preview)) ?? (want ? undefined : list[0]);
}
/** The page's body and its stylesheet. */
export function render(doc: SiteDoc, opts: RenderOpts = {}): Rendered {
  const page = pageOf(doc, opts.pageId);
  const data = opts.data ?? null;
  const fx = opts.fx ?? (opts.editor ? 'final' : 'publish');
  const ctx: Ctx = { editor: !!opts.editor, fx, hold: new Set(opts.hold ?? []), index: 0, data, pageId: page.id, pageProduct: pageProductOf(page, data, opts.product), productUrl: productUrlFor(doc, data) };
  return { html: nodeHtml(doc, page.root, ctx), css: css(doc, page.id, { fx }), fonts: fontsLink(doc) };
}

/** does the page need the effects' script? */
export function hasFxScript(doc: SiteDoc, pageId?: string): boolean {
  const list: FxNode[] = [];
  walk(doc, pageOf(doc, pageId).root, undefined, list);
  return needsFxScript(list);
}
export { FX_JS };

/** the three known snippets, from their checked IDs (doc.ts › Code); never anything else */
export function trackingScripts(doc: SiteDoc): string {
  const c = doc.code ?? {};
  let out = '';
  if (c.ga4 && /^G-[A-Z0-9]{4,12}$/.test(c.ga4)) {
    out += `<script async src="https://www.googletagmanager.com/gtag/js?id=${c.ga4}"></script>`
      + `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${c.ga4}');</script>`;
  }
  if (c.metaPixel && /^\d{8,20}$/.test(c.metaPixel)) {
    out += '<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version=\'2.0\';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,\'script\',\'https://connect.facebook.net/en_US/fbevents.js\');'
      + `fbq('init','${c.metaPixel}');fbq('track','PageView');</script>`;
  }
  if (c.tiktokPixel && /^[A-Z0-9]{12,30}$/.test(c.tiktokPixel)) {
    out += '<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var s=d.createElement("script");s.type="text/javascript";s.async=!0;s.src="https://analytics.tiktok.com/i18n/pixel/events.js?sdkid="+e+"&lib="+t;var x=d.getElementsByTagName("script")[0];x.parentNode.insertBefore(s,x)};'
      + `ttq.load('${c.tiktokPixel}');ttq.page()}(window,document,'ttq');</script>`;
  }
  return out;
}

/** « Code »: the HTML and the CSS a node gives (read only, as published), laid out to be read. */
export function nodeCode(doc: SiteDoc, id: string, o: { pageId?: string; data?: StoreData | null } = {}): { html: string; css: string } {
  const page = pageOf(doc, o.pageId);
  const data = o.data ?? null;
  const n = doc.nodes[id];
  if (!n) return { html: '', css: '' };
  const ctx: Ctx = { editor: false, fx: 'publish', hold: new Set(), index: 0, data, pageId: page.id, pageProduct: pageProductOf(page, data), productUrl: productUrlFor(doc, data) };
  const html = nodeHtml(doc, id, ctx);
  const sheet = css(doc, page.id, { only: new Set(subtree(doc, id)) });
  return { html: prettyHtml(html), css: prettyCss(sheet) };
}
export function prettyCss(s: string): string {
  let out = '', depth = 0, buf = '';
  const pad = () => '  '.repeat(depth);
  for (const ch of s) {
    if (ch === '{') { out += pad() + buf.trim() + ' {\n'; buf = ''; depth++; }
    else if (ch === ';') { out += pad() + buf.trim().replace(/:/, ': ') + ';\n'; buf = ''; }
    else if (ch === '}') { if (buf.trim()) out += pad() + buf.trim().replace(/:/, ': ') + ';\n'; buf = ''; depth = Math.max(0, depth - 1); out += pad() + '}\n'; }
    else buf += ch;
  }
  return out.trim();
}
export function prettyHtml(s: string): string {
  const VOID = /^<(img|br|meta|link|input)\b/i;
  let depth = 0;
  return s.replace(/>\s*</g, '>\n<').split('\n').map((line) => {
    const close = /^<\//.test(line);
    if (close) depth = Math.max(0, depth - 1);
    const out = '  '.repeat(depth) + line;
    if (!close && /^<[a-z]/i.test(line) && !VOID.test(line) && !/<\/[a-z0-9]+>$/i.test(line)) depth++;
    return out;
  }).join('\n');
}

/** The scripts of a published page that has Jehre blocks: the store's connector (and the booking one), with her
 *  store's address. Her address's server gives them her published fiche at once (lib/storeServer). */
export function jehreScripts(doc: SiteDoc, slug: string | undefined, pageId?: string): string {
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return '';
  const s = scriptsFor(doc, pageOf(doc, pageId).id);
  return (s.connect ? `<script src="${CONNECT_SRC}" data-store="${slug}" defer></script>` : '')
    + (s.booking ? `<script src="${BOOKING_SRC}" data-store="${slug}" defer></script>` : '');
}

const json = (v: unknown): string => JSON.stringify(v).replace(/</g, '\\u003c');
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const absolute = (u: string | undefined, origin: string | undefined): string | undefined => (u && u.startsWith('/') ? (origin ? origin + u : undefined) : u);

export interface PageOpts {
  /** the site's name (studio_sites.name): the home page's title, and the end of the others' */
  title: string;
  pageId?: string;
  data?: StoreData | null;
  /** « Aperçu »: her store comes with the page (as her address's server gives it) */
  withStore?: boolean;
  /** a product template: the product of this page */
  product?: string;
  /** her address (https://<slug>.store.jehre.com or her domain): the canonical address, og:url, the JSON-LD */
  origin?: string;
  /** the page's own path (a product's page: /produits/<id>/); else the page's */
  path?: string;
  noindex?: boolean;
  /** the tracking snippets (Google, Meta, TikTok): published pages only, never the preview */
  tracking?: boolean;
}
/** The <head> a page carries: its title, description, canonical address, social cards (og:*, twitter:*), the site's
 *  icon and colour, and what search engines read (JSON-LD: her store, and her product on a product's page). */
export function headFor(doc: SiteDoc, o: PageOpts): { lang: string; head: string } {
  const page = pageOf(doc, o.pageId);
  const data = o.data ?? null, f = data?.fiche ?? null;
  const prod = pageProductOf(page, data, o.product);
  const site = (o.title || '').trim() || 'Site';
  const fill = (s: string) => s.replace(/\{produit\}/g, prod?.name ?? '').replace(/\s+/g, ' ').trim();
  const m = page.meta ?? {};
  const title = m.title ? fill(m.title) : prod ? `${prod.name} · ${site}` : page.path === '/' ? site : `${page.title} · ${site}`;
  const desc = ((prod && !m.description ? prod.description : fill(m.description ?? '')) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const image = absolute(safeUrl(prod?.image || m.image || homePage(doc).meta?.image, 'image'), o.origin);
  const lang = m.lang ?? doc.site?.lang ?? 'fr';
  const path = o.path ?? page.path;
  const url = o.origin ? o.origin + path : undefined;
  const st = isObj(f?.store) ? (f!.store as Obj) : {};
  const out: string[] = [`<title>${esc(title)}</title>`];
  const meta = (k: string, v: string | undefined, by = 'name') => { if (v) out.push(`<meta ${by}="${k}" content="${esc(v)}">`); };
  meta('description', desc);
  if (m.noindex || o.noindex) meta('robots', 'noindex');
  if (url) out.push(`<link rel="canonical" href="${esc(url)}">`);
  const icon = absolute(safeUrl(doc.site?.favicon, 'image'), o.origin);
  if (icon) out.push(`<link rel="icon" href="${esc(icon)}"><link rel="apple-touch-icon" href="${esc(icon)}">`);
  meta('theme-color', color(doc.site?.themeColor));
  meta('og:type', prod ? 'product' : 'website', 'property');
  meta('og:site_name', site, 'property');
  meta('og:title', title, 'property');
  meta('og:description', desc, 'property');
  meta('og:url', url, 'property');
  meta('og:image', image, 'property');
  meta('og:locale', lang === 'en' ? 'en_US' : 'fr_FR', 'property');
  meta('twitter:card', image ? 'summary_large_image' : 'summary');
  meta('twitter:title', title);
  meta('twitter:description', desc);
  meta('twitter:image', image);
  // what search engines read: her store; on a product's page, her product
  if (f || o.origin) {
    const num = whatsappNumber(f);
    const store: Obj = { '@context': 'https://schema.org', '@type': 'Store', name: (typeof st.name === 'string' && st.name.trim()) || site };
    if (o.origin) store.url = o.origin + '/';
    if (image && !prod) store.image = image;
    if (storeAddress(f)) store.address = storeAddress(f);
    if (num.length >= 8) store.telephone = '+' + num;
    out.push(`<script type="application/ld+json">${json(store)}</script>`);
  }
  if (prod) {
    const item: Obj = { '@context': 'https://schema.org', '@type': 'Product', name: prod.name, sku: prod.id };
    if (prod.description) item.description = prod.description;
    if (prod.images.length) item.image = prod.images;
    if (prod.category) item.category = prod.category;
    if (prod.price !== null) {
      const offer: Obj = { '@type': 'Offer', price: String(prod.price), priceCurrency: currencyOf(f), availability: `https://schema.org/${prod.available ? 'InStock' : 'OutOfStock'}` };
      if (url) offer.url = url;
      item.offers = offer;
    }
    out.push(`<script type="application/ld+json">${json(item)}</script>`);
  }
  return { lang, head: out.join('') };
}

/** The whole published page: what studio_publish keeps and what her address serves. */
export function renderPage(doc: SiteDoc, o: PageOpts): string {
  const { pageId, data, withStore, product } = o;
  const page = pageOf(doc, pageId);
  const r = render(doc, { pageId: page.id, data, product });
  const h = headFor(doc, o);
  const scripts = jehreScripts(doc, data?.slug, page.id);
  // « Aperçu »: the store read by the editor comes with the page, as her address's server does it
  const store = withStore && data?.fiche && scripts ? `<script>window.__JEHRE_STORE__=${json({ slug: data.slug, fiche: studioFiche(data.fiche) })};</script>` : '';
  const fx = hasFxScript(doc, page.id) ? `<script>${FX_JS}</script>` : '';
  const track = o.tracking === false ? '' : trackingScripts(doc);
  return `<!doctype html><html lang="${h.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + h.head
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    + `<link rel="stylesheet" href="${esc(r.fonts)}"><style>${r.css}</style>${fx}${store}${scripts}${track}</head><body>${r.html}</body></html>`;
}

/** « Publier »: every page at once, { path: html } (what studio_publish takes, at most 40). Her product template is
 *  drawn once per product at /produits/<id>/ while the site stays within 40 pages, and always once at /produits/
 *  (her first product; ?p=<id> gives another: the connector reads it, and her address sends an unknown
 *  /produits/<id>/ there, so a product added after publishing has its page too). Over 40, only /produits/ is
 *  published and her cards link to /produits/?p=<id>. */
export function renderSite(doc: SiteDoc, o: { title: string; data?: StoreData | null; origin?: string; withStore?: boolean }): { pages: Record<string, string>; mode: 'none' | 'each' | 'one' } {
  const data = o.data ?? null;
  const mode = productMode(doc, data);
  const pages: Record<string, string> = {};
  const home = homePage(doc);
  pages['/'] = renderPage(doc, { ...o, pageId: home.id });
  for (const p of doc.pages) if (p.kind !== 'product' && p.id !== home.id && Object.keys(pages).length < MAX_PAGES) pages[p.path] = renderPage(doc, { ...o, pageId: p.id });
  const tpl = productTemplate(doc);
  if (tpl && Object.keys(pages).length < MAX_PAGES) {
    const list = productsOf(data?.fiche ?? null);
    pages['/produits/'] = renderPage(doc, { ...o, pageId: tpl.id, product: list[0]?.id, path: '/produits/', noindex: mode === 'each' });
    if (mode === 'each') for (const p of list) if (PATH_ID.test(p.id)) pages[`/produits/${p.id}/`] = renderPage(doc, { ...o, pageId: tpl.id, product: p.id, path: `/produits/${p.id}/` });
  }
  return { pages, mode };
}

/** « Aperçu »: the page of an address of the site (a link followed in the preview); null: none. */
export function pageAt(doc: SiteDoc, address: string, o0: { title: string; data?: StoreData | null; withStore?: boolean }): string | null {
  const o = { ...o0, tracking: false };
  let u: URL;
  try { u = new URL(address, 'https://site.invalid'); } catch { return null; }
  const path = u.pathname.endsWith('/') ? u.pathname : u.pathname + '/';
  const tpl = productTemplate(doc);
  const m = /^\/produits\/(?:([A-Za-z0-9_-]{1,64})\/)?$/.exec(path);
  if (tpl && m) {
    const id = u.searchParams.get('p') || m[1];
    return renderPage(doc, { ...o, pageId: tpl.id, product: id || undefined, path });
  }
  const pg = doc.pages.find((p) => p.kind !== 'product' && p.path === path);
  return pg ? renderPage(doc, { ...o, pageId: pg.id }) : null;
}
