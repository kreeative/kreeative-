/* Jehre Studio — what a site shows of its store (the Jehre blocks): pure functions over the store's PUBLISHED fiche
   (stores.fiche, read with the publishable key: rows are only seen once published), her active promo codes and her
   bookings' settings. Nothing here reads the network (api.ts does) or the page (render.ts draws).

   The live page does the same work again in the visitor's browser: connect/jeere-connect.js (products, prices,
   photos, stock, the cart, her networks) and connect/jeere-booking.js (services, hours, the booking steps), with
   data-store="<slug>". What render.ts writes from here is what shows before they run, and in the canvas. */

import type { JehreBlock, SiteDoc, StudioNode } from './doc';

export const CONNECT_SRC = 'https://jehre.com/connect/jeere-connect.js';
export const BOOKING_SRC = 'https://jehre.com/connect/jeere-booking.js';
export const CART_BASE = 'https://jehre.com/b/';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '');
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export interface FicheProduct { id: string; name: string; price: number | null; description: string; image: string; images: string[]; category: string; available: boolean }
export interface Promo { code: string; kind: 'percent' | 'amount'; value: number; endsAt: string | null }
export interface StoreData {
  slug: string;
  /** the published fiche, as read (null: not published, or not read) */
  fiche: Obj | null;
  /** her active promo codes (empty when they cannot be read) */
  promos: Promo[];
  /** her service categories (Jehre › Rendez-vous), when she takes bookings */
  serviceCats: string[];
  /** her services (the CMS's « Prestations »), when she takes bookings */
  services?: Service[];
}
export interface Service { id: string; name: string; desc: string; price: number | null; duration: number; category: string }
/** her services as the `bookings` function gives them (config), only what is known */
export function servicesOf(list: unknown): Service[] {
  if (!Array.isArray(list)) return [];
  return list.filter((s): s is Obj => isObj(s) && typeof s.id === 'string' && ID_RE.test(s.id)).slice(0, 200).map((s) => ({
    id: s.id as string, name: str(s.name).trim() || 'Prestation', desc: str(s.desc).trim(), price: toPrice(s.price), duration: Math.max(0, Math.round(Number(s.duration) || 0)), category: str(s.category).trim(),
  }));
}

/** The fiche a Studio page gives the connector: her products, stock and shop settings, WITHOUT what belongs to her
 *  model site (store.slots: the model's product cases; store.site: the model's texts and pictures), which would
 *  otherwise be applied to the Studio page. */
export function studioFiche(f: unknown): Obj | null {
  if (!isObj(f)) return null;
  const out: Obj = { ...f };
  if (isObj(f.store)) { const st: Obj = { ...f.store }; delete st.slots; delete st.site; out.store = st; }
  return out;
}

const CUR: Record<string, [string, number]> = { XOF: ['FCFA', 1], CAD: ['$ CA', 100], USD: ['$ US', 100], EUR: ['€', 100], MAD: ['DH', 100] };
export const currencyOf = (f: Obj | null): string => { const c = isObj(f?.store) ? str((f!.store as Obj).currency).toUpperCase() : ''; return CUR[c] ? c : 'XOF'; };
/** « 7 000 FCFA » (no break inside), as the connector writes it */
export function formatPrice(n: number, currency = 'XOF'): string {
  const [unit, k] = CUR[currency] ?? CUR.XOF!;
  const x = Math.round((Number(n) || 0) * k) / k, a = Math.abs(x), whole = Math.floor(a), c = Math.round((a - whole) * k);
  return (x < 0 ? '-' : '') + String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (k > 1 && c ? ',' + String(c).padStart(2, '0') : '') + ' ' + unit;
}
function toPrice(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : null;
  if (typeof v === 'string' && /\d/.test(v)) { const n = Number(v.replace(/[^\d.,-]/g, '').replace(',', '.')); return isFinite(n) && n >= 0 ? n : null; }
  return null;
}
const https = (v: unknown): string => (typeof v === 'string' && v.length < 600 && /^https:\/\/[^\s"'<>\\]+$/i.test(v) ? v : '');

/** Her products, in her order (those she hid left out), as the connector reads them. */
export function productsOf(f: Obj | null): FicheProduct[] {
  if (!f || !Array.isArray(f.products)) return [];
  const stock = isObj(f.stock) ? f.stock : null, seen = new Set<string>();
  const out: FicheProduct[] = [];
  for (const p of f.products as unknown[]) {
    if (!isObj(p) || typeof p.id !== 'string' || !ID_RE.test(p.id) || seen.has(p.id) || p.hidden === true) continue;
    seen.add(p.id);
    const st = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /\d/.test(v) ? Number(v.replace(/\D/g, '')) : null);
    const off = p.available === false || p.soldOut === true || st(p.stock) === 0 || (stock ? st(stock[p.id]) === 0 : false);
    // her photos, as the connector reads them (its gallery on a product's page): `images`, else the one `image`
    let images = (Array.isArray(p.images) ? (p.images as unknown[]) : []).map(https).filter(Boolean).slice(0, 8);
    if (!images.length && https(p.image)) images = [https(p.image)];
    out.push({
      id: p.id, name: str(p.name).trim() || 'Produit', price: toPrice(p.price), description: str(p.description).trim(),
      image: https(p.image) || images[0] || '', images, category: str(p.category).trim(), available: !off,
    });
  }
  return out;
}
export const categoriesOf = (f: Obj | null): string[] => [...new Set(productsOf(f).map((p) => p.category).filter(Boolean))];

/** The products a block shows. */
export function blockProducts(b: JehreBlock, f: Obj | null): FicheProduct[] {
  const all = productsOf(f);
  if (b.kind === 'product') return all.filter((p) => p.id === b.product).slice(0, 1);
  const list = b.source === 'category' && b.category ? all.filter((p) => p.category === b.category) : all;
  return b.limit && b.limit > 0 ? list.slice(0, b.limit) : list;
}
/** A grid that lists ALL her products, with no limit: the connector adds a card for each new product by itself. */
export const isCatalog = (b: JehreBlock): boolean => b.kind === 'products' && (b.source ?? 'all') === 'all' && !(b.limit && b.limit > 0);

/* ------------------------------------------------------------------ her networks, her WhatsApp */
export const SOCIAL: Record<string, { label: string; re: RegExp; url: (h: string) => string; svg: string }> = {
  instagram: { label: 'Instagram', re: /^[A-Za-z0-9._]{1,30}$/, url: (h) => 'https://www.instagram.com/' + h + '/',
    svg: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>' },
  tiktok: { label: 'TikTok', re: /^[A-Za-z0-9._]{2,24}$/, url: (h) => 'https://www.tiktok.com/@' + h,
    svg: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.4 2.6 2.2 4.4 5 4.6"/>' },
  facebook: { label: 'Facebook', re: /^[A-Za-z0-9.-]{2,80}$/, url: (h) => 'https://www.facebook.com/' + h,
    svg: '<path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.6 1.6-1.6h1.6V4.3a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H8.6v3h2.7V21"/>' },
};
/** the round links the connector draws in [data-jeere-social] (the same look before it runs) */
export const SOCIAL_CSS = '.jeere-social{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;border:1px solid currentColor;color:inherit;opacity:.85;text-decoration:none}.jeere-social svg{width:19px;height:19px}';
export function socialLinks(f: Obj | null): { kind: string; label: string; url: string; svg: string }[] {
  const soc = isObj(f?.store) && isObj((f!.store as Obj).social) ? ((f!.store as Obj).social as Obj) : {};
  return ['instagram', 'tiktok', 'facebook'].filter((k) => typeof soc[k] === 'string' && SOCIAL[k]!.re.test(soc[k] as string))
    .map((k) => ({ kind: k, label: SOCIAL[k]!.label + ' · ' + (k === 'facebook' ? soc[k] : '@' + soc[k]), url: SOCIAL[k]!.url(soc[k] as string), svg: SOCIAL[k]!.svg }));
}
export const whatsappNumber = (f: Obj | null): string => (isObj(f?.store) ? str((f!.store as Obj).whatsapp).replace(/\D/g, '') : '');
export function whatsappUrl(f: Obj | null, message = ''): string {
  const n = whatsappNumber(f);
  if (n.length < 8) return '';
  return 'https://wa.me/' + n + (message.trim() ? '?text=' + encodeURIComponent(message.trim()) : '');
}
export const cartUrl = (slug: string): string => CART_BASE + encodeURIComponent(slug) + '/panier';
export const storeAddress = (f: Obj | null): string => {
  const st = isObj(f?.store) ? (f!.store as Obj) : {};
  const pickup = isObj(st.pickup) ? str(st.pickup.address) : '';
  return (str(st.address) || pickup || str(st.city)).trim();
};

/* ------------------------------------------------------------------ promo codes, reviews */
/** « -10 % », « -2 000 FCFA » */
export const promoAmount = (p: Promo, currency = 'XOF'): string => (p.kind === 'percent' ? `-${p.value} %` : '-' + formatPrice(p.value, currency));
export function activePromos(list: Promo[], now = Date.now()): Promo[] { return list.filter((p) => !p.endsAt || Date.parse(p.endsAt) > now); }
/** the code a promo block shows: the one chosen if it is still active, else none */
export function promoFor(b: JehreBlock, list: Promo[], now = Date.now()): Promo | null {
  const live = activePromos(list, now);
  return live.find((p) => p.code === b.promo) ?? null;
}
export const fillPromo = (text: string, p: Promo | null, currency = 'XOF'): string =>
  text.replace(/\{remise\}/g, p ? promoAmount(p, currency) : '-10 %').replace(/\{code\}/g, p ? p.code : 'CODE');

/** The reviews of her model site (the « Avis » sections she added in the simple editor), to start a block with. */
export function reviewsOf(f: unknown): { name: string; text: string }[] {
  const site = isObj(f) && isObj(f.store) && isObj((f.store as Obj).site) ? ((f.store as Obj).site as Obj) : null;
  const added = site && isObj(site.a) ? site.a : {};
  const out: { name: string; text: string }[] = [];
  for (const list of Object.values(added)) {
    if (!Array.isArray(list)) continue;
    for (const a of list) if (isObj(a) && a.type === 'reviews' && Array.isArray(a.items)) {
      for (const it of a.items) if (isObj(it) && str(it.b).trim() && !/^Votre (premier|deuxième|troisième) avis\.?$/.test(str(it.b).trim())) out.push({ name: str(it.a).trim().slice(0, 60), text: str(it.b).trim().slice(0, 400) });
    }
  }
  return out.slice(0, 6);
}

/* ------------------------------------------------------------------ which scripts a page needs */
const BOOKING_KINDS = ['booking', 'appointment', 'services', 'hours'];
/** The visible Jehre blocks of a page (of every page when none is given; a hidden one is not published). */
export function blocksOf(doc: SiteDoc, pageId?: string): StudioNode[] {
  const out: StudioNode[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => { const n = doc.nodes[id]; if (!n || n.hidden || seen.has(id)) return; seen.add(id); if (n.block) out.push(n); (n.children ?? []).forEach(walk); };
  doc.pages.filter((p) => !pageId || p.id === pageId).forEach((p) => walk(p.root));
  return out;
}
/** The store's scripts a page needs (a page without Jehre blocks has none). */
export function scriptsFor(doc: SiteDoc, pageId?: string): { connect: boolean; booking: boolean } {
  const kinds = blocksOf(doc, pageId).map((n) => n.block!.kind);
  const booking = kinds.some((k) => BOOKING_KINDS.includes(k));
  return { connect: kinds.some((k) => k !== 'reviews' && k !== 'promo' && k !== 'whatsapp') || booking, booking };
}
