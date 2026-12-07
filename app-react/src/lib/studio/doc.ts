/* Jehre Studio — the document of a site, and the pure functions that change it.

   A Studio site is ONE JSON document (studio_sites.doc), drawn by render.ts into clean HTML + CSS. Nothing here
   touches the page: every function takes a document and gives back a new one (the old one is never changed), so
   the undo history (history.ts) only keeps references.

   SiteDoc
     {
       version: 8,                     // the format; readDoc() upgrades an older one (1 → 2 → … → 7 → 8)
       name?: string,                  // not used: the site's name lives in studio_sites.name
       pages: SitePage[],              // in the order of « Pages »; exactly one has the path '/' (the home page)
       nodes: { [id]: StudioNode },    // every node of every page, flat, by id
       shared?: { top: string[], bottom: string[] },
                                       // « Sur toutes les pages »: nodes kept ONCE (in `nodes`) and shown on every
                                       // page: `top` before a page's own content, `bottom` after it. Every page's
                                       // root lists them among its children, in that order (normalizeShared keeps it
                                       // so): edited on one page, changed everywhere. Only a direct child of a page.
       site?: { favicon?, themeColor?, lang? }       // « Réglages du site »: the tab's icon (an image's address),
                                       // the colour of a phone's bar, the language of every page ('fr' by default)
       components?: { [id]: { id, name, page } },    // « Ressources › Composants » (version 4): see Components below
       textStyles?: TextStyle[],       // « Ressources › Styles de texte » (version 4)
       colors?: ColorToken[],          // « Ressources › Couleurs » (version 4)
       code?: SiteCode,                // « Réglages du site › Code personnalisé » (version 4): see Code below
       media?: MediaAsset[],           // « Ressources › Médias » (version 5): the images, videos and files sent for
                                       // the site { id, url, kind: 'image' | 'video' | 'file', name, size? (bytes) }
       cms?: Collection[],             // « CMS » (version 7): her collections and their items (cms.ts), kept in the
                                       // document; published, a page holds what it shows (the base is never read
                                       // for them: only published pages are public)
       redirects?: Redirect[],         // « Réglages du site › Redirections » (version 8, redirects.ts): { id, from, to,
                                       // code: 301 | 302 }; `from` may end with * (/blog/* → /journal/*); served by her
                                       // address (the vitrine route) for a Studio site only
       seo?: SiteSeo,                  // « Référencement » (version 8): { template?: '%s — Awa' (a page's title; %s: its
                                       // name), description?, image? (the defaults), noindex? (the whole site), sitemap?
                                       // (false: none), canonical? (an https origin: the address search engines keep) }
       social?: SocialLink[],          // « Réseaux » (version 8): her networks by default (the « Réseaux sociaux » block)
       forms?: { mail?: boolean; wa?: boolean },   // « Formulaires » (version 8): a new form's default destination
       locales?: Locale[],             // « Langues » (version 8, i18n.ts): the languages besides the default one (site.lang,
                                       // 'fr' by default) { code: 'en' | 'wo' | …, name: 'English' }; each published
                                       // under /<code>/… (her product pages stay in the default language)
       tr?: Record<string, LocaleTr>,  // the translations, by language: { nodes?: { [node id]: text }, rich?: { [node id]:
                                       // RichBlock[] }, cms?: { ['<coll>/<item>/<field>']: text }, pages?: { [page id]:
                                       // { title?, description? } } }. What is not translated shows the default text.
       guides?: { x: number[], y: number[] }   // the rulers' guides (still version 8: an optional part, a document
                                       // without it simply has none): x in canvas pixels from the computer size's left
                                       // edge, y from the top; kept with the site, so they survive a reload and are
                                       // the same for everyone on the site. Never published.
     }
     SitePage
       { id, path: '/' | '/a-propos/' …, title: 'Accueil', root: '<id of its page node>',
         kind?: 'product' | 'cms',     // 'product': her products' page: ONE template (path '/produits/'), drawn once
                                       // per product of her store when published (render.ts renderSite); 'cms': the
                                       // « Page de collection » of `coll`: drawn once per published item, at
                                       // path + <item slug>/ (path '/blog/' gives /blog/:slug)
         coll?: string, seo?: { title?, description?, image? }   // (a 'cms' page) its collection, the fields of its <head>
         preview?: string,             // a template: the product shown in the canvas (its id in the fiche)
         meta?: { title?, description?, image?, noindex?, lang? } }     // « Réglages de la page » (its <head>)
       A path is lowercase letters, figures and hyphens between slashes, with a final slash (the base checks the
       same: ^/([a-z0-9-]+/)*$), unique, never under /panier, /paiement, /confirmation, /catalogue.csv (her
       address's cart and payment) nor /produits (her products' pages): checkPath.
     Version 1 also had `blocks: {}` (always empty): version 2 dropped it. Version 3 adds `shared`, `site`, the
     pages' `kind`, `preview` and `meta`, and the nodes' `anchor`: a version 2 document is a version 3 one without
     them. Version 4 adds the effects (in the styles), `components`, `textStyles`, `colors`, `code`, and the nodes'
     `instance`, `master`, `over` and `textStyle`: a version 3 document is a version 4 one without them.
     Version 5 adds the vectors (type 'vector'), the rich text (`rich`), `aria`, `newTab`, `overlay`, `media`, the
     containers' tags article / button / a, and new style keys (below, « version 5 »): a version 4 document is a
     version 5 one without them (its `fill`, `bgImage`, `border*`, `shadow*`, `radius`, `clip` keep working).
     Version 6 adds the interactive blocks (`widget` on their root, `part` on their parts: widgets.ts) and two embeds
     (Calendly, an iframe of a known host): a version 5 document is a version 6 one without them.
     Version 7 adds the CMS (`cms`, the pages of kind 'cms', the nodes' `cmsList`, `cmsRole` and `bind`): a version 6
     document is a version 7 one without them.
     Version 8 adds the site's settings (`redirects`, `seo`, `social`, `forms`), its languages (`locales`, `tr`, the
     block 'langs') and lets site.lang / meta.lang be any language code: a version 7 document is a version 8 one
     without them.
     A Jehre block is not kept apart from the page: it is a subtree of ordinary nodes (`block` and `role`).

   StudioNode
     {
       id: 'n3k9x2',                   // short, stable, unique in the document; the class name is `n<id>`
                                       // (never with « tag », « meta », « promo » or « badge » in it: the store's
                                       // connector reads those words in class names)
       type: 'page' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'video' | 'embed' | 'icon' | 'vector',
       name: 'Titre',                  // shown in « Calques »
       children: ['…'],                // ids, in order (only containers: page, frame, stack, grid)
       style: { base: {…}, tablet?: {…}, phone?: {…} },
                                       // desktop first: `base` is the desktop (1200 px and up); `tablet`
                                       // (810–1199 px) and `phone` (under 810 px) only hold what CHANGES there.
                                       // A phone inherits the tablet's changes (as the media queries do).
       text?: string,                  // a text: plain text, line breaks kept (with `rich`: its words, for search and
                                       // the panels)
       rich?: RichBlock[],             // a text with marks (rich.ts): blocks { k: 'p' | 'li' | 'quote', list?: 'ul' |
                                       // 'ol', s: spans { t, b?, i?, u?, s?, href? } }: plain data, drawn escaped
       vector?: VectorData,            // a vector (type 'vector', vector.ts): { kind: 'oval' | 'polygon' | 'star' |
                                       // 'path', sides?, points?, depth? (inner radius %), pts? (a path's points, in
                                       // a 0–100 box: { x, y, ix?, iy?, ox?, oy? } — its Bézier handles), closed? }
       aria?: string,                  // « Accessibilité »: its aria-label
       newTab?: boolean,               // its link opens in a new tab
       overlay?: Overlay,              // « Superpositions »: on click (or hover) it opens `target` (a node of the
                                       // page: a panel, a menu, a modal) { trigger, target, kind?: 'modal' | 'panel' |
                                       // 'menu', anim?: 'fade' | 'slide' | 'scale', dim?, outside? (closes on a click
                                       // outside; Échap always) }: drawn with the browser's popover, one tiny script
       tag?: 'h1'…'h6' | 'p'           // a text's tag; a container: 'div' | 'header' | 'section' | 'footer' | 'nav' |
                                       // 'main' | 'article' | 'button' | 'a' (a: only with a link)
       src?: string, alt?: string,     // an image
       href?: string,                  // a link (any node): an address (https://…, mailto:, tel:, #ancre), or a page
                                       // of the site by its id, 'page:<id>' or 'page:<id>#<ancre>' (it follows the
                                       // page when its address changes; render.ts writes the path)
       anchor?: string,                // « Ancre » ([a-z0-9-]): the element's id, where a link to a section scrolls
       hidden?: boolean,               // hidden in the editor and in the page (the eye of « Calques »)
       locked?: boolean,               // cannot be selected on the canvas (the lock of « Calques »)
       video?: { autoplay?, loop?, muted?, controls? }   // a video (type 'video', its file in `src`): its switches
       embed?: { kind: 'youtube' | 'vimeo' | 'maps' | 'instagram' | 'tiktok' | 'spotify', url: string }
                                       // an embed (type 'embed'): what she pasted; embed.ts turns it into the
                                       // iframe's address (https, known hosts only) or into nothing
       icon?: string,                  // an icon (type 'icon'): a name of components/ui/icons.ts (Iconly)
       block?: JehreBlock,             // the root of a Jehre block (a container): what it shows of her store
       widget?: Widget,                // the root of an interactive block (version 6, widgets.ts): a form, tabs, an
                                       // accordion, a carousel, a counter (a text), social links
       part?: WidgetPart,              // a part of an interactive block (its tabs, panels, slides, questions…)
       cmsList?: CmsList,              // the root of a « Liste CMS » (version 7, cms.ts): its child with cmsRole 'item'
                                       // is drawn once per item; 'empty' shows when there is none; 'more' is its
                                       // « Voir plus » or its page numbers
       cmsRole?: 'item' | 'empty' | 'more',
       bind?: { text?, src?, href? },  // its words, its picture, its link come from a field of the item drawn (a list's
                                       // item, or the item of a « Page de collection »): a field id, 'prev:<id>' /
                                       // 'next:<id>' (the item before / after), href also '@page' (the item's page)
       role?: JehreRole,               // a part of a Jehre block: which data-jeere-* it carries
       textStyle?: string,             // a text style of « Ressources » (its id): class ts-<id>; her own values win
       instance?: { of, variant? },    // the root of an instance of a component (`of`: its id); variant 'hover':
                                       // shown in its « Survol » look all the time
       master?: string,                // a node of an instance: the node of the component's primary it copies
       over?: { text?, src?, alt?, href?, hidden? }  // what this instance changes (« remplacements »)
     }

   Components (« Créer un composant », Ctrl Alt K). The PRIMARY is a subtree kept once in `nodes`, under its own page
   node (components[id].page, a node of type 'page' that no page lists: the canvas edits it like a page, pageOf
   'comp:<id>'). An INSTANCE is a materialized copy on a page: every node carries `master` (the primary's node it
   copies), its root `instance`. assets.ts syncComponents() redraws every instance from its primary after a change of
   the primary, keeping per instance: the root's place and size (position, top, left, right, bottom, widthMode,
   width, heightMode, height, min / max, visible), and `over` (texts, images, links, visibility). Inside an instance
   nothing is added, moved, deleted (hidden instead) or restyled: updateNode / setStyle / insertNodes / moveNode
   refuse it here, so an instance never drifts from its primary. « Détacher »: the nodes lose instance / master /
   over and become ordinary. Variants: « Défaut »; « Survol » is the primary root's hover effect (Style.hover);
   « Téléphone » is the primary's phone size (the breakpoints). An instance is never put inside a primary.

   Reusable styles. TextStyle { id, name, font?, weight?, size?, line?, letter?, color?, tablet?: { size?, line?,
   letter? }, phone?: { … } }: drawn as a class .ts-<id> (and its media queries) before the nodes' own rules, so
   changing the style changes every text that uses it, and a value set on the text itself still wins (« Détacher le
   style » copies the style's values into the text). ColorToken { id, name, value: '#hex' }: a colour field holds
   'token:<id>'; the page carries :root { --c-<id>: value } and the field gives var(--c-<id>): changing the token
   changes everywhere. Deleting a token writes its value back where it was used.

   Effects (in Style, so the sizes work as for any value). Per size: `appear` (« Apparition »), `stagger` (« Décaler
   les enfants »: the container's appear is played by each child, `stagger` ms apart), `scroll` (« Défilement »:
   parallax speed, a fade or a scale linked to the scroll). The same at every size (kept in `base`): `hover`
   (« Survol »), `press` (« Appui »), `fxDur` / `fxEase` (their transition), `loop` (« Boucle »: float, pulse,
   spin, ticker: a marquee of its children). render.ts / fx.ts draw them as pure CSS, plus one tiny inline script
   in a published page that has an appear or a scroll effect (IntersectionObserver; parallax). Content is never
   hidden without it: the hidden start of an appear needs the class fx-on that the script puts on <html>, and only
   under prefers-reduced-motion: no-preference. The canvas shows the final state unless « Lire les effets ».

   Code (« Réglages du site › Code personnalisé »). SiteCode { css?, ga4?, metaPixel?, tiktokPixel? }. The pages are
   served on Jehre's store hosts (her cart, her payments, her customers' sessions), so a site NEVER carries
   arbitrary JavaScript: only extra CSS, made safe by sanitizeCss (no </style>, no <, no @import that is not https,
   no expression(), no javascript:, no behavior / -moz-binding), and three known snippets written by render.ts
   from an ID checked by its pattern (Google Analytics 4 G-XXXX, Meta Pixel digits, TikTok Pixel letters and
   figures). The « Code » panel of an element only shows its generated HTML and CSS (read only).

   Jehre blocks (« Insérer › Jehre »; blocks.ts makes them, jehre.ts reads the store, render.ts writes the markup).
   A block is ordinary nodes, styled like any other; its root has `block`, some of its parts a `role`. The published
   page carries the store's connector (connect/jeere-connect.js, and jeere-booking.js for the booking blocks) with
   data-store="<slug>", so prices, photos, stock and services stay live from her dashboard. The parts' contents in
   the document are what shows before her store is read (and what a site without a store shows).
     JehreBlock { kind, source?, category?, product?, limit?, promo?, message? }
       'products'     a grid; its child with role 'card' is drawn once per product (source 'all' | 'category',
                      `category`; `limit` 0 or none = all), [data-jeere-product="<id>"] on each card. Source 'all'
                      with no limit is a [data-catalog] grid: her new products come in by themselves.
       'product'      the root is the card of ONE product (`product`: its id in the fiche). With `current` (only in
                      the product template): the product of the page, [data-jeere-product][data-jeere-page] — the
                      connector shows the product of ?p=<id> in it and its other photos
                      parts of a card: role 'photo' (an image: [data-jeere-photo]), 'name', 'price', 'desc' (texts),
                      'add' (a container, drawn as <button data-jeere-add>), 'gallery' (her product's other photos,
                      [data-jeere-gallery]: the connector puts its own, clickable, in its place), 'dec' / 'inc'
                      (containers drawn as <button data-jeere-dec> / <button data-jeere-inc>: one less, one more in
                      the cart). When the site has a product template, a card's photo and name link to its page.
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
   Style, version 5 (render.ts draws each one)
     widthMode / heightMode also 'vw' / 'vh' (a share of the screen); pin: 'tl' … 'br' (which edges a placed element
     keeps: t / m / b, l / c / r; centred: 50 % and a translate); overflow: 'visible' | 'hidden' | 'scroll'
     fills: Fill[] (TOP layer first; when set, it wins over fill / bgImage) { kind: 'solid' | 'linear' | 'radial' |
       'image' | 'video', color?, stops?: [{ c, p }], angle?, src?, fit?: 'fill' | 'fit' | 'tile', fx?, fy? (focal
       point, %), off? (its eye) }
     stroke { color?, width?, align?: 'inside' | 'center' | 'outside', style?: 'solid' | 'dashed' | 'dotted',
       sides?: [top, right, bottom, left] }   (when set, it wins over border*)
     shadows: [{ x?, y?, blur?, spread?, color?, inset?, off? }] (wins over shadow*), blur, backdrop (px),
     radii: [top left, top right, bottom right, bottom left] (wins over radius)
     deco: 'underline' | 'line-through', italic, caps: 'upper' | 'small', balance, maxLines (then « … »)
     cursor: 'default' | 'pointer' | 'text' | 'grab' | 'not-allowed' | 'custom' (cursorImg: its picture)
     rotate (deg), scaleX / scaleY (%), skewX / skewY (deg), persp (px), origin (a pin), flipH, flipV
   Colours may carry their opacity: #RRGGBBAA.
*/

export type NodeType = 'page' | 'frame' | 'stack' | 'grid' | 'text' | 'image' | 'rect' | 'video' | 'embed' | 'icon' | 'vector';
export type VectorKind = 'oval' | 'polygon' | 'star' | 'path';
/** a point of a path, in its 0–100 box; ix / iy, ox / oy: the handles before and after it (none: a corner) */
export interface PathPoint { x: number; y: number; ix?: number; iy?: number; ox?: number; oy?: number }
export interface VectorData { kind: VectorKind; sides?: number; points?: number; depth?: number; pts?: PathPoint[]; closed?: boolean }
export interface Span { t: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; href?: string }
export interface RichBlock { k: 'p' | 'li' | 'quote'; list?: 'ul' | 'ol'; s: Span[] }
export type Pin = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
export const PINS: Pin[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
export interface GradStop { c: string; p: number }
export interface Fill { kind: 'solid' | 'linear' | 'radial' | 'image' | 'video'; color?: string; stops?: GradStop[]; angle?: number; src?: string; fit?: 'fill' | 'fit' | 'tile'; fx?: number; fy?: number; off?: boolean }
export interface Stroke { color?: string; width?: number; align?: 'inside' | 'center' | 'outside'; style?: 'solid' | 'dashed' | 'dotted'; sides?: [number, number, number, number] }
export interface Shadow { x?: number; y?: number; blur?: number; spread?: number; color?: string; inset?: boolean; off?: boolean }
export interface Overlay { trigger: 'click' | 'hover'; target: string; kind?: 'modal' | 'panel' | 'menu'; anim?: 'fade' | 'slide' | 'scale'; dim?: boolean; outside?: boolean }
export interface MediaAsset { id: string; url: string; kind: 'image' | 'video' | 'file'; name: string; size?: number }
export type EmbedKind = 'youtube' | 'vimeo' | 'maps' | 'instagram' | 'tiktok' | 'spotify' | 'calendly' | 'iframe';
/* ------------------------------------------------------------------ the interactive blocks (version 6, widgets.ts)
   Widget { kind, … } sits on the root of the block; its parts carry `part`. Every part is an ordinary node, styled
   like any other; only what the visitor uses (the fields of a form, the dots of a carousel) is drawn by widgets.ts.
     'form'       a container (drawn as <form>): its part 'fields' (a stack) holds the fields of `fields`, its part
                  'submit' (a container) is the <button type="submit">. `name`, `success`, `error`, `mail` (« Recevoir
                  par e-mail »), `wa` (« Ouvrir WhatsApp », `waText` its first words)
     'tabs'       a container: part 'tabs' (its labels: texts with part 'tab'), part 'panels' (its panels: containers
                  with part 'panel'); the i-th label opens the i-th panel. `open`: the one open first
     'accordion'  a container of items (part 'item': a question, part 'question', then an answer, part 'answer'),
                  drawn as <details> / <summary>. `open`: the one open first (-1: none), `single`: one open at a time
     'carousel'   a container: part 'track' (its slides: containers with part 'slide'), part 'prev', 'next' (buttons),
                  'dots'. `auto`: seconds between slides (0: none), `perView`: slides seen at once on a computer
     'counter'    a text: it counts from `from` to `to` when it comes into view (`dur` ms, `prefix`, `suffix`)
     'links'      a container: her networks, `links` [{ kind, url }] (a handle or an address, made safe); none: the
                  site's own (« Réglages du site › Réseaux »)
     'langs'      a container (version 8): a link to the page in each language of the site (i18n.ts)  */
export type WidgetKind = 'form' | 'tabs' | 'accordion' | 'carousel' | 'counter' | 'links' | 'langs';
export type WidgetPart = 'fields' | 'submit' | 'tabs' | 'tab' | 'panels' | 'panel' | 'item' | 'question' | 'answer' | 'track' | 'slide' | 'prev' | 'next' | 'dots';
export type FieldKind = 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox' | 'radio' | 'date' | 'file';
export interface FormField { id: string; kind: FieldKind; label: string; placeholder?: string; required?: boolean; options?: string[] }
export type SocialKind = 'instagram' | 'tiktok' | 'whatsapp' | 'facebook' | 'snapchat' | 'youtube' | 'x';
export interface Widget {
  kind: WidgetKind;
  // form
  name?: string; fields?: FormField[]; success?: string; error?: string; mail?: boolean; wa?: boolean; waText?: string;
  // tabs, accordion, carousel
  open?: number; single?: boolean; auto?: number; perView?: number;
  // counter
  from?: number; to?: number; dur?: number; prefix?: string; suffix?: string;
  // links
  links?: { kind: SocialKind; url: string }[];
}
/* ------------------------------------------------------------------ the CMS (version 7, cms.ts) */
export type CmsFieldKind = 'text' | 'rich' | 'image' | 'gallery' | 'link' | 'number' | 'date' | 'bool' | 'color' | 'choice' | 'file' | 'ref' | 'refs';
/** a field of a collection: `options` (a choice), `ref` (a reference: the collection), `money` (a number shown as a price) */
export interface CmsField { id: string; name: string; kind: CmsFieldKind; options?: string[]; ref?: string; money?: boolean }
export type CmsValue = string | number | boolean | string[] | RichBlock[];
/** an item: its address (`slug`, unique in its collection), `draft` (not published), its values by field id */
export interface CmsItem { id: string; slug: string; draft?: boolean; values: Record<string, CmsValue> }
/** a collection; the first field is its title (id 'title'). `builtin`: Jehre's own (her store's data, read only) */
export interface Collection { id: string; name: string; slug: string; fields: CmsField[]; items: CmsItem[]; builtin?: boolean; edit?: string }
export type CmsOp = 'eq' | 'neq' | 'contains' | 'yes' | 'no' | 'gt' | 'lt';
export interface CmsFilter { field: string; op: CmsOp; value?: string }
/** a « Liste CMS »: its collection, its look, how many, in what order, which ones, and how the rest is reached */
export interface CmsList {
  coll: string; layout?: 'grid' | 'list' | 'carousel'; limit?: number; sort?: { field: string; dir: 'asc' | 'desc' };
  filters?: CmsFilter[]; more?: 'none' | 'more' | 'pages'; perPage?: number;
}
export interface CmsBind { text?: string; src?: string; href?: string }
export type JehreKind = 'products' | 'product' | 'cart' | 'booking' | 'appointment' | 'services' | 'hours' | 'promo' | 'reviews' | 'social' | 'whatsapp';
export type JehreRole = 'card' | 'photo' | 'name' | 'price' | 'desc' | 'add' | 'count' | 'hours' | 'address' | 'promo' | 'gallery' | 'dec' | 'inc';
export interface JehreBlock {
  kind: JehreKind;
  source?: 'all' | 'category';
  category?: string;
  product?: string;
  /** the product template's block: the product of the page */
  current?: boolean;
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

export type SizeMode = 'fixed' | 'relative' | 'fill' | 'fit' | 'vw' | 'vh';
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
  /** an image's vertical framing in its box (object-position, %): 0 the top, 100 the bottom; none: the middle */
  focusY?: number;
  aspect?: number;
  // effects (version 4)
  appear?: AppearFx; stagger?: number; scroll?: ScrollFx;
  hover?: StateFx; press?: StateFx; fxDur?: number; fxEase?: Ease; loop?: LoopFx;
  // version 5
  pin?: Pin; overflow?: 'visible' | 'hidden' | 'scroll';
  fills?: Fill[]; stroke?: Stroke; shadows?: Shadow[]; blur?: number; backdrop?: number; radii?: [number, number, number, number];
  deco?: 'underline' | 'line-through'; italic?: boolean; caps?: 'upper' | 'small'; balance?: boolean; maxLines?: number;
  cursor?: 'default' | 'pointer' | 'text' | 'grab' | 'not-allowed' | 'custom'; cursorImg?: string;
  rotate?: number; scaleX?: number; scaleY?: number; skewX?: number; skewY?: number; persp?: number; origin?: Pin; flipH?: boolean; flipV?: boolean;
}
export type Ease = 'ease' | 'linear' | 'in' | 'out' | 'inOut' | 'spring';
/** « Apparition »: how it comes in when it enters the screen (dur, delay: ms; dist: px of a slide) */
export interface AppearFx { kind: 'none' | 'fade' | 'up' | 'down' | 'left' | 'right' | 'scale'; dur?: number; delay?: number; ease?: Ease; repeat?: boolean; dist?: number }
/** « Survol », « Appui »: opacity and scale in %, rotate in degrees, x / y in px, shadow: its blur in px */
export interface StateFx { opacity?: number; scale?: number; rotate?: number; x?: number; y?: number; fill?: string; color?: string; shadow?: number }
/** « Défilement »: parallax (−100…100, % of the scroll), a fade or a scale from → to (in %) while it crosses the screen */
export interface ScrollFx { parallax?: number; kind?: 'none' | 'fade' | 'scale'; from?: number; to?: number }
/** « Boucle »: dur in seconds */
export interface LoopFx { kind: 'none' | 'float' | 'pulse' | 'spin' | 'ticker'; dur?: number }
export type StyleKey = keyof Style;
/** the effects that are the same at every size (kept in `base`) */
export const BASE_ONLY_FX: StyleKey[] = ['hover', 'press', 'fxDur', 'fxEase', 'loop'];
export interface NodeStyle { base: Style; tablet?: Style; phone?: Style }

export type TextTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p';
export type BoxTag = 'div' | 'header' | 'section' | 'footer' | 'nav' | 'main' | 'article' | 'button' | 'a';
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
  anchor?: string;
  hidden?: boolean;
  locked?: boolean;
  video?: VideoOptions;
  embed?: { kind: EmbedKind; url: string };
  icon?: string;
  block?: JehreBlock;
  role?: JehreRole;
  textStyle?: string;
  instance?: { of: string; variant?: 'hover' };
  master?: string;
  over?: Overrides;
  rich?: RichBlock[];
  vector?: VectorData;
  aria?: string;
  newTab?: boolean;
  overlay?: Overlay;
  widget?: Widget;
  part?: WidgetPart;
  cmsList?: CmsList;
  cmsRole?: 'item' | 'empty' | 'more';
  bind?: CmsBind;
}
/** what an instance may change of its primary */
export const OVERRIDABLE = ['text', 'src', 'alt', 'href', 'hidden', 'rich'] as const;
export type Overrides = { text?: string; src?: string; alt?: string; href?: string; hidden?: boolean; rich?: RichBlock[] };
export interface ComponentDef { id: string; name: string; page: string }
export interface TextSizes { size?: number; line?: number; letter?: number }
export interface TextStyle extends TextSizes { id: string; name: string; font?: string; weight?: number; color?: string; tablet?: TextSizes; phone?: TextSizes }
export interface ColorToken { id: string; name: string; value: string }
export interface SiteCode { css?: string; ga4?: string; metaPixel?: string; tiktokPixel?: string }
/** a language: its code ('fr', 'en', 'wo', 'bm', 'pt-BR'…) */
export type Lang = string;
export const LANG_RE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export interface Locale { code: string; name: string }
export interface LocaleTr { nodes?: Record<string, string>; rich?: Record<string, RichBlock[]>; cms?: Record<string, string>; pages?: Record<string, { title?: string; description?: string }> }
export interface Redirect { id: string; from: string; to: string; code: 301 | 302 }
export interface SiteSeo { template?: string; description?: string; image?: string; noindex?: boolean; sitemap?: boolean; canonical?: string }
export interface SocialLink { kind: SocialKind; url: string }
export interface PageMeta { title?: string; description?: string; image?: string; noindex?: boolean; lang?: Lang }
export interface SitePage { id: string; path: string; title: string; root: string; kind?: 'product' | 'cms'; preview?: string; meta?: PageMeta; coll?: string; seo?: { title?: string; description?: string; image?: string } }
export interface SiteSettings { favicon?: string; themeColor?: string; lang?: Lang }
export interface Shared { top: string[]; bottom: string[] }
export const DOC_VERSION = 8;
export interface SiteDoc {
  version: 8;
  pages: SitePage[];
  nodes: Record<string, StudioNode>;
  shared?: Shared;
  site?: SiteSettings;
  components?: Record<string, ComponentDef>;
  textStyles?: TextStyle[];
  colors?: ColorToken[];
  code?: SiteCode;
  media?: MediaAsset[];
  cms?: Collection[];
  redirects?: Redirect[];
  seo?: SiteSeo;
  social?: SocialLink[];
  forms?: { mail?: boolean; wa?: boolean };
  locales?: Locale[];
  tr?: Record<string, LocaleTr>;
  guides?: Guides;
}
/** the rulers' guides (see SiteDoc) */
export interface Guides { x: number[]; y: number[] }
export const MAX_GUIDES = 60;
/** guides as read: figures only (rounded, within the canvas), each axis at most 60 */
export function cleanGuides(v: unknown): Guides | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const g = v as { x?: unknown; y?: unknown };
  const axis = (a: unknown) => (Array.isArray(a) ? a.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100000).map((n) => Math.round(n)).slice(0, MAX_GUIDES) : []);
  const out = { x: axis(g.x), y: axis(g.y) };
  return out.x.length || out.y.length ? out : undefined;
}
/** the guides changed (none: the part goes) */
export function setGuides(doc: SiteDoc, g: Guides): SiteDoc {
  const clean = cleanGuides(g);
  const next: SiteDoc = { ...doc };
  if (clean) next.guides = clean; else delete next.guides;
  return next;
}

export const CONTAINERS: NodeType[] = ['page', 'frame', 'stack', 'grid'];
export const isContainer = (n: StudioNode | undefined): boolean => !!n && CONTAINERS.includes(n.type);
export const TYPE_LABEL: Record<NodeType, string> = { page: 'Page', frame: 'Cadre', stack: 'Stack', grid: 'Grille', text: 'Texte', image: 'Image', rect: 'Rectangle', video: 'Vidéo', embed: 'Intégration', icon: 'Icône', vector: 'Forme' };
export const VECTOR_LABEL: Record<VectorKind, string> = { oval: 'Ovale', polygon: 'Polygone', star: 'Étoile', path: 'Tracé' };
export const EMBED_LABEL: Record<EmbedKind, string> = { youtube: 'YouTube', vimeo: 'Vimeo', maps: 'Google Maps', instagram: 'Instagram', tiktok: 'TikTok', spotify: 'Spotify', calendly: 'Calendly', iframe: 'Intégration' };
export const WIDGET_LABEL: Record<WidgetKind, string> = { form: 'Formulaire', tabs: 'Onglets', accordion: 'Accordéon', carousel: 'Carrousel', counter: 'Compteur', links: 'Réseaux sociaux', langs: 'Langue' };
export const JEHRE_LABEL: Record<JehreKind, string> = {
  products: 'Grille de produits', product: 'Produit', cart: 'Panier', booking: 'Réservation', appointment: 'Mon rendez-vous', services: 'Prestations',
  hours: 'Horaires et adresse', promo: 'Code promo', reviews: 'Avis', social: 'Réseaux de la boutique', whatsapp: 'Bouton WhatsApp',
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
export const homePage = (doc: SiteDoc): SitePage => doc.pages.find((x) => x.path === '/') ?? doc.pages[0]!;
/** A component's primary, edited in the canvas as a page: 'comp:<id>' */
export const COMP_PAGE = 'comp:';
export function componentPage(doc: SiteDoc, compId: string): SitePage | undefined {
  const c = doc.components?.[compId];
  return c && doc.nodes[c.page] ? { id: COMP_PAGE + c.id, path: '/composant/', title: c.name, root: c.page } : undefined;
}
export const pageOf = (doc: SiteDoc, pageId?: string | null): SitePage => doc.pages.find((x) => x.id === pageId)
  ?? (pageId?.startsWith(COMP_PAGE) ? componentPage(doc, pageId.slice(COMP_PAGE.length)) : undefined) ?? homePage(doc);
/** a node of an instance other than its root: nothing is added, moved or restyled in it */
export const isInstancePart = (n: StudioNode | undefined): boolean => !!n?.master && !n.instance;
/** the root of an instance and what it keeps of its own (its place in its parent, its size) */
export const INSTANCE_OWN: StyleKey[] = ['position', 'top', 'left', 'right', 'bottom', 'widthMode', 'width', 'heightMode', 'height', 'minW', 'maxW', 'minH', 'maxH', 'visible'];
export const pageRoot = (doc: SiteDoc, pageId?: string | null): StudioNode => doc.nodes[pageOf(doc, pageId).root]!;
export const productTemplate = (doc: SiteDoc): SitePage | undefined => doc.pages.find((p) => p.kind === 'product');
/** an ordinary page (not a template drawn once per product or per item) */
export const isPlain = (p: SitePage): boolean => !p.kind;
/** the « Pages de collection » */
export const cmsTemplates = (doc: SiteDoc): SitePage[] => doc.pages.filter((p) => p.kind === 'cms' && !!p.coll);

/* A node « Sur toutes les pages » has one parent per page (each page's root). That one ambiguous question, « its
   parent? », is answered with the page being edited: the editor says which (editingRoot); else the first found. */
let EDITING_ROOT: string | null = null;
export function editingRoot(id: string | null): void { EDITING_ROOT = id; }
export const isShared = (doc: SiteDoc, id: string): boolean => !!doc.shared && (doc.shared.top.includes(id) || doc.shared.bottom.includes(id));
export function parentOf(doc: SiteDoc, id: string): StudioNode | undefined {
  let first: StudioNode | undefined;
  const shared = isShared(doc, id);
  for (const n of Object.values(doc.nodes)) if (n.children?.includes(id)) { if (!shared || n.id === EDITING_ROOT) return n; first ??= n; }
  return first;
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
  if (n.master) {
    // a node of an instance: only its overrides (and its lock, its anchor, its name, the instance's variant) change
    const keep = ['locked', 'anchor', 'name', ...(n.instance ? ['instance'] : [])];
    const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => (OVERRIDABLE as readonly string[]).includes(k) || keep.includes(k)));
    if (!Object.keys(allowed).length) return doc;
    const over: Overrides = { ...n.over };
    for (const k of OVERRIDABLE) if (k in allowed) (over as Record<string, unknown>)[k] = k === 'hidden' ? !!allowed[k] : allowed[k] ?? '';
    patch = { ...allowed, over } as typeof patch;
  }
  const next = { ...n, ...patch };
  (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => { if (patch[k] === undefined) delete next[k]; });
  return withNodes(doc, { ...doc.nodes, [id]: next });
}

/** Sets style values at a size. `undefined` removes a value (at desktop: back to the default; at tablet or phone:
 *  the override goes, the bigger size's value comes back). */
export function setStyle(doc: SiteDoc, ids: string[], bp: Breakpoint, patch: Style): SiteDoc {
  const nodes = { ...doc.nodes };
  let touched = false;
  for (const id of ids) {
    const n = nodes[id]; if (!n || isInstancePart(n)) continue;
    const cur: Style = { ...(n.style[bp] ?? {}) };
    (Object.keys(patch) as StyleKey[]).forEach((k) => {
      if (n.instance && !INSTANCE_OWN.includes(k)) return;      // the rest comes from the primary
      touched = true;
      const v = patch[k];
      if (v === undefined) delete cur[k];
      else (cur as Record<string, unknown>)[k] = v;
    });
    const style: NodeStyle = { ...n.style, [bp]: cur };
    if (bp !== 'base' && !Object.keys(cur).length) delete style[bp];
    nodes[id] = { ...n, style };
  }
  return touched ? withNodes(doc, nodes) : doc;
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
  if (!isContainer(doc.nodes[parent]) || !made.length || doc.nodes[parent]!.master) return doc;
  const nodes = { ...doc.nodes };
  made.forEach((n) => { nodes[n.id] = n; });
  place(nodes, parent, made[0]!.id, index);
  return tidy(withNodes(doc, nodes), parent);
}
/** after a change in a page's own list: what is on every page stays first and last */
const tidy = (doc: SiteDoc, parent: string): SiteDoc => (doc.nodes[parent]?.type === 'page' && doc.shared ? normalizeShared(doc) : doc);

/** Moves a node into `parent` at `index` (counted in the parent's children WITHOUT the node). A page, or a move
 *  into itself or one of its descendants, is refused. */
export function moveNode(doc: SiteDoc, id: string, parent: string, index?: number): SiteDoc {
  const n = doc.nodes[id];
  if (!n || n.type === 'page' || !isContainer(doc.nodes[parent]) || isInside(doc, parent, id) || isInstancePart(n) || doc.nodes[parent]!.master) return doc;
  if (isShared(doc, id)) return moveShared(doc, id, parent, index);
  const nodes = { ...doc.nodes };
  unplace(nodes, id);
  place(nodes, parent, id, index);
  return tidy(withNodes(doc, nodes), parent);
}
/** A node on every page moves only among a page's children: before her own content (`top`) or after it. */
function moveShared(doc: SiteDoc, id: string, parent: string, index?: number): SiteDoc {
  const p = doc.nodes[parent];
  if (!p || p.type !== 'page' || !doc.shared) return doc;
  const others = (p.children ?? []).filter((c) => c !== id);
  const at = index === undefined || index < 0 || index > others.length ? others.length : index;
  const before = others.slice(0, at), after = others.slice(at);
  const own = (c: string) => !isShared(doc, c);
  const top = doc.shared.top.filter((x) => x !== id), bottom = doc.shared.bottom.filter((x) => x !== id);
  const goTop = !before.some(own) && (after.some(own) || before.every((c) => top.includes(c)));
  if (goTop) top.splice(before.filter((c) => top.includes(c)).length, 0, id);
  else bottom.splice(before.filter((c) => bottom.includes(c)).length, 0, id);
  return normalizeShared({ ...doc, shared: { top, bottom } });
}

export function removeNodes(doc: SiteDoc, ids: string[]): SiteDoc {
  const nodes = { ...doc.nodes };
  let shared = doc.shared;
  for (const id of ids) {
    if (!nodes[id] || nodes[id]!.type === 'page') continue;
    // a part of an instance is hidden there (its primary keeps it)
    if (isInstancePart(nodes[id])) { nodes[id] = { ...nodes[id]!, hidden: true, over: { ...nodes[id]!.over, hidden: true } }; continue; }
    unplace(nodes, id);
    for (const s of subtree({ ...doc, nodes }, id)) delete nodes[s];
    if (shared && isShared(doc, id)) shared = { top: shared.top.filter((x) => x !== id), bottom: shared.bottom.filter((x) => x !== id) };
  }
  return { ...withNodes(doc, nodes), ...(shared ? { shared } : {}) };
}

/** Every page's root: [what is on every page at the top, her own content, what is on every page at the bottom]. */
export function normalizeShared(doc: SiteDoc): SiteDoc {
  if (!doc.shared) return doc;
  const top = doc.shared.top.filter((x) => doc.nodes[x]), bottom = doc.shared.bottom.filter((x) => doc.nodes[x] && !top.includes(x));
  const all = new Set([...top, ...bottom]);
  const nodes = { ...doc.nodes };
  for (const pg of doc.pages) {
    const r = nodes[pg.root]; if (!r) continue;
    const kids = [...top, ...(r.children ?? []).filter((c) => !all.has(c)), ...bottom];
    if (kids.join() !== (r.children ?? []).join()) nodes[pg.root] = { ...r, children: kids };
  }
  return { ...doc, nodes, shared: { top, bottom } };
}

/** « Sur toutes les pages »: a direct child of a page goes on every page (at the top when it is in the first half of
 *  its page, else at the bottom), or comes back to this page only (the other pages keep a copy of their own). */
export function setShared(doc: SiteDoc, id: string, on: boolean, pageId?: string | null): SiteDoc {
  const root = pageRoot(doc, pageId);
  const n = doc.nodes[id];
  if (!n || n.type === 'page') return doc;
  const sh: Shared = { top: [...(doc.shared?.top ?? [])], bottom: [...(doc.shared?.bottom ?? [])] };
  if (on) {
    if (isShared(doc, id) || !root.children?.includes(id)) return doc;
    const own = root.children.filter((c) => !isShared(doc, c));
    const i = own.indexOf(id);
    if (i < own.length / 2) sh.top.push(id); else sh.bottom.unshift(id);
    // it leaves this page's own list and comes back first or last, on every page
    return normalizeShared({ ...doc, shared: sh });
  }
  if (!isShared(doc, id)) return doc;
  const next: SiteDoc = { ...doc, shared: { top: sh.top.filter((x) => x !== id), bottom: sh.bottom.filter((x) => x !== id) } };
  let d = next;
  for (const pg of doc.pages) {
    if (pg.root === root.id) continue;
    const r = d.nodes[pg.root]!;
    const copy = cloneTree(d, id);
    const nodes = { ...d.nodes };
    copy.forEach((c) => { nodes[c.id] = c; });
    nodes[pg.root] = { ...r, children: r.children!.map((c) => (c === id ? copy[0]!.id : c)) };
    d = { ...d, nodes };
  }
  return normalizeShared(d);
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
    copy.forEach((c) => { delete c.anchor; });     // an anchor is one place of the page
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
export function wrapInStack(doc: SiteDoc, all: string[]): { doc: SiteDoc; id: string | null } {
  const ids = all.filter((i) => !isShared(doc, i));     // what is on every page stays a child of the pages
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

/** « Premier plan » (last among its siblings: drawn on top) or « Arrière-plan » (first). */
export function toEdge(doc: SiteDoc, ids: string[], front: boolean): SiteDoc {
  let d = doc;
  for (const id of front ? ids : [...ids].reverse()) {
    const p = parentOf(d, id); if (!p || isShared(d, id)) continue;
    const others = p.children!.filter((c) => c !== id);
    d = moveNode(d, id, p.id, front ? others.length : 0);
  }
  return d;
}

/* ------------------------------------------------------------------ new nodes */
const NAMES: Record<NodeType, string> = { page: 'Accueil', frame: 'Cadre', stack: 'Stack', grid: 'Grille', text: 'Texte', image: 'Image', rect: 'Rectangle', video: 'Vidéo', embed: 'Intégration', icon: 'Icône', vector: 'Forme' };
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
    vector: { widthMode: 'fixed', width: 120, heightMode: 'fixed', height: 120, fill: '#D9D9D9' },
  };
  const n: StudioNode = { id, type, name: NAMES[type], style: { base: base[type] } };
  if (isContainer(n)) n.children = [];
  if (type === 'text') { n.text = 'Votre texte'; n.tag = 'p'; }
  if (type === 'image') { n.src = ''; n.alt = ''; }
  if (type === 'frame' || type === 'stack' || type === 'grid') n.tag = 'div';
  if (type === 'vector') n.vector = { kind: 'oval' };
  const out = { ...n, ...over, id };
  if (type === 'vector' && out.vector && !over.name) out.name = VECTOR_LABEL[out.vector.kind];
  return out;
}

/* ------------------------------------------------------------------ new documents */
export function blankDoc(): SiteDoc {
  const page = makeNode('page');
  return { version: 8, pages: [{ id: 'accueil', path: '/', title: 'Accueil', root: page.id }], nodes: { [page.id]: page } };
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

const plainPage = (p: SitePage): SitePage => { const q = { ...p }; delete q.kind; delete q.coll; delete q.seo; return q; };
/** her collections, as read (only what is known is kept: a field of a known kind, items of the right shape) */
const CMS_KINDS: CmsFieldKind[] = ['text', 'rich', 'image', 'gallery', 'link', 'number', 'date', 'bool', 'color', 'choice', 'file', 'ref', 'refs'];
export const MAX_COLLECTIONS = 20, MAX_ITEMS = 500, MAX_FIELDS = 30;
export function cleanCollections(v: unknown): Collection[] {
  if (!Array.isArray(v)) return [];
  const ok = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  const out: Collection[] = [];
  for (const c of v.slice(0, MAX_COLLECTIONS)) {
    if (!ok(c) || typeof c.id !== 'string' || !/^[a-z0-9]{6}$/.test(c.id) || out.some((x) => x.id === c.id) || typeof c.name !== 'string') continue;
    const fields = (Array.isArray(c.fields) ? c.fields : []).filter((f): f is CmsField => ok(f) && typeof f.id === 'string' && /^[a-z0-9]{1,12}$/.test(f.id) && typeof f.name === 'string' && CMS_KINDS.includes(f.kind as CmsFieldKind)).slice(0, MAX_FIELDS);
    if (!fields.some((f) => f.id === 'title')) fields.unshift({ id: 'title', name: 'Titre', kind: 'text' });
    const items = (Array.isArray(c.items) ? c.items : []).filter((it): it is CmsItem => ok(it) && typeof it.id === 'string' && /^[a-z0-9]{6}$/.test(it.id) && typeof it.slug === 'string' && /^[a-z0-9-]{1,80}$/.test(it.slug) && ok(it.values)).slice(0, MAX_ITEMS);
    out.push({ id: c.id, name: c.name.slice(0, 60) || 'Collection', slug: typeof c.slug === 'string' && /^[a-z0-9-]{1,60}$/.test(c.slug) ? c.slug : slugify(c.name) || 'collection', fields, items });
  }
  return out;
}

/** A document read from the base: anything that is not a Studio document becomes an empty page. Versions 1 to 5
 *  are upgraded (6 adds the interactive blocks: an older document simply has none): their nodes are the same (1 also loses its empty `blocks`); 3 adds `shared` and `site`, 4 the
 *  components, styles, colours and code (and the effects, in the styles: an older document simply has none), 5 the
 *  vectors, the rich text, the overlays and the media (an older document has none; its old style keys still draw). */
export function readDoc(v: unknown): SiteDoc {
  const d = v as { version?: number; pages?: SitePage[]; nodes?: Record<string, StudioNode>; shared?: Shared; site?: SiteSettings; components?: unknown; textStyles?: unknown; colors?: unknown; code?: unknown; media?: unknown; cms?: unknown; redirects?: unknown; seo?: unknown; social?: unknown; forms?: unknown; locales?: unknown; tr?: unknown; guides?: unknown } | null;
  if (!d || !Array.isArray(d.pages) || !d.pages.length || !d.nodes || !d.nodes[d.pages[0]!.root]) return blankDoc();
  if (![1, 2, 3, 4, 5, 6, 7, DOC_VERSION].includes(d.version as number)) return blankDoc();
  let pages = d.pages.filter((p) => p && d.nodes![p.root]);
  if (!pages.some((p) => p.path === '/')) pages = [{ ...pages[0]!, path: '/' }, ...pages.slice(1)];
  // version 7: her collections; a « Page de collection » whose collection is gone becomes an ordinary page
  const cms = d.version! >= 7 ? cleanCollections(d.cms) : [];
  pages = pages.map((p) => (p.kind === 'cms' && !cms.some((c) => c.id === p.coll) ? plainPage(p) : p));
  const out: SiteDoc = { version: 8, pages, nodes: d.nodes };
  if (cms.length) out.cms = cms;
  if (d.version === 8) { Object.assign(out, cleanSettings(d)); const g = cleanGuides(d.guides); if (g) out.guides = g; }
  if (d.version! >= 3) {
    if (d.shared && Array.isArray(d.shared.top) && Array.isArray(d.shared.bottom)) out.shared = d.shared;
    if (d.site && typeof d.site === 'object') out.site = d.site;
  }
  if (d.version! >= 4) {
    const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
    if (obj(d.components)) {
      const comps = Object.fromEntries(Object.entries(d.components as Record<string, ComponentDef>).filter(([k, c]) => obj(c) && c.id === k && typeof c.name === 'string' && d.nodes![c.page]?.type === 'page'));
      if (Object.keys(comps).length) out.components = comps;
    }
    if (Array.isArray(d.textStyles)) { const l = (d.textStyles as TextStyle[]).filter((t) => obj(t) && typeof t.id === 'string' && typeof t.name === 'string'); if (l.length) out.textStyles = l; }
    if (Array.isArray(d.colors)) { const l = (d.colors as ColorToken[]).filter((t) => obj(t) && typeof t.id === 'string' && typeof t.name === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(t.value)); if (l.length) out.colors = l; }
    if (obj(d.code)) out.code = d.code as SiteCode;
  }
  if (d.version! >= 5 && Array.isArray(d.media)) {
    const l = (d.media as MediaAsset[]).filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.url === 'string' && /^https:\/\//.test(m.url) && ['image', 'video', 'file'].includes(m.kind) && typeof m.name === 'string');
    if (l.length) out.media = l.slice(0, 500);
  }
  return out.shared ? normalizeShared(out) : out;
}

/** version 8: the site's settings and languages, as read (only what has the right shape is kept) */
const isObj8 = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const SOCIAL8: SocialKind[] = ['instagram', 'tiktok', 'whatsapp', 'facebook', 'snapchat', 'youtube', 'x'];
export function cleanSettings(d: { redirects?: unknown; seo?: unknown; social?: unknown; forms?: unknown; locales?: unknown; tr?: unknown }): Partial<SiteDoc> {
  const out: Partial<SiteDoc> = {};
  if (Array.isArray(d.redirects)) {
    const l = d.redirects.filter((r): r is Redirect => isObj8(r) && typeof r.id === 'string' && typeof r.from === 'string' && typeof r.to === 'string' && (r.code === 301 || r.code === 302)).slice(0, 200)
      .map((r) => ({ id: r.id, from: r.from.slice(0, 200), to: r.to.slice(0, 500), code: r.code }));
    if (l.length) out.redirects = l;
  }
  if (isObj8(d.seo)) {
    const s = d.seo, seo: SiteSeo = {};
    if (typeof s.template === 'string' && s.template.includes('%s')) seo.template = s.template.slice(0, 120);
    if (typeof s.description === 'string' && s.description) seo.description = s.description.slice(0, 300);
    if (typeof s.image === 'string' && /^https:\/\//.test(s.image)) seo.image = s.image;
    if (s.noindex === true) seo.noindex = true;
    if (s.sitemap === false) seo.sitemap = false;
    if (typeof s.canonical === 'string' && /^https:\/\/[a-z0-9.-]+$/.test(s.canonical)) seo.canonical = s.canonical;
    if (Object.keys(seo).length) out.seo = seo;
  }
  if (Array.isArray(d.social)) {
    const l = d.social.filter((x): x is SocialLink => isObj8(x) && SOCIAL8.includes(x.kind as SocialKind) && typeof x.url === 'string').slice(0, 7);
    if (l.length) out.social = l;
  }
  if (isObj8(d.forms)) { const f = { ...(d.forms.mail === true ? { mail: true } : {}), ...(d.forms.wa === true ? { wa: true } : {}) }; if (Object.keys(f).length) out.forms = f; }
  if (Array.isArray(d.locales)) {
    const l = d.locales.filter((x): x is Locale => isObj8(x) && typeof x.code === 'string' && LANG_RE.test(x.code) && typeof x.name === 'string')
      .filter((x, i, a) => a.findIndex((y) => y.code === x.code) === i).slice(0, 12).map((x) => ({ code: x.code, name: x.name.slice(0, 40) || x.code }));
    if (l.length) out.locales = l;
  }
  if (isObj8(d.tr) && out.locales) {
    const tr: Record<string, LocaleTr> = {};
    const strings = (m: unknown) => (isObj8(m) ? Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'string' && v).map(([k, v]) => [k, (v as string).slice(0, 5000)])) : undefined);
    for (const loc of out.locales) {
      const t = d.tr[loc.code]; if (!isObj8(t)) continue;
      const x: LocaleTr = {};
      const nodes = strings(t.nodes); if (nodes && Object.keys(nodes).length) x.nodes = nodes;
      const cms = strings(t.cms); if (cms && Object.keys(cms).length) x.cms = cms;
      if (isObj8(t.rich)) { const r = Object.fromEntries(Object.entries(t.rich).filter(([, v]) => Array.isArray(v))) as Record<string, RichBlock[]>; if (Object.keys(r).length) x.rich = r; }
      if (isObj8(t.pages)) {
        const p = Object.fromEntries(Object.entries(t.pages).filter(([, v]) => isObj8(v)).map(([k, v]) => {
          const o = v as Record<string, unknown>;
          return [k, { ...(typeof o.title === 'string' && o.title ? { title: o.title.slice(0, 120) } : {}), ...(typeof o.description === 'string' && o.description ? { description: o.description.slice(0, 300) } : {}) }];
        }).filter(([, v]) => Object.keys(v as object).length));
        if (Object.keys(p).length) x.pages = p;
      }
      if (Object.keys(x).length) tr[loc.code] = x;
    }
    if (Object.keys(tr).length) out.tr = tr;
  }
  return out;
}
/** « Réglages du site »: the settings of version 8 (undefined removes one) */
export function setSettings(doc: SiteDoc, patch: Partial<Pick<SiteDoc, 'redirects' | 'seo' | 'social' | 'forms' | 'locales' | 'tr'>>): SiteDoc {
  const next: SiteDoc = { ...doc, ...patch };
  (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => {
    const v = next[k];
    if (v === undefined || (Array.isArray(v) && !v.length) || (isObj8(v) && !Object.keys(v).length)) delete next[k];
  });
  return next;
}

/* ------------------------------------------------------------------ pages (« Pages », « Réglages de la page ») */
/** The first part of a path that belongs to her address (the cart, the payment, the Meta catalogue) or to her
 *  products' pages: never a page's. */
export const RESERVED = ['panier', 'paiement', 'confirmation', 'catalogue.csv', 'produits'];
export const PATH_RE = /^\/([a-z0-9-]+\/)*$/;
/** what the base keeps for a site (studio_publish) */
export const MAX_PAGES = 40;
export type PathError = 'format' | 'reserved' | 'taken' | 'fixed';
export const PATH_ERROR: Record<PathError, string> = {
  format: 'Lettres, chiffres et tirets seulement.', reserved: 'Cette adresse est réservée.', taken: 'Une autre page a déjà cette adresse.', fixed: 'Cette adresse ne change pas.',
};

/** « À propos d’Awa » → « a-propos-d-awa » */
export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}
/** What she typed → a path: « À propos » → /a-propos/, « boutique/Soins » → /boutique/soins/, « » → / */
export function toPath(s: string): string {
  const parts = s.split('/').map(slugify).filter(Boolean);
  return '/' + parts.map((p) => p + '/').join('');
}
export function checkPath(doc: SiteDoc, path: string, pageId?: string): PathError | null {
  const pg = doc.pages.find((p) => p.id === pageId);
  if (pg && (pg.path === '/' || pg.kind === 'product')) return path === pg.path ? null : 'fixed';
  if (pg?.kind === 'cms' && path === '/') return 'format';
  if (!PATH_RE.test(path) || path.length > 120) return 'format';
  // an ordinary page and a « Page de collection » may share a beginning (/blog/ and /blog/:slug): each kind its own
  const cms = pg?.kind === 'cms';
  if (path === '/' || doc.pages.some((p) => p.id !== pageId && p.path === path && (p.kind === 'cms') === cms)) return 'taken';
  if (RESERVED.includes(path.split('/')[1]!)) return 'reserved';
  return null;
}
/** a free path near this one: /a-propos/, else /a-propos-2/… */
export function uniquePath(doc: SiteDoc, wanted: string, pageId?: string): string {
  const base = wanted === '/' || !PATH_RE.test(wanted) ? '/page/' : wanted;
  if (!checkPath(doc, base, pageId)) return base;
  const stem = base.slice(0, -1);
  for (let i = 2; ; i++) { const p = `${stem}-${i}/`; if (!checkPath(doc, p, pageId)) return p; }
}
function newPageId(doc: SiteDoc, title: string): string {
  const base = slugify(title) || 'page';
  if (!doc.pages.some((p) => p.id === base)) return base;
  for (let i = 2; ; i++) if (!doc.pages.some((p) => p.id === `${base}-${i}`)) return `${base}-${i}`;
}
const withPages = (doc: SiteDoc, pages: SitePage[]): SiteDoc => ({ ...doc, pages });
const ownChildren = (doc: SiteDoc, root: StudioNode): string[] => (root.children ?? []).filter((c) => !isShared(doc, c));

/** « + »: a new page, empty (with the home page's look: its background, its font), or a copy of `from` (its own
 *  content copied, what is on every page kept), or made of `root` (its page node first: a preset). It comes just
 *  after `from`, else at the end (before the product template). */
export function addPage(doc: SiteDoc, o: { title?: string; from?: string; root?: StudioNode[]; path?: string; kind?: 'product' | 'cms'; coll?: string } = {}): { doc: SiteDoc; id: string } {
  const src = o.from ? doc.pages.find((p) => p.id === o.from) : undefined;
  const nodes = { ...doc.nodes };
  const top = doc.shared?.top ?? [], bottom = doc.shared?.bottom ?? [];
  let root: StudioNode;
  if (o.root?.length) {
    o.root.forEach((n) => { nodes[n.id] = n; });
    root = { ...o.root[0]!, style: JSON.parse(JSON.stringify(pageRoot(doc).style)), children: [...top, ...(o.root[0]!.children ?? []), ...bottom] };
  } else if (src) {
    const sr = doc.nodes[src.root]!;
    const kids = ownChildren(doc, sr).map((c) => { const copy = cloneTree({ ...doc, nodes }, c, nodes); copy.forEach((x) => { nodes[x.id] = x; }); return copy[0]!.id; });
    root = { ...JSON.parse(JSON.stringify(sr)), id: newId(nodes), children: [...top, ...kids, ...bottom] };
  } else {
    const home = pageRoot(doc);
    root = { ...makeNode('page', nodes), style: JSON.parse(JSON.stringify(home.style)), children: [...top, ...bottom] };
  }
  // a « Page de collection » looks like the others: the home page's own header and footer come with it (a copy; when
  // they are « Sur toutes les pages » they are there already)
  if (o.kind === 'cms') {
    const own = ownChildren(doc, pageRoot(doc));
    const has = (tag: string) => root.children!.some((c) => nodes[c]?.tag === tag);
    const head = own[0] && doc.nodes[own[0]]?.tag === 'header' && !has('header') ? own[0] : undefined;
    const foot = own.length && doc.nodes[own[own.length - 1]!]?.tag === 'footer' && !has('footer') ? own[own.length - 1] : undefined;
    const copy = (id: string | undefined): string[] => {
      if (!id) return [];
      const made = cloneTree({ ...doc, nodes }, id, nodes);
      made.forEach((x) => { nodes[x.id] = x; });
      return [made[0]!.id];
    };
    const h = copy(head), f = copy(foot);
    if (h.length || f.length) {
      const kids = root.children!.filter((c) => !top.includes(c) && !bottom.includes(c));
      root = { ...root, children: [...top, ...h, ...kids, ...f, ...bottom] };
    }
  }
  nodes[root.id] = root;
  const title = (o.title ?? (src ? `${src.title} copie` : 'Nouvelle page')).trim().slice(0, 60) || 'Page';
  const page: SitePage = { id: newPageId(doc, title), path: o.path ?? uniquePath(doc, toPath(title)), title, root: root.id };
  if (o.kind) page.kind = o.kind;
  if (src?.meta) { page.meta = { ...src.meta }; delete page.meta.title; }
  const pages = [...doc.pages];
  const tpl = pages.findIndex((p) => p.kind === 'product');
  const at = src ? pages.indexOf(src) + 1 : tpl >= 0 && !o.kind ? tpl : pages.length;
  if (o.coll) { page.coll = o.coll; page.path = o.path ?? uniquePath({ ...doc, pages: [...doc.pages, { ...page, path: '/-/' }] }, toPath(title), page.id); }
  pages.splice(at, 0, page);
  return { doc: { ...doc, nodes, pages }, id: page.id };
}
export function updatePage(doc: SiteDoc, id: string, patch: Partial<Pick<SitePage, 'title' | 'preview' | 'seo'>>): SiteDoc {
  return withPages(doc, doc.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)));
}
/** a new address (typed as she likes: « À propos » gives /a-propos/): the document, or why not */
export function setPagePath(doc: SiteDoc, id: string, typed: string): SiteDoc | PathError {
  const path = toPath(typed);
  const err = checkPath(doc, path, id);
  if (err) return err;
  return withPages(doc, doc.pages.map((p) => (p.id === id ? { ...p, path } : p)));
}
export function setPageMeta(doc: SiteDoc, id: string, patch: PageMeta): SiteDoc {
  return withPages(doc, doc.pages.map((p) => {
    if (p.id !== id) return p;
    const meta: PageMeta = { ...p.meta, ...patch };
    (Object.keys(meta) as (keyof PageMeta)[]).forEach((k) => { if (meta[k] === undefined || meta[k] === '' || meta[k] === false) delete meta[k]; });
    const next: SitePage = { ...p, meta };
    if (!Object.keys(meta).length) delete next.meta;
    return next;
  }));
}
export function setSite(doc: SiteDoc, patch: SiteSettings): SiteDoc {
  const site: SiteSettings = { ...doc.site, ...patch };
  (Object.keys(site) as (keyof SiteSettings)[]).forEach((k) => { if (!site[k]) delete site[k]; });
  const next: SiteDoc = { ...doc, site };
  if (!Object.keys(site).length) delete next.site;
  return next;
}
/** Delete a page (never the home page): its own content goes, what is on every page stays. */
export function removePage(doc: SiteDoc, id: string): SiteDoc {
  const pg = doc.pages.find((p) => p.id === id);
  if (!pg || pg.path === '/' || doc.pages.length < 2) return doc;
  const nodes = { ...doc.nodes };
  const root = doc.nodes[pg.root]!;
  for (const c of ownChildren(doc, root)) for (const s of subtree(doc, c)) delete nodes[s];
  delete nodes[pg.root];
  return { ...doc, nodes, pages: doc.pages.filter((p) => p.id !== id) };
}
/** « Définir comme accueil »: this page takes '/', the old home page an address of its name. */
export function setHome(doc: SiteDoc, id: string): SiteDoc {
  const pg = doc.pages.find((p) => p.id === id), old = homePage(doc);
  if (!pg || pg.path === '/' || pg.kind === 'product') return doc;
  const tmp = withPages(doc, doc.pages.map((p) => (p.id === old.id ? { ...p, path: '/-/' } : p.id === id ? { ...p, path: '/' } : p)));
  const oldPath = uniquePath(tmp, toPath(old.title === 'Accueil' ? 'ancien-accueil' : old.title), old.id);
  return withPages(tmp, tmp.pages.map((p) => (p.id === old.id ? { ...p, path: oldPath } : p)));
}
/** up (-1) or down (1) in « Pages » */
export function movePage(doc: SiteDoc, id: string, by: number): SiteDoc {
  const i = doc.pages.findIndex((p) => p.id === id), j = Math.max(0, Math.min(doc.pages.length - 1, i + by));
  if (i < 0 || i === j) return doc;
  const pages = [...doc.pages];
  const [p] = pages.splice(i, 1);
  pages.splice(j, 0, p!);
  return withPages(doc, pages);
}
/** The anchors of a page (a link « vers une section »): its elements that have one, in the page's order. */
export function anchorsOf(doc: SiteDoc, pageId: string): { id: string; anchor: string; name: string }[] {
  const out: { id: string; anchor: string; name: string }[] = [];
  const walk = (id: string) => { const n = doc.nodes[id]; if (!n) return; if (n.anchor) out.push({ id, anchor: n.anchor, name: n.name }); (n.children ?? []).forEach(walk); };
  walk(pageOf(doc, pageId).root);
  return out;
}
/** 'page:<id>#ancre' → { page, anchor } (null: an address) */
export function pageLink(href: string | undefined): { page: string; anchor: string } | null {
  const m = /^page:([a-z0-9-]+)(?:#([a-z0-9-]+))?$/.exec(href ?? '');
  return m ? { page: m[1]!, anchor: m[2] ?? '' } : null;
}

