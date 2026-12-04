/* Jehre Studio — the renderer: ONE pure function, document → clean semantic HTML + CSS.
   The canvas draws each size with it (with `editor: true`: every element carries data-sid="<id>"), and
   « Publier » builds the full page with it (renderPage: no editor attribute; no script of its own, only, when the
   page has Jehre blocks, the store's two known scripts: connect/jeere-connect.js and connect/jeere-booking.js).

   The CSS is desktop first: every element has its class `n<id>`, its desktop rules, then only what changes in
   @media (max-width: 1199px) (tablet) and @media (max-width: 809px) (phone).

   Jehre blocks (doc.ts): a product grid draws its card once per product (same classes, so the same look), with
   the data-jeere-* the connector reads; what the fiche said when the page was drawn is written in, and the
   connector brings it up to date in the visitor's browser. A page with blocks carries `data-jeere-note` on its root:
   the connector's own work on a MODEL site (her texts and photos of the model, its sections, its plain photo frames)
   skips what is inside such an element, so it never touches a Studio page; its product, cart and network work does
   not look at it. */

import { blockOf, BREAKPOINTS, EMBED_LABEL, isContainer, resolveStyle, type Breakpoint, type SiteDoc, type Style, type StudioNode } from './doc';
import { embedSrc, youtubeThumb } from './embed';
import {
  blockProducts, BOOKING_SRC, cartUrl, CONNECT_SRC, currencyOf, fillPromo, formatPrice, isCatalog, promoFor, scriptsFor, socialLinks, SOCIAL_CSS, storeAddress,
  studioFiche, whatsappUrl, type FicheProduct, type StoreData,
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

/** Every visible node of a page, parents first, with its parent. */
function walk(doc: SiteDoc, id: string, parent: StudioNode | undefined, out: { n: StudioNode; p: StudioNode | undefined }[]): void {
  const n = doc.nodes[id];
  if (!n || n.hidden) return;
  out.push({ n, p: parent });
  (n.children ?? []).forEach((c) => walk(doc, c, n, out));
}

export const BASE_CSS = '*,*::before,*::after{box-sizing:border-box}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}body{margin:0;-webkit-font-smoothing:antialiased}'
  + 'h1,h2,h3,h4,h5,h6,p{margin:0;font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:none}img,video{display:block;max-width:100%}iframe{display:block;border:0;max-width:100%}'
  + 'button{margin:0;padding:0;border:0;background:none;font:inherit;color:inherit;text-align:inherit;cursor:pointer}button:disabled{cursor:default;opacity:.55}';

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
  let out = BASE_CSS + (list.some(({ n }) => n.block?.kind === 'social') ? SOCIAL_CSS : '') + at.base.join('');
  for (const bp of BREAKPOINTS) if (bp.id !== 'base' && at[bp.id].length) out += `@media ${bp.query}{${at[bp.id].join('')}}`;
  return out;
}

/* ------------------------------------------------------------------ the markup */
interface Ctx {
  editor: boolean;
  data: StoreData | null;
  /** the product of the card being drawn (a Jehre block) */
  product?: FicheProduct;
  /** inside a product card with no product (the editor's sample) */
  sample?: boolean;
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
    if (b.kind === 'product' && !blockProducts(b, f).length) return '';
    if (b.kind === 'promo' && !promoFor(b, data?.promos ?? [])) return '';
    if (b.kind === 'whatsapp' && !whatsappUrl(f, b.message)) return '';
  }
  if (n.block?.kind === 'product') {
    const p = blockProducts(n.block, f)[0];
    if (p) ctx = { ...ctx, product: p, sample: false }; else ctx = { ...ctx, product: undefined, sample: true };
  }

  const attrs = (extra = '') => `class="${cls(n.id)}"${editor ? ` data-sid="${n.id}" data-type="${n.type}"` : ''}${jehreAttrs(n, ctx)}${extra}`;
  let href = safeUrl(n.href);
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
    if (!src) return `<div ${attrs(` role="img" aria-label="${esc(alt)}"`)}></div>`;
    return `<img ${attrs(` src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"`)}>`;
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
      if (child?.role !== 'card') return nodeHtml(doc, c, ctx);
      if (!list.length) return editor ? nodeHtml(doc, c, { ...ctx, product: undefined, sample: true }) : '';
      return list.map((prod) => nodeHtml(doc, c, { ...ctx, product: prod, sample: false })).join('');
    }).join('');
  } else if (n.block?.kind === 'social') {
    kids = socialLinks(f).map((s) => `<a class="jeere-social" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${s.svg}</svg></a>`).join('');
    if (!kids && editor) kids = '<span style="color:#8A8A8A;font-size:13px">Réseaux sociaux</span>';
  } else kids = (n.children ?? []).map((c) => nodeHtml(doc, c, ctx)).join('');

  const isAdd = n.role === 'add' && !!p;
  let tag = n.type === 'page' ? 'div' : href && !editor ? 'a' : /^(div|header|section|footer|nav|main)$/.test(n.tag ?? '') ? n.tag! : 'div';
  if (isAdd) tag = 'button';
  let extra = tag === 'a' ? ` href="${esc(href!)}"${/^https?:/.test(href!) && n.block?.kind === 'whatsapp' ? ' target="_blank" rel="noopener"' : ''}` : '';
  if (tag === 'button') extra = ' type="button"';
  if (n.block?.kind === 'social' && !editor && !socialLinks(f).length) extra += ' hidden';
  if (n.type === 'page' && scriptsFor(doc).connect) extra += ' data-jeere-note';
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
  pageId?: string;
  /** her store (the Jehre blocks): what shows before the connector runs, and in the canvas */
  data?: StoreData | null;
}
/** The page's body and its stylesheet. */
export function render(doc: SiteDoc, opts: RenderOpts = {}): Rendered {
  const page = doc.pages.find((p) => p.id === opts.pageId) ?? doc.pages[0]!;
  return { html: nodeHtml(doc, page.root, { editor: !!opts.editor, data: opts.data ?? null }), css: css(doc, page.id), fonts: fontsLink(doc) };
}

/** The scripts of a published page that has Jehre blocks: the store's connector (and the booking one), with her
 *  store's address. Her address's server gives them her published fiche at once (lib/storeServer). */
export function jehreScripts(doc: SiteDoc, slug: string | undefined): string {
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return '';
  const s = scriptsFor(doc);
  return (s.connect ? `<script src="${CONNECT_SRC}" data-store="${slug}" defer></script>` : '')
    + (s.booking ? `<script src="${BOOKING_SRC}" data-store="${slug}" defer></script>` : '');
}

/** The whole published page: what studio_publish keeps and what her address serves. */
export function renderPage(doc: SiteDoc, { title, pageId, data, withStore }: { title: string; pageId?: string; data?: StoreData | null; withStore?: boolean }): string {
  const r = render(doc, { pageId, data });
  // « Aperçu »: the store read by the editor comes with the page, as her address's server does it
  const store = withStore && data?.fiche && jehreScripts(doc, data.slug) ? `<script>window.__JEHRE_STORE__=${JSON.stringify({ slug: data.slug, fiche: studioFiche(data.fiche) }).replace(/</g, '\\u003c')};</script>` : '';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + `<title>${esc(title || 'Site')}</title>`
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    + `<link rel="stylesheet" href="${esc(r.fonts)}"><style>${r.css}</style>${store}${jehreScripts(doc, data?.slug)}</head><body>${r.html}</body></html>`;
}
