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
   TikTok Pixel), written from an ID checked by its pattern: never any other script.

   Version 5: the vectors (one inline SVG path, vector.ts), the rich text (rich.ts: escaped, its links made safe),
   stacked fills (gradients, images with a focal point, a video behind the content), strokes (inside: a border,
   centre and outside: an outline; per side), several shadows, blur, the transforms (individual rotate / scale /
   translate, so the effects' own transform still works), the cursor, the semantic tags and aria-label, and the
   overlays: the browser's popover (light dismiss, Échap) opened by one tiny known script (OV_JS).

   Version 6: the interactive blocks (widgets.ts): a form (<form>, its fields drawn from the widget, a honeypot, its
   message), tabs (role tablist / tab / tabpanel), an accordion (<details> / <summary>), a carousel (a track that
   scrolls and snaps: a swipe on a phone; its arrows and dots), a counter, social links. One known script (WIDGET_JS)
   when a page has a form, tabs, a carousel or a counter. Inside a <button> or a <summary>, texts and containers are
   drawn as <span> (valid HTML). In the canvas (`editor`), the tab, slide or question shown is `show` (else `open`).

   Version 7: the CMS (cms.ts). A « Liste CMS » draws its card once per item (published ones, filtered, sorted,
   limited), its empty state when there is none, and its « Voir plus » or page numbers (one tiny known script, CMS_JS,
   that only hides what is past the first page once it runs: without it every item shows). A node bound to a field
   (`bind`) shows the item's words, picture or link. A « Page de collection » is drawn once per published item at
   <its path><slug>/, its <head> from the item's fields; renderSite also gives the site's sitemap (every published
   address that search engines may read) and says what could not be published (over 40 pages, over 2 Mo).

   Version 8: the site's « Référencement » (a title template « %s — Awa », a default description and share image,
   noindex for the whole site, no sitemap, another canonical address), its default networks (a « Réseaux sociaux »
   block left empty shows them), and its languages (i18n.ts): every ordinary page and every item's page is also
   published under /<code>/… for each language, drawn from localize() (what is not translated shows the default
   words), with <html lang>, hreflang links between the versions (x-default: the default language), and the
   « Langue » block (a link to this page in each language). A published page with no connector (no Jehre block)
   carries one tiny known line that counts the visit for her statistics (the same signal the connector sends). */

import {
  blockOf, BREAKPOINTS, EMBED_LABEL, homePage, isContainer, MAX_PAGES, pageLink, pageOf, pathTo, productTemplate, resolveStyle, subtree, type Breakpoint, type SiteDoc, type SitePage, type Style, type StudioNode, type TextStyle,
} from './doc';
import { FX_JS, fxAttrs, fxCss, needsFxScript, ownTransform, type FxMode, type FxNode } from './fx';
import { embedSrc, IFRAME_SANDBOX, youtubeThumb } from './embed';
import {
  blockProducts, BOOKING_SRC, cartUrl, CONNECT_SRC, currencyOf, fillPromo, formatPrice, isCatalog, productsOf, promoFor, scriptsFor, socialLinks, SOCIAL_CSS, storeAddress,
  studioFiche, whatsappNumber, whatsappUrl, type FicheProduct, type StoreData,
} from './jehre';
import { fontById, fontsUrl, type SiteFont } from '../fonts';
import { vectorPath } from './vector';
import { cleanRich, hasBlocks, richHtml } from './rich';
import type { Fill, Overlay, Stroke } from './doc';
import { ICONS, type IconName } from '../../components/ui/icons';
import { cleanFields, counterText, fieldHtml, socialIcon, socialUrl, SOCIAL_LABEL, WIDGET_JS, widgetCss, FORM_MAIL } from './widgets';
import type { WidgetKind, WidgetPart } from './doc';
import { cmsTemplates, isPlain, type CmsItem, type Collection } from './doc';
import { allCollections, BUILTIN, boundHref, boundSrc, boundText, collectionOf, fieldOf, itemPages, listItems, publishedItems, type ItemCtx, type ValueCtx } from './cms';
import { defaultLang, localize, localePath, siteLangs } from './i18n';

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

/** a pin's letters (t / m / b, l / c / r) → CSS words */
const SIDE: Record<string, string> = { t: 'top', m: 'center', b: 'bottom', l: 'left', c: 'center', r: 'right' };
const pct = (v: number | undefined, dflt: number): string => `${Math.round(Math.max(0, Math.min(100, v ?? dflt)))}%`;
/** a gradient's stops, sorted; one stop alone is a plain colour */
function gradStops(f: Fill): string {
  const st = (f.stops ?? []).map((x) => ({ c: color(x?.c), p: Math.max(0, Math.min(100, Number(x?.p) || 0)) })).filter((x) => x.c).sort((a, b) => a.p - b.p);
  if (!st.length) return '';
  if (st.length === 1) st.push({ ...st[0]! });
  return st.map((x) => `${x.c} ${Math.round(x.p * 10) / 10}%`).join(',');
}
/** Stacked fills (the top layer first): the bottom one, when plain, is the background colour (so a hover colour still
 *  changes it); the others are background images, each with its size, place and repeat. A video is drawn as a
 *  <video> behind the content (nodeHtml). */
export function fillsCss(fills: Fill[]): Record<string, string> {
  const d: Record<string, string> = {};
  const vis = fills.filter((f) => f && !f.off && f.kind !== 'video');
  const img: string[] = [], size: string[] = [], pos: string[] = [], rep: string[] = [];
  vis.forEach((f, i) => {
    if (f.kind === 'solid') {
      const c = color(f.color); if (!c) return;
      if (i === vis.length - 1) { d['background-color'] = c; return; }
      img.push(`linear-gradient(${c},${c})`); size.push('auto'); pos.push('0 0'); rep.push('repeat');
    } else if (f.kind === 'linear' || f.kind === 'radial') {
      const st = gradStops(f); if (!st) return;
      img.push(f.kind === 'linear' ? `linear-gradient(${Math.round(Number(f.angle ?? 180) || 0)}deg,${st})` : `radial-gradient(circle at ${pct(f.fx, 50)} ${pct(f.fy, 50)},${st})`);
      size.push('auto'); pos.push('0 0'); rep.push('repeat');
    } else if (f.kind === 'image') {
      const u = safeUrl(f.src, 'image'); if (!u) return;
      img.push(`url("${u.replace(/"/g, '%22')}")`);
      size.push(f.fit === 'fit' ? 'contain' : f.fit === 'tile' ? 'auto' : 'cover');
      pos.push(`${pct(f.fx, 50)} ${pct(f.fy, 50)}`);
      rep.push(f.fit === 'tile' ? 'repeat' : 'no-repeat');
    }
  });
  if (img.length) { d['background-image'] = img.join(','); d['background-size'] = size.join(','); d['background-position'] = pos.join(','); d['background-repeat'] = rep.join(','); }
  return d;
}
/** a stroke: inside = a border (and per side), centre and outside = an outline (it never moves the content) */
function strokeCss(st: Stroke, d: Record<string, string>): void {
  const c = color(st.color) ?? '#111111', sty = st.style === 'dashed' || st.style === 'dotted' ? st.style : 'solid';
  if (Array.isArray(st.sides) && st.sides.length === 4) {
    const w = st.sides.map((v) => Math.max(0, Number(v) || 0));
    if (w.some((v) => v > 0)) { d['border-style'] = sty; d['border-color'] = c; d['border-width'] = w.map((v) => px(v)).join(' '); }
    return;
  }
  const w = Math.max(0, Number(st.width) || 0); if (!w) return;
  if ((st.align ?? 'inside') === 'inside') d.border = `${px(w)} ${sty} ${c}`;
  else { d.outline = `${px(w)} ${sty} ${c}`; d['outline-offset'] = st.align === 'center' ? px(-w / 2)! : '0px'; }
}

/** The CSS declarations of one node at one size (`s`: its style there, `ps`: its parent's style there). */
export function declarations(n: StudioNode, s: Style, parent: StudioNode | undefined, ps: Style | undefined): Record<string, string> {
  const d: Record<string, string> = {};
  const set = (k: string, v: string | undefined) => { if (v !== undefined) d[k] = v; };
  const pLayout = parent ? (ps?.layout ?? 'none') : 'root';
  const pDir = ps?.direction ?? 'column';
  const free = s.position === 'absolute' || s.position === 'fixed';
  const inStack = pLayout === 'stack' && !free;
  const inGrid = pLayout === 'grid' && !free;
  const vec = n.type === 'vector';
  const lines = n.type === 'text' && s.maxLines && s.maxLines > 0 ? Math.min(99, Math.round(s.maxLines)) : 0;

  // display: always written, so a size can show again what another one hides
  const layout = s.layout ?? 'none';
  let display = 'block';
  if (isContainer(n)) display = layout === 'stack' ? 'flex' : layout === 'grid' ? 'grid' : 'block';
  if (lines) display = '-webkit-box';
  if (s.visible === false) display = 'none';
  d.display = display;

  // position (a pin keeps the right or bottom edge, or the centre)
  if (s.position && s.position !== 'relative') {
    d.position = s.position;
    const pin = s.pin && /^[tmb][lcr]$/.test(s.pin) ? s.pin : null;
    if (pin) {
      const v = pin[0], h = pin[1];
      if (h === 'l') d.left = px(s.left ?? 0)!; else if (h === 'r') d.right = px(s.right ?? 0)!; else d.left = `calc(50% + ${px(s.left ?? 0)})`;
      if (v === 't') d.top = px(s.top ?? 0)!; else if (v === 'b') d.bottom = px(s.bottom ?? 0)!; else d.top = `calc(50% + ${px(s.top ?? 0)})`;
      if (h === 'c' || v === 'm') d.translate = `${h === 'c' ? '-50%' : '0'} ${v === 'm' ? '-50%' : '0'}`;
    } else {
      set('top', px(s.top)); set('left', px(s.left)); set('right', px(s.right)); set('bottom', px(s.bottom));
      if (s.position === 'sticky' && s.top === undefined && s.bottom === undefined) d.top = '0px';
    }
  } else if (isContainer(n)) d.position = 'relative';
  if (s.position === 'fixed' || s.position === 'sticky') d['z-index'] = '10';

  // size
  const wm = s.widthMode ?? 'fit', hm = s.heightMode ?? 'fit';
  if (n.type === 'page') { d.width = '100%'; d['min-height'] = '100vh'; }
  else {
    if (wm === 'fixed') { set('width', px(s.width ?? 100)); if (inStack && pDir === 'row') d['flex-shrink'] = '0'; }
    else if (wm === 'relative') set('width', `${s.width ?? 100}%`);
    else if (wm === 'vw' || wm === 'vh') { set('width', `${s.width ?? 100}${wm}`); if (inStack && pDir === 'row') d['flex-shrink'] = '0'; }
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
    else if (hm === 'vw' || hm === 'vh') { set('height', `${s.height ?? 100}${hm}`); if (inStack && pDir === 'column') d['flex-shrink'] = '0'; }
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

  // look (a vector's colours are its path's: vectorDeclarations)
  const empty = n.type === 'image' && !safeUrl(n.src, 'image');
  if (!vec) {
    if (Array.isArray(s.fills)) {
      Object.assign(d, fillsCss(s.fills));
      if (s.fills.some((f) => f && !f.off && f.kind === 'video' && safeUrl(f.src, 'image')) && isContainer(n)) d.isolation = 'isolate';
      if (empty && !d['background-color']) d['background-color'] = '#EBEBEB';
    } else {
      set('background-color', color(s.fill) ?? (empty ? '#EBEBEB' : undefined));
      const bg = safeUrl(s.bgImage, 'image');
      if (bg && n.type !== 'image') { d['background-image'] = `url("${bg.replace(/"/g, '%22')}")`; d['background-size'] = s.bgSize ?? 'cover'; d['background-position'] = 'center'; }
    }
  }
  if (Array.isArray(s.radii) && s.radii.length === 4) d['border-radius'] = s.radii.map((v) => px(Math.max(0, Number(v) || 0))).join(' ');
  else set('border-radius', px(s.radius));
  if (!vec) {
    if (s.stroke) strokeCss(s.stroke, d);
    else if (s.borderWidth) d.border = `${px(s.borderWidth)} ${s.borderStyle ?? 'solid'} ${color(s.borderColor) ?? '#111111'}`;
  }
  const filters: string[] = [];
  if (Array.isArray(s.shadows)) {
    const list = s.shadows.filter((x) => x && !x.off);
    const one = (x: (typeof list)[number], spread: boolean) => `${px(x.x ?? 0)} ${px(x.y ?? 0)} ${px(Math.max(0, x.blur ?? 0))}${spread ? ` ${px(x.spread ?? 0)}` : ''} ${color(x.color) ?? 'rgba(0,0,0,.18)'}`;
    if (n.type === 'text') { const out = list.filter((x) => !x.inset).map((x) => one(x, false)); if (out.length) d['text-shadow'] = out.join(','); }
    else if (vec) list.filter((x) => !x.inset).forEach((x) => filters.push(`drop-shadow(${one(x, false)})`));
    else if (list.length) d['box-shadow'] = list.map((x) => (x.inset ? 'inset ' : '') + one(x, true)).join(',');
  } else if (s.shadowBlur || s.shadowX || s.shadowY) d['box-shadow'] = `${px(s.shadowX ?? 0)} ${px(s.shadowY ?? 0)} ${px(s.shadowBlur ?? 0)} ${color(s.shadowColor) ?? 'rgba(0,0,0,.18)'}`;
  if (s.blur && s.blur > 0) filters.push(`blur(${px(s.blur)})`);
  if (filters.length) d.filter = filters.join(' ');
  if (s.backdrop && s.backdrop > 0) { d['-webkit-backdrop-filter'] = `blur(${px(s.backdrop)})`; d['backdrop-filter'] = `blur(${px(s.backdrop)})`; }
  if (s.opacity !== undefined && s.opacity < 100) d.opacity = String(Math.max(0, s.opacity) / 100);
  if (s.overflow === 'hidden' || (s.overflow === undefined && s.clip)) d.overflow = 'hidden';
  else if (s.overflow === 'scroll') { d.overflow = 'auto'; d['scrollbar-width'] = 'thin'; }
  else if (s.overflow === 'visible') d.overflow = 'visible';
  if (n.type === 'image' || n.type === 'video') d['object-fit'] = s.fit ?? 'cover';
  if ((n.type === 'image' || n.type === 'video') && typeof s.focusY === 'number' && Number.isFinite(s.focusY)) d['object-position'] = `50% ${Math.max(0, Math.min(100, Math.round(s.focusY)))}%`;
  if (s.aspect && s.aspect > 0) { d['aspect-ratio'] = String(Math.round(s.aspect * 10000) / 10000); if (hm === 'fit') d.height = 'auto'; }

  // text (inherited by the children of a container)
  set('font-family', fontFamily(s.font));
  if (s.weight) d['font-weight'] = String(s.weight);
  set('font-size', px(s.size));
  if (s.letter !== undefined) d['letter-spacing'] = px(s.letter)!;
  if (s.line !== undefined) d['line-height'] = String(s.line);
  set('text-align', s.textAlign);
  set('color', color(s.color));
  if (s.italic) d['font-style'] = 'italic';
  if (s.deco === 'underline' || s.deco === 'line-through') d['text-decoration-line'] = s.deco;
  if (s.caps === 'upper') d['text-transform'] = 'uppercase';
  else if (s.caps === 'small') d['font-variant-caps'] = 'small-caps';
  if (s.balance) d['text-wrap'] = 'balance';
  if (lines) { d['-webkit-box-orient'] = 'vertical'; d['-webkit-line-clamp'] = String(lines); d.overflow = 'hidden'; }
  if (n.type === 'text') d['overflow-wrap'] = 'break-word';

  // the pointer, the transforms (individual properties: the effects' own transform is kept)
  if (s.cursor === 'custom') { const u = safeUrl(s.cursorImg, 'image'); if (u) d.cursor = `url("${u.replace(/"/g, '%22')}") 8 8, auto`; }
  else if (s.cursor && /^(default|pointer|text|grab|not-allowed)$/.test(s.cursor)) d.cursor = s.cursor;
  if (s.rotate) d.rotate = `${Math.round(s.rotate * 10) / 10}deg`;
  const sx = ((s.scaleX ?? 100) / 100) * (s.flipH ? -1 : 1), sy = ((s.scaleY ?? 100) / 100) * (s.flipV ? -1 : 1);
  if (sx !== 1 || sy !== 1) d.scale = `${Math.round(sx * 1000) / 1000} ${Math.round(sy * 1000) / 1000}`;
  // (the effects keep it: fx.ts writes the same around a hover's, a press's or a parallax's own transform)
  const own = ownTransform(s);
  const tf = [own.pre, own.post].filter(Boolean);
  if (tf.length) d.transform = tf.join(' ');
  if (s.origin && /^[tmb][lcr]$/.test(s.origin) && s.origin !== 'mc') d['transform-origin'] = `${SIDE[s.origin[1]!]} ${SIDE[s.origin[0]!]}`;
  return d;
}

/** a vector's top paint (its fills' first plain colour or gradient that shows) */
const vectorPaint = (s: Style): Fill | undefined => (Array.isArray(s.fills) ? s.fills.find((x) => x && !x.off && (x.kind === 'solid' || x.kind === 'linear' || x.kind === 'radial')) : undefined);
const r4 = (v: number): number => Math.round(v * 10000) / 10000;
/** One SVG gradient (in the shape's own box, as its path is drawn: the same in the canvas and on the published site).
 *  Linear: the CSS angle (0° goes up, 90° to the right), its line long enough to reach the corners; radial: a circle
 *  around its centre (fx, fy %) reaching the farthest corner. */
function svgGradient(id: string, f: Fill): string {
  const st = (f.stops ?? []).map((x) => ({ c: color(x?.c), p: Math.max(0, Math.min(100, Number(x?.p) || 0)) })).filter((x) => x.c).sort((a, b) => a.p - b.p);
  if (!st.length) return '';
  if (st.length === 1) st.push({ ...st[0]! });
  const stops = st.map((x) => `<stop offset="${Math.round(x.p * 10) / 10}%" style="stop-color:${x.c}"/>`).join('');
  if (f.kind === 'radial') {
    const cx = Math.max(0, Math.min(100, f.fx ?? 50)) / 100, cy = Math.max(0, Math.min(100, f.fy ?? 50)) / 100;
    const r = Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy));
    return `<radialGradient id="${id}" cx="${r4(cx)}" cy="${r4(cy)}" r="${r4(r)}">${stops}</radialGradient>`;
  }
  const a = ((Number(f.angle ?? 180) || 0) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), L = (Math.abs(dx) + Math.abs(dy)) / 2;
  return `<linearGradient id="${id}" x1="${r4(.5 - dx * L)}" y1="${r4(.5 - dy * L)}" x2="${r4(.5 + dx * L)}" y2="${r4(.5 + dy * L)}">${stops}</linearGradient>`;
}
/** A vector's gradients: one per distinct gradient among its sizes (its SVG <defs>), and the id each size uses. */
export function vectorGradients(n: StudioNode): { defs: string; ids: Partial<Record<Breakpoint, string>> } {
  const seen: string[] = [], defs: string[] = [], ids: Partial<Record<Breakpoint, string>> = {};
  for (const b of BREAKPOINTS) {
    const f = vectorPaint(resolveStyle(n, b.id));
    if (!f || (f.kind !== 'linear' && f.kind !== 'radial')) continue;
    const key = JSON.stringify([f.kind, f.stops, f.angle, f.fx, f.fy]);
    let k = seen.indexOf(key);
    if (k < 0) {
      const g = svgGradient(`vg${n.id}-${seen.length}`, f);
      if (!g) continue;
      k = seen.push(key) - 1; defs.push(g);
    }
    ids[b.id] = `vg${n.id}-${k}`;
  }
  return { defs: defs.length ? `<defs>${defs.join('')}</defs>` : '', ids };
}
/** A vector's path: its fill (the top plain colour of its fills, or its gradient: `grad`, the id of its SVG gradient
 *  at this size), its outline. */
export function vectorDeclarations(s: Style, grad?: string): Record<string, string> {
  const d: Record<string, string> = {};
  let fill: string | undefined;
  if (Array.isArray(s.fills)) {
    const f = vectorPaint(s);
    fill = f ? (f.kind === 'solid' ? color(f.color) : grad ? `url(#${grad})` : color(f.stops?.[0]?.c)) : undefined;
  } else fill = color(s.fill);
  d.fill = fill ?? 'none';
  const st = s.stroke;
  const w = st ? Math.max(0, Number(st.width) || 0) : s.borderWidth ?? 0;
  if (w > 0) {
    d.stroke = color(st ? st.color : s.borderColor) ?? '#111111';
    d['stroke-width'] = px(w)!;
    const sty = st ? st.style : s.borderStyle;
    if (sty === 'dashed') d['stroke-dasharray'] = `${px(w * 3)} ${px(w * 2)}`;
    if (sty === 'dotted') { d['stroke-dasharray'] = `0px ${px(w * 2)}`; d['stroke-linecap'] = 'round'; }
    d['stroke-linejoin'] = 'round';
  }
  return d;
}

export const rule = (sel: string, d: Record<string, string>): string => {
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
  + 'a.jl{display:contents}svg.vx{display:block;width:100%;height:100%;overflow:visible}'
  + '.rt ul,.rt ol{margin:0;padding-left:1.4em}.rt blockquote{margin:0;padding-left:1em;border-left:3px solid currentColor}.rt a{text-decoration:underline;text-underline-offset:.15em}'
  + '.fv{position:absolute;inset:0;z-index:-1;width:100%;height:100%;max-width:none;object-fit:cover;pointer-events:none}';
/* the overlays (« Superpositions »): the browser's popover in the top layer; hidden until opened, whatever its own
   display; a modal in the middle, a panel on the right, a menu at the top; their way in (fondu, glissé, zoom) */
export const OV_CSS = ':where([popover].ov){border:0;padding:0}[popover].ov{position:fixed;inset:auto;margin:0;max-width:100vw;max-height:100vh;overflow:auto;z-index:100}'
  + '.ov:not(:popover-open){display:none!important}[popover].ov-modal{inset:0;margin:auto}[popover].ov-panel{top:0;right:0;bottom:0;max-height:none;height:100vh}[popover].ov-menu{top:0;left:0;right:0;width:100%}'
  + '.ov::backdrop{background:transparent}.ov-dim::backdrop{background:rgba(0,0,0,.45)}'
  + '@media (prefers-reduced-motion: no-preference){.ov{transition:opacity .28s ease,translate .28s ease,scale .28s ease,display .28s allow-discrete,overlay .28s allow-discrete}'
  + '@starting-style{.ov-fade:popover-open,.ov-slide:popover-open,.ov-scale:popover-open{opacity:0}.ov-slide.ov-panel:popover-open{translate:100% 0}.ov-slide.ov-menu:popover-open{translate:0 -100%}'
  + '.ov-slide.ov-modal:popover-open{translate:0 24px}.ov-scale:popover-open{scale:.92}}}';
/** the tiny script of a page with overlays: a click (or a hover) on a trigger opens its overlay (the popover API);
 *  Échap closes them all. Nothing else. */
export const OV_JS = "(function(){var d=document;function tr(e){return e.target&&e.target.closest?e.target.closest('[data-ov]'):null}"
  + "function ov(t){var o=d.getElementById(t.getAttribute('data-ov'));return o&&o.showPopover?o:null}"
  + "function open(o){try{o.matches(':popover-open')||o.showPopover()}catch(x){}}function shut(o){try{o.matches(':popover-open')&&o.hidePopover()}catch(x){}}"
  + "d.addEventListener('click',function(e){var t=tr(e);if(!t||t.getAttribute('data-ov-on')!=='click')return;var o=ov(t);if(!o)return;e.preventDefault();try{o.togglePopover()}catch(x){}});"
  + "d.addEventListener('keydown',function(e){var t=tr(e);if(t&&t.getAttribute('role')==='button'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();t.click()}"
  + "if(e.key==='Escape'){[].forEach.call(d.querySelectorAll('.ov[popover]'),shut)}});"
  + "var timer=0;d.addEventListener('pointerover',function(e){var t=tr(e);if(t&&t.getAttribute('data-ov-on')==='hover'){var o=ov(t);if(o){clearTimeout(timer);open(o)}}"
  + "else if(e.target.closest&&e.target.closest('.ov'))clearTimeout(timer)});"
  + "d.addEventListener('pointerout',function(e){var t=tr(e);if(!t||t.getAttribute('data-ov-on')!=='hover')return;var o=ov(t);if(!o)return;"
  + "timer=setTimeout(function(){if(!o.matches(':hover')&&!t.matches(':hover'))shut(o)},220)})})();";
/** her product's other photos (the same look as the connector's own row, which takes its place once it runs) */
export const GALLERY_CSS = '.jeere-thumb{flex:none;display:block;width:64px;height:64px;border-radius:10px;overflow:hidden;opacity:.6}.jeere-thumb:first-child{opacity:1;outline:1.5px solid currentColor;outline-offset:2px}.jeere-thumb img{width:100%;height:100%;object-fit:cover}';

/** a « Liste CMS »: its empty state and its « Voir plus » across a grid; a carousel that snaps (no bar seen); the
 *  page numbers the script writes */
export const CMS_CSS = '[data-cms]>[data-cms-empty],[data-cms]>[data-cms-more]{grid-column:1/-1}[data-cms-more][hidden]{display:none}.cms-car{scroll-snap-type:x mandatory;scrollbar-width:none}.cms-car::-webkit-scrollbar{display:none}.cms-car>[data-cms-item]{scroll-snap-align:start}'
  + '[data-cms-pages]{gap:6px}[data-cms-pages] button{min-width:36px;height:36px;padding:0 10px;border:1px solid currentColor;border-radius:999px;background:none;color:inherit;font:inherit;cursor:pointer;opacity:.6}[data-cms-pages] button[aria-current="page"]{opacity:1;font-weight:600}';
/** « Voir plus » and the page numbers of a « Liste CMS »: only once it runs does it hide what is past the first page */
export const CMS_JS = "(function(){document.querySelectorAll('[data-cms]').forEach(function(l){var per=+l.getAttribute('data-cms')||0,mode=l.getAttribute('data-cms-mode'),items=[].slice.call(l.querySelectorAll(':scope>[data-cms-item]')),more=l.querySelector(':scope>[data-cms-more]');if(!per||!more||items.length<=per)return;"
  + "function show(a,b){items.forEach(function(it,i){it.hidden=i<a||i>=b})}"
  + "if(mode==='pages'){var n=Math.ceil(items.length/per);var go=function(p){show(p*per,p*per+per);[].forEach.call(more.children,function(b,i){b.setAttribute('aria-current',i===p?'page':'false')})};more.innerHTML='';"
  + "for(var i=0;i<n;i++){var b=document.createElement('button');b.type='button';b.textContent=String(i+1);b.setAttribute('aria-label','Page '+(i+1));b.onclick=(function(i){return function(){go(i);l.scrollIntoView({block:'start',behavior:'smooth'})}})(i);more.appendChild(b)}more.hidden=false;go(0);return}"
  + "var shown=per;show(0,per);more.hidden=false;more.addEventListener('click',function(){shown+=per;show(0,shown);if(shown>=items.length)more.hidden=true})})})();";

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
  const kinds = new Set<WidgetKind>(list.map((x) => x.n.widget?.kind).filter((k): k is WidgetKind => !!k));
  // a carousel that shows several slides at once: their width (a computer, up to two on a tablet, one on a phone)
  for (const { n, p } of list) {
    if (n.part !== 'track' || p?.widget?.kind !== 'carousel') continue;
    const pv = Math.max(1, Math.min(4, Math.round(p.widget.perView ?? 1)));
    if (pv < 2) continue;
    const w = (k: number, bp: Breakpoint) => { const g = resolveStyle(n, bp).gap ?? 0; return k < 2 ? '100%' : `calc((100% - ${px(g * (k - 1))}) / ${k})`; };
    at.base.push(rule(`.${cls(n.id)}>[data-slide]`, { flex: `0 0 ${w(pv, 'base')}`, 'max-width': w(pv, 'base') }));
    at.tablet.push(rule(`.${cls(n.id)}>[data-slide]`, { flex: `0 0 ${w(Math.min(pv, 2), 'tablet')}`, 'max-width': w(Math.min(pv, 2), 'tablet') }));
    at.phone.push(rule(`.${cls(n.id)}>[data-slide]`, { flex: '0 0 100%', 'max-width': '100%' }));
  }
  for (const { n, p } of list) {
    const parts: [string, (s: Style, ps: Style | undefined, bp: Breakpoint) => Record<string, string>][] = [[`.${cls(n.id)}`, (s, ps) => declarations(n, s, p, ps)]];
    if (n.type === 'vector') { const vg = vectorGradients(n); parts.push([`.${cls(n.id)}>svg>path`, (s, _ps, bp) => vectorDeclarations(s, vg.ids[bp])]); }
    for (const [sel, fn] of parts) {
      let prev: Record<string, string> = {};
      for (const bp of BREAKPOINTS) {
        const d = fn(resolveStyle(n, bp.id), p ? resolveStyle(p, bp.id) : undefined, bp.id);
        if (bp.id === 'base') { at.base.push(rule(sel, d)); prev = d; continue; }
        const diff: Record<string, string> = {};
        for (const [k, v] of Object.entries(d)) if (prev[k] !== v) diff[k] = v;
        for (const k of Object.keys(prev)) if (!(k in d)) diff[k] = 'unset';
        const r = rule(sel, diff);
        if (r) at[bp.id].push(r);
        prev = d;
      }
    }
  }
  const tokens = (doc.colors ?? []).filter((c) => /^[a-z0-9]{6}$/.test(c.id) && HEX.test(c.value)).map((c) => `--c-${c.id}:${c.value}`);
  const extra = o.only ? { imports: '', rules: '' } : customCss(doc);
  let out = extra.imports + (o.only ? '' : BASE_CSS) + (tokens.length && !o.only ? `:root{${tokens.join(';')}}` : '')
    + (list.some(({ n }) => n.block?.kind === 'social') && !o.only ? SOCIAL_CSS : '') + (list.some(({ n }) => n.role === 'gallery') && !o.only ? GALLERY_CSS : '')
    + (!o.only && overlaysOf(doc, page.id).size ? OV_CSS : '') + (o.only ? '' : widgetCss(kinds)) + (!o.only && list.some(({ n }) => n.cmsList) ? CMS_CSS : '') + at.base.join('');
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
  /** the overlays of the page: target id → how it opens */
  ov: Map<string, Overlay>;
  /** where a product's card leads (her product's page), when the site has a product template */
  productUrl: ((id: string) => string) | null;
  /** the interactive block being drawn (the nearest root with `widget`) */
  wroot?: StudioNode;
  /** the canvas: the tab, slide or question shown, per block (else its `open`) */
  show: Record<string, number>;
  /** the site's id (a form sends it) */
  site?: string;
  /** inside a <button> or a <summary>: only phrasing content (texts and containers drawn as <span>) */
  inline?: boolean;
  /** the page's own address (a product's page: /produits/<id>/): what a form says it was sent from */
  path?: string;
  /** the CMS: every collection (hers and Jehre's), how values are written, an item's page */
  colls: Collection[];
  vc: ValueCtx;
  /** the item drawn (a list's card, the item of a « Page de collection ») */
  item?: ItemCtx;
  /** a « Liste CMS »'s « Voir plus » being drawn: its way */
  cmsMore?: 'more' | 'pages';
  /** a language other than the default: its pages' paths begin with it (/en) */
  prefix: string;
  /** the page's path in the default language (the « Langue » block links to it in each language) */
  basePath?: string;
  /** the language drawn */
  lang?: string;
}

/** the parts of an interactive block, in the page's order (never inside another block's) */
export function partsOf(doc: SiteDoc, root: StudioNode, part: WidgetPart): StudioNode[] {
  const out: StudioNode[] = [];
  const go = (id: string) => { const n = doc.nodes[id]; if (!n || n.hidden) return; if (n.part === part) out.push(n); if (n.id !== root.id && n.widget) return; (n.children ?? []).forEach(go); };
  go(root.id);
  return out;
}
/** The interactive block a node belongs to (itself or its nearest ancestor with `widget`), and which tab, question
 *  or slide it is in (-1: none): the canvas shows that one when it is selected. */
export function widgetPlace(doc: SiteDoc, id: string): { root: StudioNode; index: number } | null {
  const path = pathTo(doc, id);
  for (let i = path.length - 1; i >= 0; i--) {
    const r = doc.nodes[path[i]!]; if (!r?.widget) continue;
    let index = -1;
    for (let j = path.length - 1; j > i; j--) {
      const x = doc.nodes[path[j]!]!;
      const part = x.part === 'tab' ? 'tab' : x.part === 'panel' ? 'panel' : x.part === 'item' ? 'item' : x.part === 'slide' ? 'slide' : null;
      if (part) { index = partsOf(doc, r, part).findIndex((y) => y.id === x.id); break; }
    }
    return { root: r, index };
  }
  return null;
}
/** the tab, slide or question shown: in the canvas, the one chosen there; else the block's `open` */
const shownOf = (r: StudioNode, ctx: Ctx): number => {
  const v = ctx.editor && ctx.show[r.id] !== undefined ? ctx.show[r.id]! : r.widget?.open ?? 0;
  return Number.isFinite(v) ? Math.round(v) : 0;
};

/** Where a link goes: a page of the site (by its id: it follows its address), or an address made safe. */
export function linkHref(doc: SiteDoc, href: string | undefined, prefix = ''): string | undefined {
  const pl = pageLink(href);
  if (!pl) return safeUrl(href);
  const pg = doc.pages.find((p) => p.id === pl.page && isPlain(p));
  return pg ? prefix + pg.path + (pl.anchor ? `#${pl.anchor}` : '') : undefined;
}
/** a product id that can be a path: /produits/<id>/ */
const PATH_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** How her products' pages are published: one page each (/produits/<id>/) while the site stays within the base's
 *  40 pages, else the template alone at /produits/ (the connector shows the product of ?p=<id>). */
export function productMode(doc: SiteDoc, data: StoreData | null): 'none' | 'each' | 'one' {
  if (!productTemplate(doc)) return 'none';
  const plain = doc.pages.filter(isPlain).length;
  const each = productsOf(data?.fiche ?? null).filter((p) => PATH_ID.test(p.id)).length;
  return plain + Math.min(itemPages(doc).length, MAX_PAGES) + 1 + each <= MAX_PAGES ? 'each' : 'one';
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

/** The tags and attributes of an interactive block's root and parts (doc.ts › Widget). */
function widgetTags(doc: SiteDoc, n: StudioNode, ctx: Ctx, o: { tag: string; extra: string; kids: string; setCls: (c: string) => void; itemOpen: (it: StudioNode | undefined) => boolean }): { tag: string; extra: string; kids: string } {
  let { tag, extra, kids } = o;
  const { editor } = ctx;
  const w = n.widget, r = ctx.wroot, label = esc((n.aria?.trim() || n.name).slice(0, 120));
  if (w?.kind === 'form') {
    const st = editor ? shownOf(n, ctx) : 0;
    const ok = w.success?.trim() || 'Merci ! Votre message est bien arrivé.', ko = w.error?.trim() || 'Envoi impossible. Réessayez.';
    if (!editor) {
      tag = 'form';
      const wa = w.wa ? whatsappUrl(ctx.data?.fiche ?? null) : '';
      extra += ` data-wf="${n.id}" novalidate${attr('data-name', (w.name || n.name).slice(0, 80))}${attr('data-page', ctx.path ?? pageOf(doc, ctx.pageId).path)}${attr('data-ok', ok)}${attr('data-err', ko)}${ctx.site && /^[0-9a-f-]{36}$/i.test(ctx.site) ? ` data-site="${ctx.site}"` : ''}`
        + (wa ? ` data-wa="${esc(wa)}"${attr('data-wa-text', (w.waText ?? 'Bonjour !').slice(0, 300))}` : '') + (w.mail && FORM_MAIL ? ' data-mail=""' : '');
      kids += '<input class="wf-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">';
    } else {
      extra += ' data-wf=""';
      if (st === 1) o.setCls(' wf-done');
    }
    kids += `<p class="wf-msg" role="status"${st === 1 ? ' data-k="ok"' : st === 2 ? ' data-k="err"' : ''}>${st === 1 ? esc(ok) : st === 2 ? esc(ko) : ''}</p>`;
  }
  if (w?.kind === 'tabs') extra += ' data-wt=""';
  if (w?.kind === 'accordion') extra += ' data-wa=""';
  if (w?.kind === 'links' && !editor) extra += attr('aria-label', 'Réseaux sociaux');
  if (w?.kind === 'langs' && !editor) { if (tag === 'div') tag = 'nav'; extra += attr('aria-label', 'Langue'); }
  if (w?.kind === 'carousel') {
    extra += ' data-wc=""';
    if (!editor) extra += ` role="region" aria-roledescription="carrousel" aria-label="${label}"${w.auto && w.auto > 0 ? ` data-auto="${Math.max(2, Math.min(30, Math.round(w.auto)))}"` : ''}`;
  }
  if (!r?.widget) return { tag, extra, kids };
  const k = r.widget.kind, part = n.part;
  if (k === 'form' && part === 'fields') extra += ' data-fields=""';
  if (k === 'form' && part === 'submit') { if (editor) extra += ' data-submit=""'; else { tag = 'button'; extra = ' type="submit"'; } }
  if (k === 'tabs' && part === 'tabs' && !editor) extra += ` role="tablist"${attr('aria-label', r.aria?.trim() || r.name)}`;
  if (k === 'tabs' && part === 'panel') {
    const panels = partsOf(doc, r, 'panel'), i = panels.findIndex((x) => x.id === n.id), on = i === shownOf(r, ctx), t = partsOf(doc, r, 'tab')[i];
    extra += editor ? ` data-panel=""${on ? ' data-on=""' : ' style="display:none"'}` : ` role="tabpanel" id="p-${n.id}"${t ? ` aria-labelledby="t-${t.id}"` : ''} tabindex="0" data-panel=""${on ? ' data-on=""' : ''}`;
  }
  if (k === 'accordion' && part === 'item') {
    const open = o.itemOpen(n);
    if (editor) extra += ` data-item=""${open ? ' data-open=""' : ''}`;
    else { tag = 'details'; extra += ` data-item=""${r.widget.single ? ` name="a-${r.id}"` : ''}${open ? ' open' : ''}`; }
  }
  if (k === 'accordion' && part === 'answer') extra += ' data-answer=""' + (editor && !o.itemOpen(ctx.parent) ? ' style="display:none"' : '');
  if (k === 'carousel' && part === 'track') extra += ' data-track=""' + (editor ? '' : ` tabindex="0"${attr('aria-label', 'Diapositives')}`);
  if (k === 'carousel' && part === 'slide') {
    const slides = partsOf(doc, r, 'slide'), i = slides.findIndex((x) => x.id === n.id);
    extra += editor ? ` data-slide=""${i < shownOf(r, ctx) ? ' style="display:none"' : ''}` : ` data-slide="" role="group" aria-roledescription="diapositive" aria-label="${i + 1} / ${slides.length}"`;
  }
  if (k === 'carousel' && (part === 'prev' || part === 'next')) {
    if (editor) extra += ` data-${part}=""`;
    else { tag = 'button'; extra = ` type="button" data-${part}="" aria-label="${part === 'prev' ? 'Précédent' : 'Suivant'}"`; }
  }
  if (k === 'carousel' && part === 'dots') extra += ' data-dots=""';
  return { tag, extra, kids };
}

/** does a published page need the interactive blocks' script (a form, tabs, a carousel, a counter)? */
export function hasWidgetScript(doc: SiteDoc, pageId?: string): boolean {
  const list: FxNode[] = [];
  walk(doc, pageOf(doc, pageId).root, undefined, list);
  return list.some(({ n }) => n.widget && n.widget.kind !== 'accordion' && n.widget.kind !== 'links' && n.widget.kind !== 'langs');
}
export { WIDGET_JS };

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

  const ovOf = ctx.ov.get(n.id);
  const ownId = !editor && (n.part === 'tab' || n.part === 'panel');
  const anchor = ownId ? '' : ovOf && !editor ? ` id="ov-${n.id}"` : n.anchor && /^[a-z0-9-]{1,60}$/.test(n.anchor) ? ` id="${n.anchor}"` : '';
  const ts = n.textStyle && /^[a-z0-9]{6}$/.test(n.textStyle) && doc.textStyles?.some((t) => t.id === n.textStyle) ? ` ts-${n.textStyle}` : '';
  const hold = n.instance?.variant === 'hover' || ctx.hold.has(n.id) ? ' fx-hold' : '';
  const fxa = fxAttrs(n, ctx.parent, ctx.index, ctx.fx);
  const rt = n.type === 'text' && n.rich && !n.role ? ' rt' : '';
  // an overlay's target: a popover (in the canvas: shown in its place, marked); a trigger: its data-ov
  let ova = '', ovc = '';
  if (ovOf && !editor) { ovc = ` ov ov-${ovOf.kind ?? 'modal'} ov-${ovOf.anim ?? 'fade'}${ovOf.dim ? ' ov-dim' : ''}`; ova = ` popover="${ovOf.outside === false ? 'manual' : 'auto'}" role="dialog"`; }
  if (ovOf && editor) ova = ' data-ov-target=""';
  const trig = n.overlay && ctx.ov.get(n.overlay.target) && doc.nodes[n.overlay.target] ? n.overlay : undefined;
  if (trig && !editor) ova += ` data-ov="ov-${trig.target}" data-ov-on="${trig.trigger === 'hover' ? 'hover' : 'click'}" aria-haspopup="dialog" aria-controls="ov-${trig.target}"`;
  const aria = n.aria?.trim() ? ` aria-label="${esc(n.aria.trim().slice(0, 200))}"` : '';
  let xcls = '';
  const cmsa = n.cmsRole === 'item' ? ' data-cms-item=""' : n.cmsRole === 'empty' ? ' data-cms-empty=""' : n.cmsRole === 'more' && ctx.cmsMore ? ` data-cms-more=""${ctx.cmsMore === 'pages' ? ' data-cms-pages=""' : ''}${editor ? '' : ' hidden'}` : '';
  const attrs = (extra = '') => `class="${cls(n.id)}${ts}${hold}${rt}${ovc}${xcls}"${anchor}${editor ? ` data-sid="${n.id}" data-type="${n.type}"` : ''}${jehreAttrs(n, ctx)}${cmsa}${fxa}${ova}${extra.includes('aria-label=') ? '' : aria}${extra}`;
  const tab = n.newTab ? ' target="_blank" rel="noopener"' : '';
  let inlineKids = !!ctx.inline;
  const inner = (c: string, i: number, x: Ctx = ctx) => nodeHtml(doc, c, { ...x, parent: n, index: i, ...(n.widget ? { wroot: n } : {}), ...(inlineKids ? { inline: true } : {}) });
  let vi = 0;
  const kidsOf = (ids: string[], x: Ctx = ctx) => ids.map((c) => (doc.nodes[c] && !doc.nodes[c]!.hidden ? inner(c, vi++, x) : '')).join('');
  let href = linkHref(doc, n.href, ctx.prefix);
  // a card's photo and name lead to her product's page (the connector keeps them on the product it shows)
  const p0 = ctx.product;
  if (p0 && ctx.productUrl && (n.role === 'photo' || n.role === 'name') && !blockOf(doc, n.id)?.block?.current) href = ctx.productUrl(p0.id);
  if (n.block?.kind === 'whatsapp') href = whatsappUrl(f, n.block.message) || undefined;
  if (n.block?.kind === 'cart') href = data?.slug ? cartUrl(data.slug) : undefined;
  // a link bound to a field of the item (its page, a link, a file); the item before / after: none, nothing published
  if (n.bind?.href && ctx.item) {
    const h = boundHref(ctx.item, n.bind.href);
    if (h === null && !editor) return '';
    href = h ? (h.startsWith('/') ? h : safeUrl(h)) : undefined;
  }
  const p = ctx.product;

  if (n.type === 'text') {
    const tag = /^(h[1-6]|p)$/.test(n.tag ?? '') ? n.tag! : 'p';
    let words = n.text ?? '';
    if (p && n.role === 'name') words = p.name;
    else if (p && n.role === 'price') words = p.price !== null ? formatPrice(p.price, cur) : words;
    else if (p && n.role === 'desc') words = p.description || words;
    else if (n.role === 'promo') { const blk = blockOf(doc, n.id)?.block; words = fillPromo(words, blk ? promoFor(blk, data?.promos ?? []) : null, cur); }
    else if (n.role === 'address' && !editor && f) words = words || storeAddress(f);
    let boundRich: ReturnType<typeof cleanRich>;
    if (n.bind?.text && ctx.item) {
      const b = boundText(ctx.item, n.bind.text);
      if (b === null) { if (!editor) return ''; } else { words = b.text; boundRich = b.rich; }
    }
    const r = ctx.wroot;
    if (n.widget?.kind === 'counter') words = counterText(n.widget);
    // a tab's label, a question: their own tags (a button, a summary), plain words
    if (n.part === 'tab' && r?.widget?.kind === 'tabs') {
      const tabs = partsOf(doc, r, 'tab'), i = tabs.findIndex((x) => x.id === n.id), on = i === shownOf(r, ctx), pan = partsOf(doc, r, 'panel')[i];
      const body = esc(words);
      return editor ? `<p ${attrs(` data-tab=""${on ? ' data-on=""' : ''}`)}>${body}</p>`
        : `<button ${attrs(` type="button" role="tab" id="t-${n.id}"${pan ? ` aria-controls="p-${pan.id}"` : ''} aria-selected="${on}" tabindex="${on ? 0 : -1}" data-tab=""${on ? ' data-on=""' : ''}`)}>${body}</button>`;
    }
    if (n.part === 'question' && ctx.parent?.part === 'item') {
      const body = esc(words);
      const first = ctx.parent.children?.filter((c) => doc.nodes[c]?.part === 'question' && !doc.nodes[c]!.hidden)[0] === n.id;
      return editor || !first ? `<p ${attrs(' data-q=""')}>${body}</p>` : `<summary ${attrs(' data-q=""')}>${body}</summary>`;
    }
    const cnt = n.widget?.kind === 'counter' && !editor
      ? ` data-count="${Math.round(Number(n.widget.to) || 0)}" data-from="${Math.round(Number(n.widget.from) || 0)}" data-dur="${Math.max(200, Math.min(10000, Math.round(Number(n.widget.dur) || 1600)))}"${n.widget.prefix ? attr('data-pre', n.widget.prefix) : ''}${n.widget.suffix ? attr('data-suf', n.widget.suffix) : ''}` : '';
    if (ctx.inline) return `<span ${attrs(cnt)}>${esc(words).replace(/\n/g, '<br>')}</span>`;
    const rich = boundRich ?? (!n.role && !n.widget && !(n.bind?.text && ctx.item) ? cleanRich(n.rich) : undefined);
    const tg = (trig && !editor ? ' role="button" tabindex="0"' : '') + cnt;
    if (rich) {
      // her marks, lists and quotes: drawn from the data, every word escaped, every address made safe
      const body = richHtml(rich, (h) => (editor ? safeUrl(linkHref(doc, h) ?? '') ?? '#' : linkHref(doc, h, ctx.prefix)));
      const t2 = hasBlocks(rich) ? 'div' : tag;
      return `<${t2} ${attrs(tg)}>${href && !editor && !hasBlocks(rich) ? `<a href="${esc(href)}"${tab}>${body}</a>` : body}</${t2}>`;
    }
    const body = esc(words).replace(/\n/g, '<br>');
    return `<${tag} ${attrs(href && !editor ? cnt : tg)}>${href && !editor ? `<a href="${esc(href)}"${tab}>${body}</a>` : body}</${tag}>`;
  }
  if (n.type === 'image') {
    let src = p && n.role === 'photo' ? (p.image || safeUrl(n.src, 'image') || BLANK_GIF) : safeUrl(n.src, 'image');
    if (n.bind?.src && ctx.item) { const b = boundSrc(ctx.item, n.bind.src); src = b ? safeUrl(b, 'image') : editor ? src : undefined; }
    const alt = p && n.role === 'photo' ? p.name : n.bind?.src && ctx.item && !n.alt ? (boundText(ctx.item, 'title')?.text ?? '') : n.alt ?? '';
    const el = !src ? `<div ${attrs(` role="img" aria-label="${esc(alt)}"`)}></div>` : `<img ${attrs(` src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async"`)}>`;
    return href && !editor ? `<a class="jl" href="${esc(href)}"${tab}>${el}</a>` : el;
  }
  if (n.type === 'rect') return href && !editor ? `<a ${attrs(` href="${esc(href)}"${tab}`)}></a>` : `<div ${attrs(trig && !editor ? ' role="button" tabindex="0"' : ' aria-hidden="true"')}></div>`;
  if (n.type === 'vector') {
    const d = vectorPath(n.vector);
    const pts = editor && n.vector?.kind === 'path' ? ` data-pts="${esc(JSON.stringify(n.vector.pts ?? []))}" data-closed="${n.vector.closed ? 1 : 0}"` : '';
    const svg = `<svg class="vx" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${vectorGradients(n).defs}<path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
    if (href && !editor) return `<a ${attrs(` href="${esc(href)}"${tab}`)}>${svg}</a>`;
    return `<span ${attrs(pts + (trig && !editor ? ' role="button" tabindex="0"' : n.aria ? ' role="img"' : ''))}>${svg}</span>`;
  }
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
    const title = n.aria?.trim() || EMBED_LABEL[kind];
    return `<iframe ${attrs(` src="${esc(src)}" title="${esc(title.slice(0, 120))}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"${kind === 'iframe' ? ` sandbox="${IFRAME_SANDBOX}"` : ''}`)}></iframe>`;
  }

  // containers
  let kids: string;
  const w = n.widget, wr = ctx.wroot;
  const willButton = !editor && ((wr && (n.part === 'submit' || n.part === 'prev' || n.part === 'next')) || (n.tag === 'button' && !href) || ((n.role === 'add' || n.role === 'dec' || n.role === 'inc') && !!p) || ctx.cmsMore === 'more');
  const itemOpen = (it: StudioNode | undefined): boolean => !!it && !!wr && partsOf(doc, wr, 'item').findIndex((x) => x.id === it.id) === shownOf(wr, ctx);
  if (willButton) inlineKids = true;
  if (w?.kind === 'langs') {
    // a link to this page in each language of the site (the one shown: aria-current)
    const base = ctx.basePath ?? pageOf(doc, ctx.pageId).path, cur = ctx.lang ?? defaultLang(doc);
    kids = siteLangs(doc).map((l) => {
      const on = l.code === cur;
      return editor ? `<span class="wlg"${on ? ' aria-current="page"' : ''}>${esc(l.name)}</span>`
        : `<a class="wlg" href="${esc(localePath(doc, l.code, base))}" hreflang="${esc(l.code)}" lang="${esc(l.code)}"${on ? ' aria-current="page"' : ''}>${esc(l.name)}</a>`;
    }).join('');
  } else if (w?.kind === 'links') {
    // none of its own: the site's networks (« Réglages du site › Réseaux »)
    const list = (Array.isArray(w.links) && w.links.length ? w.links : doc.social ?? []).filter((l) => l && SOCIAL_LABEL[l.kind]);
    kids = list.map((l) => {
      const u = socialUrl(l.kind, l.url);
      if (!u && !editor) return '';
      return editor ? `<span class="wl"${u ? '' : ' data-off=""'} aria-label="${SOCIAL_LABEL[l.kind]}">${socialIcon(l.kind)}</span>`
        : `<a class="wl" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="${SOCIAL_LABEL[l.kind]}">${socialIcon(l.kind)}</a>`;
    }).join('');
  } else if (n.part === 'fields' && wr?.widget?.kind === 'form') {
    kids = cleanFields(wr.widget.fields).map((f) => fieldHtml(f, wr.id, editor)).join('');
  } else if (n.part === 'dots' && wr?.widget?.kind === 'carousel') {
    const count = Math.max(1, partsOf(doc, wr, 'slide').length - Math.max(1, Math.round(wr.widget.perView ?? 1)) + 1), on = editor ? Math.min(count - 1, Math.max(0, shownOf(wr, ctx))) : 0;
    kids = Array.from({ length: count }, (_, i) => (editor ? `<span aria-current="${i === on}"></span>` : `<button type="button" aria-label="Diapositive ${i + 1}" aria-current="${i === on}"></button>`)).join('');
  } else if (n.part === 'item' && !editor) {
    // the question first (a <summary> is the first child of its <details>)
    const ids = n.children ?? [];
    const q = ids.filter((c) => doc.nodes[c]?.part === 'question');
    kids = kidsOf([...q, ...ids.filter((c) => !q.includes(c))]);
  } else if (n.block?.kind === 'products') {
    const list = blockProducts(n.block, f);
    kids = (n.children ?? []).map((c) => {
      const child = doc.nodes[c];
      if (!child || child.hidden) return '';
      if (child?.role !== 'card') return inner(c, vi++);
      if (!list.length) return editor ? inner(c, vi++, { ...ctx, product: undefined, sample: true }) : '';
      return list.map((prod) => inner(c, vi++, { ...ctx, product: prod, sample: false })).join('');
    }).join('');
  } else if (n.cmsList) {
    // a « Liste CMS »: its card once per item, its empty state, its « Voir plus »
    const l = n.cmsList;
    const c = ctx.colls.find((x) => x.id === l.coll);
    const items = c ? listItems(c, l, ctx.vc) : [];
    const order = c ? publishedItems(c) : [];
    const per = l.more && l.more !== 'none' ? Math.max(1, Math.round(l.perPage ?? 6)) : 0;
    const url = itemUrlFor(doc, ctx);
    kids = (n.children ?? []).map((cid) => {
      const child = doc.nodes[cid];
      if (!child || child.hidden) return '';
      const x: Ctx = { ...ctx, cmsMore: undefined };
      if (child.cmsRole === 'item') {
        if (!items.length) return editor && !c?.items.length ? inner(cid, vi++, { ...x, item: undefined }) : '';
        return items.map((it) => inner(cid, vi++, { ...x, item: { coll: c!, item: it, order, url: (y) => url(c!, y), vc: ctx.vc } })).join('');
      }
      if (child.cmsRole === 'empty') return items.length ? '' : inner(cid, vi++, x);
      if (child.cmsRole === 'more') return per && items.length > per ? inner(cid, vi++, { ...x, cmsMore: l.more as 'more' | 'pages' }) : '';
      return inner(cid, vi++, x);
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

  // a video behind its content (« Remplissage › Vidéo »): the top visible one
  const vfill = (resolveStyle(n, 'base').fills ?? []).find((x) => x.kind === 'video' && !x.off && safeUrl(x.src, 'image'));
  if (vfill) kids = `<video class="fv" src="${esc(safeUrl(vfill.src, 'image')!)}" autoplay muted loop playsinline preload="metadata" aria-hidden="true"></video>` + kids;

  const isButton = (n.role === 'add' || n.role === 'dec' || n.role === 'inc') && !!p;
  let tag: string = n.type === 'page' ? 'div' : href && !editor ? 'a' : /^(div|header|section|footer|nav|main|article)$/.test(n.tag ?? '') ? n.tag! : 'div';
  if (n.type !== 'page' && !editor && !href && n.tag === 'button') tag = 'button';
  if (isButton || (ctx.cmsMore === 'more' && n.cmsRole === 'more' && !editor)) tag = 'button';
  if (ctx.inline && tag !== 'a') tag = 'span';
  let extra = tag === 'a' ? ` href="${esc(href!)}"${/^https?:/.test(href!) && n.block?.kind === 'whatsapp' ? ' target="_blank" rel="noopener"' : tab}` : '';
  if (tag === 'button') extra = ' type="button"' + (n.role === 'dec' ? ' aria-label="Un de moins"' : n.role === 'inc' ? ' aria-label="Un de plus"' : '');
  else if (trig && !editor && tag !== 'a') extra += ' role="button" tabindex="0"';
  ({ tag, extra, kids } = widgetTags(doc, n, ctx, { tag, extra, kids, setCls: (c) => { xcls += c; }, itemOpen }));
  if (n.block?.kind === 'social' && !editor && !socialLinks(f).length) extra += ' hidden';
  if (n.cmsList) {
    const per = n.cmsList.more && n.cmsList.more !== 'none' ? Math.max(1, Math.round(n.cmsList.perPage ?? 6)) : 0;
    extra += ` data-cms="${per}"${per ? ` data-cms-mode="${n.cmsList.more === 'pages' ? 'pages' : 'more'}"` : ''}`;
    if (n.cmsList.layout === 'carousel') xcls += ' cms-car';
  }
  if (ctx.cmsMore === 'pages' && n.cmsRole === 'more' && !editor) { tag = 'nav'; extra += ' aria-label="Pages de la liste"'; }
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
  /** the canvas: the tab, slide or question shown, per interactive block */
  show?: Record<string, number>;
  /** the site's id: a form sends its entries with it */
  site?: string;
  /** the page's own address (a product's page) */
  path?: string;
  /** a « Page de collection »: the item to draw (its id or its slug; else the one chosen for the canvas, else her first) */
  item?: string;
  /** a language of the site (i18n.ts): the page drawn in it, its links to her pages under /<code>/ */
  locale?: string;
}
/** the CMS of a drawing: every collection, how values are written */
function cmsCtx(doc: SiteDoc, data: StoreData | null): { colls: Collection[]; vc: ValueCtx } {
  const colls = allCollections(doc, data);
  return { colls, vc: { currency: currencyOf(data?.fiche ?? null), colls } };
}
/** an item's page: hers (her « Page de collection »), a product's (her product page) */
function itemUrlFor(doc: SiteDoc, ctx: Ctx): (c: Collection, it: CmsItem) => string | undefined {
  const tpls = cmsTemplates(doc);
  return (c, it) => {
    if (c.id === BUILTIN.produits) return ctx.productUrl?.(it.id);
    const t = tpls.find((p) => p.coll === c.id);
    return t ? `${ctx.prefix}${t.path}${it.slug}/` : undefined;
  };
}
/** The item a page draws: a « Page de collection »'s (the one asked, else the one chosen for the canvas, else her
 *  first), or her product page's product as an item of « Produits » (its nodes may be bound too). */
export function pageItemOf(doc: SiteDoc, page: SitePage, data: StoreData | null, want?: string): { coll: Collection; item: CmsItem } | undefined {
  if (page.kind === 'cms') {
    const c = collectionOf(doc, page.coll, data); if (!c || !c.items.length) return undefined;
    const pub = publishedItems(c);
    const it = want ? c.items.find((x) => x.id === want || x.slug === want) : c.items.find((x) => x.id === page.preview) ?? pub[0] ?? c.items[0];
    return it ? { coll: c, item: it } : undefined;
  }
  if (page.kind === 'product') {
    const p = pageProductOf(page, data, want); if (!p) return undefined;
    const c = collectionOf(doc, BUILTIN.produits, data); const it = c?.items.find((x) => x.id === p.id);
    return c && it ? { coll: c, item: it } : undefined;
  }
  return undefined;
}
function pageItemCtx(doc: SiteDoc, page: SitePage, ctx: Ctx, want?: string): ItemCtx | undefined {
  const pi = pageItemOf(doc, page, ctx.data, page.kind === 'product' ? ctx.pageProduct?.id : want);
  if (!pi) return undefined;
  const url = itemUrlFor(doc, ctx);
  return { coll: pi.coll, item: pi.item, order: publishedItems(pi.coll), url: (y) => url(pi.coll, y), vc: ctx.vc };
}
/** The product a template page shows. */
export function pageProductOf(page: SitePage, data: StoreData | null, want?: string): FicheProduct | undefined {
  if (page.kind !== 'product') return undefined;
  const list = productsOf(data?.fiche ?? null);
  return list.find((p) => p.id === (want ?? page.preview)) ?? (want ? undefined : list[0]);
}
/** The page's body and its stylesheet. */
export function render(doc0: SiteDoc, opts: RenderOpts = {}): Rendered {
  const lang = opts.locale && opts.locale !== defaultLang(doc0) && doc0.locales?.some((l) => l.code === opts.locale) ? opts.locale : undefined;
  const doc = localize(doc0, lang);
  const page = pageOf(doc, opts.pageId);
  const data = opts.data ?? null;
  const fx = opts.fx ?? (opts.editor ? 'final' : 'publish');
  const ctx: Ctx = { editor: !!opts.editor, fx, hold: new Set(opts.hold ?? []), index: 0, data, pageId: page.id, pageProduct: pageProductOf(page, data, opts.product), productUrl: productUrlFor(doc, data), ov: overlaysOf(doc, page.id), show: opts.show ?? {}, site: opts.site, path: opts.path, ...cmsCtx(doc, data),
    prefix: lang ? `/${lang}` : '', lang: lang ?? defaultLang(doc), basePath: opts.path ? (lang && opts.path.startsWith(`/${lang}/`) ? opts.path.slice(lang.length + 1) : opts.path) : page.path };
  ctx.item = pageItemCtx(doc, page, ctx, opts.item);
  return { html: nodeHtml(doc, page.root, ctx), css: css(doc, page.id, { fx }), fonts: fontsLink(doc) };
}

/** The overlays of a page: target id → how it opens (a target on this page, never the page, nor an ancestor of its
 *  trigger; a target opened by several triggers keeps the first one's look). */
export function overlaysOf(doc: SiteDoc, pageId?: string): Map<string, Overlay> {
  const out = new Map<string, Overlay>();
  const list: FxNode[] = [];
  walk(doc, pageOf(doc, pageId).root, undefined, list);
  const on = new Set(list.map((x) => x.n.id));
  const inside = (n: StudioNode, t: string) => subtree(doc, t).includes(n.id);
  // only a trigger OUTSIDE its overlay opens it (one inside it, « Fermer », toggles it once it is open)
  for (const { n } of list) {
    const o = n.overlay;
    if (!o || !on.has(o.target) || o.target === n.id || doc.nodes[o.target]?.type === 'page' || inside(n, o.target)) continue;
    if (!out.has(o.target)) out.set(o.target, o);
  }
  return out;
}

/** does a published page need the « Voir plus » of a « Liste CMS »? */
export function hasCmsScript(doc: SiteDoc, pageId?: string): boolean {
  const list: FxNode[] = [];
  walk(doc, pageOf(doc, pageId).root, undefined, list);
  return list.some(({ n }) => n.cmsList && n.cmsList.more && n.cmsList.more !== 'none' && n.children?.some((c) => doc.nodes[c]?.cmsRole === 'more' && !doc.nodes[c]!.hidden));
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
  const ctx: Ctx = { editor: false, fx: 'publish', hold: new Set(), index: 0, data, pageId: page.id, pageProduct: pageProductOf(page, data), productUrl: productUrlFor(doc, data), ov: overlaysOf(doc, page.id), show: {}, ...cmsCtx(doc, data), prefix: '' };
  ctx.item = pageItemCtx(doc, page, ctx);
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
  /** the site's id (its forms send their entries with it) */
  site?: string;
  /** a « Page de collection »: its item (id or slug) */
  item?: string;
  /** a language of the site (its pages under /<code>/…) */
  locale?: string;
  /** a published page: the line that counts a visit (when it has no connector, which counts it itself) */
  visits?: boolean;
}
/** og:locale from a language code */
const ogLocale = (l: string): string => (l === 'fr' ? 'fr_FR' : l === 'en' ? 'en_US' : l.replace('-', '_'));
/** The <head> a page carries: its title, description, canonical address, social cards (og:*, twitter:*), the site's
 *  icon and colour, and what search engines read (JSON-LD: her store, and her product on a product's page). */
export function headFor(doc0: SiteDoc, o: PageOpts): { lang: string; head: string } {
  const loc = o.locale && o.locale !== defaultLang(doc0) && doc0.locales?.some((l) => l.code === o.locale) ? o.locale : undefined;
  const doc = localize(doc0, loc);
  const seo = doc.seo ?? {};
  const tpl = seo.template && seo.template.includes('%s') ? seo.template : '';
  const named = (name: string) => (tpl ? tpl.replace(/%s/g, name) : `${name} · ${(o.title || '').trim() || 'Site'}`);
  const page = pageOf(doc, o.pageId);
  const data = o.data ?? null, f = data?.fiche ?? null;
  const prod = pageProductOf(page, data, o.product);
  const site = (o.title || '').trim() || 'Site';
  const fill = (s: string) => s.replace(/\{produit\}/g, prod?.name ?? '').replace(/\s+/g, ' ').trim();
  const m = page.meta ?? {};
  // a « Page de collection »: its title, description and image from the item's fields
  const ci = page.kind === 'cms' ? pageItemOf(doc, page, data, o.item) : undefined;
  const cv = ci ? (() => {
    const colls = allCollections(doc, data), vc = { currency: currencyOf(f), colls };
    const ic: ItemCtx = { coll: ci.coll, item: ci.item, order: [], url: () => undefined, vc };
    const sf = page.seo ?? {};
    const img = fieldOf(ci.coll, sf.image) ?? ci.coll.fields.find((x) => x.kind === 'image');
    const dsc = fieldOf(ci.coll, sf.description) ?? ci.coll.fields.find((x) => x.id !== 'title' && (x.kind === 'text' || x.kind === 'rich'));
    return { title: boundText(ic, sf.title && fieldOf(ci.coll, sf.title) ? sf.title : 'title')?.text ?? '', desc: dsc ? boundText(ic, dsc.id)?.text ?? '' : '', image: img ? boundSrc(ic, img.id) ?? '' : '' };
  })() : undefined;
  const title = cv ? named(cv.title || page.title) : m.title ? fill(m.title) : prod ? named(prod.name) : page.path === '/' ? site : named(page.title);
  const desc = ((cv ? cv.desc || m.description || '' : prod && !m.description ? prod.description : fill(m.description ?? '')) || seo.description || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  // her own address for search engines (« Référencement › Adresse principale »), else the site's
  const origin = seo.canonical && /^https:\/\/[a-z0-9.-]+$/.test(seo.canonical) ? seo.canonical : o.origin;
  const image = absolute(safeUrl(cv?.image || prod?.image || m.image || homePage(doc).meta?.image || seo.image, 'image'), origin);
  const lang = loc ?? m.lang ?? doc.site?.lang ?? 'fr';
  const path = o.path ?? (loc ? `/${loc}` : '') + page.path;
  const url = origin ? origin + path : undefined;
  const st = isObj(f?.store) ? (f!.store as Obj) : {};
  const out: string[] = [`<title>${esc(title)}</title>`];
  const meta = (k: string, v: string | undefined, by = 'name') => { if (v) out.push(`<meta ${by}="${k}" content="${esc(v)}">`); };
  meta('description', desc);
  if (m.noindex || o.noindex || seo.noindex) meta('robots', 'noindex');
  if (url) out.push(`<link rel="canonical" href="${esc(url)}">`);
  // its versions in the site's other languages (an ordinary page, an item's page)
  if (origin && doc.locales?.length && (isPlain(page) || page.kind === 'cms')) {
    const base = loc && path.startsWith(`/${loc}/`) ? path.slice(loc.length + 1) : path;
    for (const l of siteLangs(doc)) out.push(`<link rel="alternate" hreflang="${esc(l.code)}" href="${esc(origin + localePath(doc, l.code, base))}">`);
    out.push(`<link rel="alternate" hreflang="x-default" href="${esc(origin + base)}">`);
  }
  const icon = absolute(safeUrl(doc.site?.favicon, 'image'), origin);
  if (icon) out.push(`<link rel="icon" href="${esc(icon)}"><link rel="apple-touch-icon" href="${esc(icon)}">`);
  meta('theme-color', color(doc.site?.themeColor));
  meta('og:type', prod ? 'product' : cv ? 'article' : 'website', 'property');
  meta('og:site_name', site, 'property');
  meta('og:title', title, 'property');
  meta('og:description', desc, 'property');
  meta('og:url', url, 'property');
  meta('og:image', image, 'property');
  meta('og:locale', ogLocale(lang), 'property');
  meta('twitter:card', image ? 'summary_large_image' : 'summary');
  meta('twitter:title', title);
  meta('twitter:description', desc);
  meta('twitter:image', image);
  // what search engines read: her store; on a product's page, her product
  if (f || origin) {
    const num = whatsappNumber(f);
    const store: Obj = { '@context': 'https://schema.org', '@type': 'Store', name: (typeof st.name === 'string' && st.name.trim()) || site };
    if (origin) store.url = origin + '/';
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
  const r = render(doc, { pageId: page.id, data, product, site: o.site, path: o.path, item: o.item, locale: o.locale });
  const h = headFor(doc, o);
  const scripts = jehreScripts(doc, data?.slug, page.id);
  // « Aperçu »: the store read by the editor comes with the page, as her address's server does it
  const store = withStore && data?.fiche && scripts ? `<script>window.__JEHRE_STORE__=${json({ slug: data.slug, fiche: studioFiche(data.fiche) })};</script>` : '';
  const fx = (hasFxScript(doc, page.id) ? `<script>${FX_JS}</script>` : '') + (overlaysOf(doc, page.id).size ? `<script>${OV_JS}</script>` : '') + (hasWidgetScript(doc, page.id) ? `<script>${WIDGET_JS}</script>` : '') + (hasCmsScript(doc, page.id) ? `<script>${CMS_JS}</script>` : '');
  const track = o.tracking === false ? '' : trackingScripts(doc);
  return `<!doctype html><html lang="${h.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + h.head
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    + `<link rel="stylesheet" href="${esc(r.fonts)}"><style>${r.css}</style>${fx}${store}${scripts}${track}</head><body>${r.html}${o.visits && !scripts ? visitScript(data?.slug) : ''}</body></html>`;
}
/** her statistics: a published page without the connector says it was opened (the connector does it on the others) */
export function visitScript(slug: string | undefined): string {
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return '';
  return `<script>try{if(window.parent===window)navigator.sendBeacon('https://jehre.com/api/visit',JSON.stringify({slug:'${slug}',path:location.pathname}))}catch(e){}</script>`;
}

/** « Publier »: every page at once, { path: html } (what studio_publish takes: at most 40, each at most 2 Mo). Her
 *  ordinary pages first; then a page per published item of each « Page de collection » (/blog/<slug>/); then her
 *  product template, drawn once per product at /produits/<id>/ while the site stays within 40 pages, and always once
 *  at /produits/ (her first product; ?p=<id> gives another: the connector reads it, and her address sends an unknown
 *  /produits/<id>/ there, so a product added after publishing has its page too). Over 40, only /produits/ is
 *  published and her cards link to /produits/?p=<id>. What cannot be published is said, never dropped silently:
 *  `overflow` (the items of each collection left without their page), `tooBig` (a page over 2 Mo), `taken` (an
 *  item whose address is already a page's). `sitemap`: the published addresses search engines may read. */
export const MAX_PAGE_SIZE = 2_000_000;
export interface SiteBuild {
  pages: Record<string, string>; mode: 'none' | 'each' | 'one'; sitemap: string[];
  overflow: { coll: string; name: string; count: number }[]; tooBig: string[]; taken: string[];
  /** the pages of a language left out (40 pages at most) */
  langOverflow: { code: string; name: string; count: number }[];
}
export function renderSite(doc: SiteDoc, o0: { title: string; data?: StoreData | null; origin?: string; withStore?: boolean; site?: string }): SiteBuild {
  const o = { ...o0, visits: true };
  const data = o.data ?? null;
  const mode = productMode(doc, data);
  const pages: Record<string, string> = {};
  const tooBig: string[] = [], taken: string[] = [];
  const overflow = new Map<string, { coll: string; name: string; count: number }>();
  const put = (path: string, html: string): boolean => { if (html.length > MAX_PAGE_SIZE && path !== '/') { tooBig.push(path); return false; } pages[path] = html; return true; };
  const home = homePage(doc);
  pages['/'] = renderPage(doc, { ...o, pageId: home.id });
  if (pages['/']!.length > MAX_PAGE_SIZE) tooBig.push('/');
  for (const p of doc.pages) if (isPlain(p) && p.id !== home.id && Object.keys(pages).length < MAX_PAGES) put(p.path, renderPage(doc, { ...o, pageId: p.id }));
  const tpl = productTemplate(doc);
  // her items' pages, leaving room for her products' page
  const room = MAX_PAGES - (tpl ? 1 : 0);
  for (const ip of itemPages(doc)) {
    if (pages[ip.path]) { taken.push(ip.path); continue; }
    if (Object.keys(pages).length >= room) { const ov = overflow.get(ip.coll.id) ?? { coll: ip.coll.id, name: ip.coll.name, count: 0 }; ov.count++; overflow.set(ip.coll.id, ov); continue; }
    put(ip.path, renderPage(doc, { ...o, pageId: ip.page, item: ip.item.id, path: ip.path }));
  }
  // her other languages: each ordinary page, then each item's page, under /<code>/
  const langOverflow: { code: string; name: string; count: number }[] = [];
  for (const l of siteLangs(doc).filter((x) => !x.isDefault)) {
    const ld = localize(doc, l.code);
    const want: { path: string; opts: PageOpts }[] = [
      ...doc.pages.filter(isPlain).map((p) => ({ path: `/${l.code}${p.path}`, opts: { ...o, pageId: p.id, locale: l.code, path: `/${l.code}${p.path}` } })),
      ...itemPages(ld).map((ip) => ({ path: `/${l.code}${ip.path}`, opts: { ...o, pageId: ip.page, item: ip.item.id, locale: l.code, path: `/${l.code}${ip.path}` } })),
    ];
    let left = 0;
    for (const w of want) {
      if (pages[w.path]) { taken.push(w.path); continue; }
      if (Object.keys(pages).length >= room) { left++; continue; }
      put(w.path, renderPage(doc, w.opts));
    }
    if (left) langOverflow.push({ code: l.code, name: l.name, count: left });
  }
  if (tpl && Object.keys(pages).length < MAX_PAGES) {
    const list = productsOf(data?.fiche ?? null);
    put('/produits/', renderPage(doc, { ...o, pageId: tpl.id, product: list[0]?.id, path: '/produits/', noindex: mode === 'each' }));
    if (mode === 'each') for (const p of list) if (PATH_ID.test(p.id) && Object.keys(pages).length < MAX_PAGES) put(`/produits/${p.id}/`, renderPage(doc, { ...o, pageId: tpl.id, product: p.id, path: `/produits/${p.id}/` }));
  }
  const sitemap = doc.seo?.sitemap === false ? [] : Object.entries(pages).filter(([, html]) => !/<meta name="robots" content="noindex">/.test(html)).map(([k]) => k);
  return { pages, mode, sitemap, overflow: [...overflow.values()], tooBig, taken, langOverflow };
}
/** the sitemap of a published site (sitemaps.org), from its addresses */
export function sitemapXml(origin: string, paths: string[]): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + paths.map((p) => `<url><loc>${esc(origin + p)}</loc></url>`).join('\n') + (paths.length ? '\n' : '') + '</urlset>\n';
}

/** « Aperçu »: the page of an address of the site (a link followed in the preview); null: none. */
export function pageAt(doc: SiteDoc, address: string, o0: { title: string; data?: StoreData | null; withStore?: boolean; site?: string }): string | null {
  const o = { ...o0, tracking: false };
  let u: URL;
  try { u = new URL(address, 'https://site.invalid'); } catch { return null; }
  let path = u.pathname.endsWith('/') ? u.pathname : u.pathname + '/';
  // a language of the site: /en/… is that page in English
  const lm = /^\/([a-z]{2,3}(?:-[A-Z]{2})?)\//.exec(path);
  const loc = lm && doc.locales?.some((l) => l.code === lm[1]) && lm[1] !== defaultLang(doc) ? lm[1]! : undefined;
  if (loc) {
    const rest = path.slice(loc.length + 1);
    const pg = doc.pages.find((p) => isPlain(p) && p.path === rest);
    if (pg) return renderPage(doc, { ...o, pageId: pg.id, locale: loc, path });
    for (const t of cmsTemplates(doc)) {
      if (!rest.startsWith(t.path)) continue;
      const sl = /^([a-z0-9-]{1,80})\/$/.exec(rest.slice(t.path.length));
      const c = collectionOf(doc, t.coll, o.data ?? null);
      const it = sl && c?.items.find((x) => x.slug === sl[1]);
      if (it) return renderPage(doc, { ...o, pageId: t.id, item: it.id, path, locale: loc });
    }
    path = rest;
  }
  const tpl = productTemplate(doc);
  const m = /^\/produits\/(?:([A-Za-z0-9_-]{1,64})\/)?$/.exec(path);
  if (tpl && m) {
    const id = u.searchParams.get('p') || m[1];
    return renderPage(doc, { ...o, pageId: tpl.id, product: id || undefined, path });
  }
  const pg = doc.pages.find((p) => isPlain(p) && p.path === path);
  if (pg) return renderPage(doc, { ...o, pageId: pg.id });
  // an item's page: /blog/<slug>/
  for (const t of cmsTemplates(doc)) {
    if (!path.startsWith(t.path)) continue;
    const rest = /^([a-z0-9-]{1,80})\/$/.exec(path.slice(t.path.length));
    const c = collectionOf(doc, t.coll, o.data ?? null);
    const it = rest && c?.items.find((x) => x.slug === rest[1]);
    if (it) return renderPage(doc, { ...o, pageId: t.id, item: it.id, path });
  }
  return null;
}
