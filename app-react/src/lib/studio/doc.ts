/* Jehre Studio — the document of a site, and the pure functions that change it.

   A Studio site is ONE JSON document (studio_sites.doc), drawn by render.ts into clean HTML + CSS. Nothing here
   touches the page: every function takes a document and gives back a new one (the old one is never changed), so
   the undo history (history.ts) only keeps references.

   SiteDoc
     {
       version: 2,                     // the format; readDoc() upgrades an older one (migrate: 1 → 2)
       name?: string,                  // not used: the site's name lives in studio_sites.name
       pages: [ { id, path: '/', title: 'Accueil', root: '<id of its page node>' } ],   // only « Accueil » now
       nodes: { [id]: StudioNode },    // every node of every page, flat, by id
     }
     Version 1 also had `blocks: {}` (always empty): version 2 drops it. A Jehre block is not kept apart from the
     page: it is a subtree of ordinary nodes (see `block` and `role` below).

   StudioNode
     {
       id: 'n3k9x2',                   // short, stable, unique in the document; the class name is `n<id>`
                                       // (never with « tag », « meta », « promo » or « badge » in it: the store's
                                       // connector reads those words in class names)
       type: 'page' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'video' | 'embed' | 'icon',
       name: 'Titre',                  // shown in « Calques »
       children: ['…'],                // ids, in order (only containers: page, frame, stack, grid)
       style: { base: {…}, tablet?: {…}, phone?: {…} },
                                       // desktop first: `base` is the desktop (1200 px and up); `tablet`
                                       // (810–1199 px) and `phone` (under 810 px) only hold what CHANGES there.
                                       // A phone inherits the tablet's changes (as the media queries do).
       text?: string,                  // a text: plain text, line breaks kept
       tag?: 'h1'…'h6' | 'p'           // a text's tag; a container: 'div' | 'header' | 'section' | 'footer' | 'nav'
       src?: string, alt?: string,     // an image
       href?: string,                  // a link (any node)
       hidden?: boolean,               // hidden in the editor and in the page (the eye of « Calques »)
       locked?: boolean,               // cannot be selected on the canvas (the lock of « Calques »)
       video?: { autoplay?, loop?, muted?, controls? }   // a video (type 'video', its file in `src`): its switches
       embed?: { kind: 'youtube' | 'vimeo' | 'maps' | 'instagram' | 'tiktok' | 'spotify', url: string }
                                       // an embed (type 'embed'): what she pasted; embed.ts turns it into the
                                       // iframe's address (https, known hosts only) or into nothing
       icon?: string,                  // an icon (type 'icon'): a name of components/ui/icons.ts (Iconly)
       block?: JehreBlock,             // the root of a Jehre block (a container): what it shows of her store
       role?: JehreRole,               // a part of a Jehre block: which data-jeere-* it carries
     }

   Jehre blocks (« Insérer › Jehre »; blocks.ts makes them, jehre.ts reads the store, render.ts writes the markup).
   A block is ordinary nodes, styled like any other; its root has `block`, some of its parts a `role`. The published
   page carries the store's connector (connect/jeere-connect.js, and jeere-booking.js for the booking blocks) with
   data-store="<slug>", so prices, photos, stock and services stay live from her dashboard. The parts' contents in
   the document are what shows before her store is read (and what a site without a store shows).
     JehreBlock { kind, source?, category?, product?, limit?, promo?, message? }
       'products'     a grid; its child with role 'card' is drawn once per product (source 'all' | 'category',
                      `category`; `limit` 0 or none = all), [data-jeere-product="<id>"] on each card. Source 'all'
                      with no limit is a [data-catalog] grid: her new products come in by themselves.
       'product'      the root is the card of ONE product (`product`: its id in the fiche)
                      parts of a card: role 'photo' (an image: [data-jeere-photo]), 'name', 'price', 'desc' (texts),
                      'add' (a container, drawn as <button data-jeere-add>)
       'cart'         [data-jeere-checkout]: a link to her Jehre cart; a text with role 'count' ([data-jeere-count])
       'booking'      [data-jeere-booking]: the booking steps      'appointment'  [data-jeere-appointment]
       'services'     [data-jeere-services] (data-category = `category` when one is chosen)
       'hours'        a stack: role 'hours' ([data-jeere-hours]: its children show until her hours come in),
                      role 'address' ([data-jeere-address])
       'promo'        a banner; its texts with role 'promo' may write {remise} and {code} (`promo`: the code, one of
                      her active codes); without an active code the block is not published
       'reviews'      plain texts (her reviews copied in when she has some)
       'social'       [data-jeere-social]: her networks (Paramètres › Boutique)
       'whatsapp'     a button: a plain link to wa.me/<her number> (`message`: the first words). Never a round
                      floating button.

   Style (every key optional; see render.ts for the CSS each one gives)
     position: 'relative' | 'absolute' | 'fixed' | 'sticky', top, left, right, bottom (px)
     widthMode / heightMode: 'fixed' (px) | 'relative' (%) | 'fill' | 'fit'; width, height; minW, maxW, minH, maxH
     layout: 'none' | 'stack' | 'grid' (a frame is 'none': its children are placed freely, in absolute)
     direction: 'row' | 'column', distribute: 'start' | 'center' | 'end' | 'between' | 'around',
     align: 'start' | 'center' | 'end' | 'stretch', wrap, gap, columns (grid), padT, padR, padB, padL
     fill (#hex), bgImage (url), bgSize: 'cover' | 'contain'
     radius, borderWidth, borderColor, borderStyle: 'solid' | 'dashed', shadowX, shadowY, shadowBlur, shadowColor
     opacity (0–100), visible (false = not shown at this size), clip (overflow hidden)
     font (id of fonts.ts), weight, size, letter (px), line (×), textAlign, color, fit ('cover' | 'contain' | 'fill', images)
     aspect (width ÷ height: 1, 0.8…; with a height that fits, the height follows the width — a product's photo)
*/

export type NodeType = 'page' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'video' | 'embed' | 'icon';
export type EmbedKind = 'youtube' | 'vimeo' | 'maps' | 'instagram' | 'tiktok' | 'spotify';
export type JehreKind = 'products' | 'product' | 'cart' | 'booking' | 'appointment' | 'services' | 'hours' | 'promo' | 'reviews' | 'social' | 'whatsapp';
export type JehreRole = 'card' | 'photo' | 'name' | 'price' | 'desc' | 'add' | 'count' | 'hours' | 'address' | 'promo';
export interface JehreBlock {
  kind: JehreKind;
  source?: 'all' | 'category';
  category?: string;
  product?: string;
  limit?: number;
  promo?: string;
  message?: string;
}
export interface VideoOptions { autoplay?: boolean; loop?: boolean; muted?: boolean; controls?: boolean }
export type Breakpoint = 'base' | 'tablet' | 'phone';
export const BREAKPOINTS: { id: Breakpoint; label: string; width: number; query: string }[] = [
  { id: 'base', label: 'Ordinateur', width: 1200, query: '' },
  { id: 'tablet', label: 'Tablette', width: 810, query: '(max-width: 1199px)' },
  { id: 'phone', label: 'Téléphone', width: 390, query: '(max-width: 809px)' },
];

export type SizeMode = 'fixed' | 'relative' | 'fill' | 'fit';
export interface Style {
  position?: 'relative' | 'absolute' | 'fixed' | 'sticky';
  top?: number; left?: number; right?: number; bottom?: number;
  widthMode?: SizeMode; width?: number; heightMode?: SizeMode; height?: number;
  minW?: number; maxW?: number; minH?: number; maxH?: number;
  layout?: 'none' | 'stack' | 'grid';
  direction?: 'row' | 'column';
  distribute?: 'start' | 'center' | 'end' | 'between' | 'around';
  align?: 'start' | 'center' | 'end' | 'stretch';
  wrap?: boolean; gap?: number; columns?: number;
  padT?: number; padR?: number; padB?: number; padL?: number;
  fill?: string; bgImage?: string; bgSize?: 'cover' | 'contain';
  radius?: number;
  borderWidth?: number; borderColor?: string; borderStyle?: 'solid' | 'dashed';
  shadowX?: number; shadowY?: number; shadowBlur?: number; shadowColor?: string;
  opacity?: number; visible?: boolean; clip?: boolean;
  font?: string; weight?: number; size?: number; letter?: number; line?: number;
  textAlign?: 'left' | 'center' | 'right' | 'justify'; color?: string;
  fit?: 'cover' | 'contain' | 'fill';
  aspect?: number;
}
export type StyleKey = keyof Style;
export interface NodeStyle { base: Style; tablet?: Style; phone?: Style }

export type TextTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p';
export type BoxTag = 'div' | 'header' | 'section' | 'footer' | 'nav' | 'main';
export interface StudioNode {
  id: string;
  type: NodeType;
  name: string;
  children?: string[];
  style: NodeStyle;
  text?: string;
  tag?: TextTag | BoxTag;
  src?: string;
  alt?: string;
  href?: string;
  hidden?: boolean;
  locked?: boolean;
  video?: VideoOptions;
  embed?: { kind: EmbedKind; url: string };
  icon?: string;
  block?: JehreBlock;
  role?: JehreRole;
}
export interface SitePage { id: string; path: string; title: string; root: string }
export const DOC_VERSION = 2;
export interface SiteDoc {
  version: 2;
  pages: SitePage[];
  nodes: Record<string, StudioNode>;
}

export const CONTAINERS: NodeType[] = ['page', 'frame', 'stack', 'grid'];
export const isContainer = (n: StudioNode | undefined): boolean => !!n && CONTAINERS.includes(n.type);
export const TYPE_LABEL: Record<NodeType, string> = { page: 'Page', frame: 'Cadre', stack: 'Stack', grid: 'Grille', text: 'Texte', image: 'Image', rect: 'Rectangle', video: 'Vidéo', embed: 'Intégration', icon: 'Icône' };
export const EMBED_LABEL: Record<EmbedKind, string> = { youtube: 'YouTube', vimeo: 'Vimeo', maps: 'Google Maps', instagram: 'Instagram', tiktok: 'TikTok', spotify: 'Spotify' };
export const JEHRE_LABEL: Record<JehreKind, string> = {
  products: 'Grille de produits', product: 'Produit', cart: 'Panier', booking: 'Réservation', appointment: 'Mon rendez-vous', services: 'Prestations',
  hours: 'Horaires et adresse', promo: 'Code promo', reviews: 'Avis', social: 'Réseaux sociaux', whatsapp: 'Bouton WhatsApp',
};
/** The block a node belongs to (itself or its nearest ancestor with `block`). */
export function blockOf(doc: SiteDoc, id: string): StudioNode | undefined {
  const ids = pathTo(doc, id);
  for (let i = ids.length - 1; i >= 0; i--) { const n = doc.nodes[ids[i]!]; if (n?.block) return n; }
  return undefined;
}

/* ------------------------------------------------------------------ ids */
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** words the store's connector looks for in class names (cards: tags, badges, promos, meta lines) */
const READ_BY_CONNECTOR = /tag|meta|promo|badge|logo|icon|brand|cat|avatar/;
export function newId(taken: Record<string, unknown> = {}): string {
  for (;;) {
    let s = '';
    for (let i = 0; i < 6; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    if (!taken[s] && !READ_BY_CONNECTOR.test('n' + s)) return s;
  }
}

/* ------------------------------------------------------------------ reading */
export const pageRoot = (doc: SiteDoc, pageId?: string): StudioNode => {
  const p = doc.pages.find((x) => x.id === pageId) ?? doc.pages[0]!;
  return doc.nodes[p.root]!;
};
export function parentOf(doc: SiteDoc, id: string): StudioNode | undefined {
  for (const n of Object.values(doc.nodes)) if (n.children?.includes(id)) return n;
  return undefined;
}
/** the ids from the page down to this node (the page first) */
export function pathTo(doc: SiteDoc, id: string): string[] {
  const out: string[] = [];
  let cur: string | undefined = id;
  while (cur) { out.unshift(cur); cur = parentOf(doc, cur)?.id; }
  return out;
}
export function isInside(doc: SiteDoc, id: string, ancestor: string): boolean {
  return pathTo(doc, id).includes(ancestor);
}
/** every node under `id` (itself included), depth first */
export function subtree(doc: SiteDoc, id: string): string[] {
  const n = doc.nodes[id]; if (!n) return [];
  return [id, ...(n.children ?? []).flatMap((c) => subtree(doc, c))];
}
/** The style a node has at a size: the desktop's, then the tablet's changes, then the phone's. */
export function resolveStyle(n: StudioNode, bp: Breakpoint): Style {
  if (bp === 'base') return { ...n.style.base };
  if (bp === 'tablet') return { ...n.style.base, ...n.style.tablet };
  return { ...n.style.base, ...n.style.tablet, ...n.style.phone };
}
/** Is this value changed at this size (a tablet or phone override)? */
export const isOverride = (n: StudioNode, bp: Breakpoint, key: StyleKey): boolean => bp !== 'base' && n.style[bp] !== undefined && key in (n.style[bp] as Style);

/* ------------------------------------------------------------------ writing (every function returns a new document) */
const withNodes = (doc: SiteDoc, nodes: Record<string, StudioNode>): SiteDoc => ({ ...doc, nodes });

export function updateNode(doc: SiteDoc, id: string, patch: Partial<Omit<StudioNode, 'id' | 'type' | 'children' | 'style'>>): SiteDoc {
  const n = doc.nodes[id]; if (!n) return doc;
  const next = { ...n, ...patch };
  (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => { if (patch[k] === undefined) delete next[k]; });
  return withNodes(doc, { ...doc.nodes, [id]: next });
}

/** Sets style values at a size. `undefined` removes a value (at desktop: back to the default; at tablet or phone:
 *  the override goes, the bigger size's value comes back). */
export function setStyle(doc: SiteDoc, ids: string[], bp: Breakpoint, patch: Style): SiteDoc {
  const nodes = { ...doc.nodes };
  for (const id of ids) {
    const n = nodes[id]; if (!n) continue;
    const cur: Style = { ...(n.style[bp] ?? {}) };
    (Object.keys(patch) as StyleKey[]).forEach((k) => {
      const v = patch[k];
      if (v === undefined) delete cur[k];
      else (cur as Record<string, unknown>)[k] = v;
    });
    const style: NodeStyle = { ...n.style, [bp]: cur };
    if (bp !== 'base' && !Object.keys(cur).length) delete style[bp];
    nodes[id] = { ...n, style };
  }
  return withNodes(doc, nodes);
}
/** « Réinitialiser »: every override of this size, or only these keys, goes. */
export function resetStyle(doc: SiteDoc, ids: string[], bp: Exclude<Breakpoint, 'base'>, keys?: StyleKey[]): SiteDoc {
  if (keys) return setStyle(doc, ids, bp, Object.fromEntries(keys.map((k) => [k, undefined])) as Style);
  const nodes = { ...doc.nodes };
  for (const id of ids) { const n = nodes[id]; if (!n) continue; const style = { ...n.style }; delete style[bp]; nodes[id] = { ...n, style }; }
  return withNodes(doc, nodes);
}

/** Puts a node (already in doc.nodes) into `parent` at `index` (the end when omitted). */
function place(nodes: Record<string, StudioNode>, parent: string, child: string, index?: number): void {
  const p = nodes[parent]!;
  const kids = [...(p.children ?? [])];
  kids.splice(index === undefined || index < 0 || index > kids.length ? kids.length : index, 0, child);
  nodes[parent] = { ...p, children: kids };
}
function unplace(nodes: Record<string, StudioNode>, child: string): void {
  for (const n of Object.values(nodes)) if (n.children?.includes(child)) nodes[n.id] = { ...n, children: n.children.filter((c) => c !== child) };
}

/** Inserts new nodes (a node and its descendants, `root` first) into `parent`. */
export function insertNodes(doc: SiteDoc, parent: string, made: StudioNode[], index?: number): SiteDoc {
  if (!isContainer(doc.nodes[parent]) || !made.length) return doc;
  const nodes = { ...doc.nodes };
  made.forEach((n) => { nodes[n.id] = n; });
  place(nodes, parent, made[0]!.id, index);
  return withNodes(doc, nodes);
}

/** Moves a node into `parent` at `index` (counted in the parent's children WITHOUT the node). A page, or a move
 *  into itself or one of its descendants, is refused. */
export function moveNode(doc: SiteDoc, id: string, parent: string, index?: number): SiteDoc {
  const n = doc.nodes[id];
  if (!n || n.type === 'page' || !isContainer(doc.nodes[parent]) || isInside(doc, parent, id)) return doc;
  const nodes = { ...doc.nodes };
  unplace(nodes, id);
  place(nodes, parent, id, index);
  return withNodes(doc, nodes);
}

export function removeNodes(doc: SiteDoc, ids: string[]): SiteDoc {
  const nodes = { ...doc.nodes };
  for (const id of ids) {
    if (!nodes[id] || nodes[id]!.type === 'page') continue;
    unplace(nodes, id);
    for (const s of subtree({ ...doc, nodes }, id)) delete nodes[s];
  }
  return withNodes(doc, nodes);
}

/** A deep copy of a node and its descendants, with new ids: `[copy of root, …descendants]`. */
export function cloneTree(doc: SiteDoc, id: string, taken: Record<string, unknown> = doc.nodes): StudioNode[] {
  const out: StudioNode[] = [];
  const used: Record<string, unknown> = { ...taken };
  const copy = (src: string): string => {
    const n = doc.nodes[src]!;
    const nid = newId(used); used[nid] = true;
    const c: StudioNode = JSON.parse(JSON.stringify(n));
    c.id = nid;
    out.push(c);
    if (n.children) c.children = n.children.map(copy);
    return nid;
  };
  copy(id);
  return out;
}

/** Ctrl D: each node is copied just after itself; the copies are returned for the selection. */
export function duplicateNodes(doc: SiteDoc, ids: string[]): { doc: SiteDoc; ids: string[] } {
  let d = doc; const made: string[] = [];
  for (const id of ids) {
    const p = parentOf(d, id); if (!p) continue;
    const copy = cloneTree(d, id);
    const first = copy[0]!;
    // an element placed freely is offset a little, so the copy is seen
    const b = first.style.base;
    if (b.position === 'absolute') first.style = { ...first.style, base: { ...b, left: (b.left ?? 0) + 16, top: (b.top ?? 0) + 16 } };
    d = insertNodes(d, p.id, copy, p.children!.indexOf(id) + 1);
    made.push(first.id);
  }
  return { doc: d, ids: made };
}

/** Ctrl G: a stack around the selection (siblings), at the place of the first one. */
export function wrapInStack(doc: SiteDoc, ids: string[]): { doc: SiteDoc; id: string | null } {
  const first = ids[0]; if (!first) return { doc, id: null };
  const p = parentOf(doc, first); if (!p) return { doc, id: null };
  const same = ids.filter((i) => p.children!.includes(i)).sort((a, b) => p.children!.indexOf(a) - p.children!.indexOf(b));
  const at = p.children!.indexOf(same[0]!);
  const stack = makeNode('stack', doc.nodes);
  stack.style.base = { ...stack.style.base, widthMode: 'fit', heightMode: 'fit', padT: 0, padR: 0, padB: 0, padL: 0 };
  // the stack takes the place of the first one when it was placed freely
  const fb = doc.nodes[same[0]!]!.style.base;
  if (fb.position === 'absolute') stack.style.base = { ...stack.style.base, position: 'absolute', left: fb.left ?? 0, top: fb.top ?? 0 };
  let d = insertNodes(doc, p.id, [stack], at);
  for (const id of same) {
    d = moveNode(d, id, stack.id);
    const n = d.nodes[id]!;
    if (n.style.base.position === 'absolute') d = setStyle(d, [id], 'base', { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined });
  }
  return { doc: d, id: stack.id };
}

/** ] and [: one step forward or back among its siblings (later in the list = drawn on top). */
export function reorder(doc: SiteDoc, id: string, by: number): SiteDoc {
  const p = parentOf(doc, id); if (!p) return doc;
  const i = p.children!.indexOf(id), j = Math.max(0, Math.min(p.children!.length - 1, i + by));
  if (i === j) return doc;
  return moveNode(doc, id, p.id, j);
}

/* ------------------------------------------------------------------ new nodes */
const NAMES: Record<NodeType, string> = { page: 'Accueil', frame: 'Cadre', stack: 'Stack', grid: 'Grille', text: 'Texte', image: 'Image', rect: 'Rectangle', video: 'Vidéo', embed: 'Intégration', icon: 'Icône' };
export function makeNode(type: NodeType, taken: Record<string, unknown> = {}, over: Partial<StudioNode> = {}): StudioNode {
  const id = newId(taken);
  const base: Record<NodeType, Style> = {
    page: { layout: 'stack', direction: 'column', align: 'stretch', widthMode: 'fill', heightMode: 'fit', fill: '#FFFFFF', font: 'poppins', color: '#111111', size: 16, line: 1.5 },
    frame: { layout: 'none', widthMode: 'fixed', width: 240, heightMode: 'fixed', height: 160, fill: '#EBEBEB', radius: 0 },
    stack: { layout: 'stack', direction: 'column', distribute: 'start', align: 'start', gap: 16, widthMode: 'fill', heightMode: 'fit', padT: 24, padR: 24, padB: 24, padL: 24 },
    grid: { layout: 'grid', columns: 3, gap: 16, widthMode: 'fill', heightMode: 'fit', padT: 24, padR: 24, padB: 24, padL: 24 },
    text: { widthMode: 'fit', heightMode: 'fit', size: 16 },
    image: { widthMode: 'fixed', width: 320, heightMode: 'fixed', height: 220, fit: 'cover', radius: 0 },
    rect: { widthMode: 'fixed', width: 120, heightMode: 'fixed', height: 120, fill: '#D9D9D9' },
    video: { widthMode: 'fixed', width: 480, heightMode: 'fixed', height: 270, fit: 'cover', fill: '#111111' },
    embed: { widthMode: 'fixed', width: 560, heightMode: 'fixed', height: 315 },
    icon: { widthMode: 'fixed', width: 32, heightMode: 'fixed', height: 32, color: '#111111' },
  };
  const n: StudioNode = { id, type, name: NAMES[type], style: { base: base[type] } };
  if (isContainer(n)) n.children = [];
  if (type === 'text') { n.text = 'Votre texte'; n.tag = 'p'; }
  if (type === 'image') { n.src = ''; n.alt = ''; }
  if (type === 'frame' || type === 'stack' || type === 'grid') n.tag = 'div';
  return { ...n, ...over, id };
}

/* ------------------------------------------------------------------ new documents */
export function blankDoc(): SiteDoc {
  const page = makeNode('page');
  return { version: 2, pages: [{ id: 'accueil', path: '/', title: 'Accueil', root: page.id }], nodes: { [page.id]: page } };
}

/** « Départ »: a small, clean beginning: the store's name in a header, a hero, a section, a footer. */
export function startDoc(storeName: string): SiteDoc {
  const doc = blankDoc();
  const nodes = doc.nodes;
  const add = (parent: string, type: NodeType, over: Partial<StudioNode>, style: Style = {}): string => {
    const n = makeNode(type, nodes, over);
    n.style = { base: { ...n.style.base, ...style } };
    nodes[n.id] = n;
    place(nodes, parent, n.id);
    return n.id;
  };
  const root = doc.pages[0]!.root;
  const name = storeName.trim() || 'Ma boutique';
  const header = add(root, 'stack', { name: 'En-tête', tag: 'header' }, { direction: 'row', distribute: 'between', align: 'center', padT: 20, padB: 20, padL: 40, padR: 40 });
  add(header, 'text', { name: 'Nom', text: name, tag: 'p' }, { size: 20, weight: 600 });
  add(header, 'text', { name: 'Contact', text: 'Contact', tag: 'p', href: '#contact' }, { size: 15, weight: 500 });
  const hero = add(root, 'stack', { name: 'Bannière', tag: 'section' }, { align: 'center', gap: 20, padT: 120, padB: 120, padL: 40, padR: 40, fill: '#F5F5F3' });
  add(hero, 'text', { name: 'Titre', text: name, tag: 'h1' }, { size: 64, weight: 600, line: 1.1, textAlign: 'center', letter: -1 });
  add(hero, 'text', { name: 'Sous-titre', text: 'Une phrase qui dit ce que vous faites.', tag: 'p' }, { size: 18, textAlign: 'center', color: '#5E5E5E' });
  const sec = add(root, 'stack', { name: 'Section', tag: 'section' }, { gap: 16, padT: 96, padB: 96, padL: 40, padR: 40 });
  add(sec, 'text', { name: 'Titre de section', text: 'À propos', tag: 'h2' }, { size: 36, weight: 600, line: 1.2 });
  add(sec, 'text', { name: 'Texte', text: 'Racontez votre histoire en quelques lignes.', tag: 'p' }, { size: 16, color: '#3D3D3D', widthMode: 'fill', maxW: 640 });
  const foot = add(root, 'stack', { name: 'Pied de page', tag: 'footer' }, { direction: 'row', distribute: 'between', align: 'center', padT: 32, padB: 32, padL: 40, padR: 40, fill: '#111111', color: '#FFFFFF' });
  add(foot, 'text', { name: 'Copyright', text: `© ${name}`, tag: 'p' }, { size: 14 });
  add(foot, 'text', { name: 'Contact', text: 'Nous écrire', tag: 'p' }, { size: 14 });
  // the phone: tighter margins, a smaller title
  const n = (id: string) => nodes[id]!;
  for (const id of [header, hero, sec, foot]) n(id).style.phone = { padL: 20, padR: 20 };
  n(hero).style.phone = { padL: 20, padR: 20, padT: 72, padB: 72 };
  const title = n(hero).children![0]!;
  n(title).style.tablet = { size: 52 };
  n(title).style.phone = { size: 38 };
  n(foot).style.phone = { padL: 20, padR: 20, direction: 'column', align: 'start', gap: 8 };
  return doc;
}

/** A document read from the base: anything that is not a Studio document becomes an empty page. */
export function readDoc(v: unknown): SiteDoc {
  const d = v as { version?: number; pages?: SitePage[]; nodes?: Record<string, StudioNode> } | null;
  if (!d || !Array.isArray(d.pages) || !d.pages.length || !d.nodes || !d.nodes[d.pages[0]!.root]) return blankDoc();
  if (d.version === 1) return migrate1(d as { pages: SitePage[]; nodes: Record<string, StudioNode> });
  if (d.version === DOC_VERSION) return { version: 2, pages: d.pages, nodes: d.nodes };
  return blankDoc();
}
/** Version 1 → 2: the nodes are the same; the empty `blocks` goes. */
export function migrate1(d: { pages: SitePage[]; nodes: Record<string, StudioNode> }): SiteDoc {
  return { version: 2, pages: d.pages, nodes: d.nodes };
}
