import { labelOf, variantKey, variantsOf } from './variants';

/* The public store's cart and checkout (jehre.com/b/<boutique>/panier/ and /paiement/), in Jehre's own design:
   white, Poppins, her name, her logo and her own product photos. What is read from her fiche:
     - normalize(fiche)   her name, logo, WhatsApp, currency, payments, delivery zones, products and variants;
     - buildModel(cfg)    what the pages draw;
     - journey(…)         the cart and the form of the page, its totals.
   The zones and the prices follow the same rules as the `orders` function, which recomputes everything. */

type Obj = Record<string, unknown>;
export const NB = ' ';
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o: unknown, k: string): boolean => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : d);
const clamp = (n: number, a: number, b: number): number => Math.min(b, Math.max(a, n));
export const fr = (t: string): string => t.replace(/[ \t]+([:;?!»])/g, NB + '$1').replace(/«[ \t]+/g, '«' + NB);
export const plural = (n: number, one: string, many: string): string => n + NB + (n > 1 ? many : one);
function num(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/[\s  ]/g, '').replace(/fcfa$/i, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  return null;
}
function toBool(v: unknown, def: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (v === undefined) return def;
  if (v === null || v === 0 || v === '' || v === '0' || v === 'false' || v === 'non' || v === 'off') return false;
  return true;
}
const oneLine = (v: unknown, n: number): string => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');

/* ------------------------------------------------------------------ money (data.js) */

interface Currency { code: string; short: string; decimals: number; minor: number }
const CURRENCIES: Record<string, Currency> = {
  XOF: { code: 'XOF', short: 'FCFA', decimals: 0, minor: 1 },
  CAD: { code: 'CAD', short: '$ CA', decimals: 2, minor: 100 },
  USD: { code: 'USD', short: '$ US', decimals: 2, minor: 100 },
  EUR: { code: 'EUR', short: '€', decimals: 2, minor: 100 },
  MAD: { code: 'MAD', short: 'DH', decimals: 2, minor: 100 },
};
function currencyCode(v: unknown): string | null {
  let c = typeof v === 'string' ? v.trim().toUpperCase() : '';
  if (c === 'FCFA' || c === 'CFA') c = 'XOF';
  return CURRENCIES[c] ? c : null;
}
function formatNumber(n: number): string {
  let x = Number(n);
  if (!isFinite(x)) x = 0;
  x = Math.round(x);
  return (x < 0 ? '-' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202F');
}
/** The amounts of one store, in its currency (whole FCFA, cents of a dollar or a euro). */
export class Money {
  readonly c: Currency;
  constructor(code: string) { this.c = CURRENCIES[code] ?? CURRENCIES.XOF!; }
  get code(): string { return this.c.code; }
  get short(): string { return this.c.short; }
  get minor(): number { return this.c.minor; }
  round(n: number): number { const x = Number(n); return isFinite(x) ? Math.round(x * this.c.minor) / this.c.minor : 0; }
  /** « 14 500 », « 12,50 » */
  amount(n: number): string {
    const x = this.round(n);
    if (!this.c.decimals || Math.round(x) === x) return formatNumber(x);
    const a = Math.abs(x);
    let whole = Math.floor(a), cents = Math.round((a - whole) * this.c.minor);
    if (cents >= this.c.minor) { whole += 1; cents -= this.c.minor; }
    return (x < 0 ? '-' : '') + formatNumber(whole) + ',' + (cents < 10 ? '0' : '') + cents;
  }
  /** « 14 500 FCFA » that never breaks (render.js money) */
  price(n: number): string { return (this.amount(n) + NB + this.c.short).replace(/\s/g, NB); }
  /** « 14 500 FCFA » with plain spaces (b.js price: the order message, the sheets, the promo code) */
  plain(n: number): string { return (this.amount(n) + NB + this.c.short).replace(/\s/g, ' '); }
  toMoney(v: unknown): number | null {
    if (!this.c.decimals) return toInt(v);
    if (typeof v === 'number') return isFinite(v) ? this.round(v) : null;
    if (typeof v !== 'string') return null;
    let t = v.replace(/[\s  $€]/g, '').replace(/cad|usd|eur|ca|us/ig, '');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(t) && !/[.,]\d{1,2}$/.test(t)) t = t.replace(/[.,]/g, '');
    else if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) t = t.replace(/,/g, '');
    else t = t.replace(',', '.');
    if (!/^-?\d*\.?\d+$/.test(t)) return null;
    const n = parseFloat(t);
    return isFinite(n) ? this.round(n) : null;
  }
}
function toInt(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? Math.round(v) : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[\s  ]/g, '').replace(/fcfa|cfa|xof|f$/ig, '');
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Math.round(parseFloat(s));
  return isFinite(n) ? n : null;
}

/* ------------------------------------------------------------------ payments */

export const PAYMENTS = [
  { key: 'wave', label: 'Wave', hint: 'Vous recevrez une demande de paiement sur votre numéro Wave.' },
  { key: 'orange', label: 'Orange Money', hint: 'Validez le paiement sur votre téléphone.' },
  { key: 'mtn', label: 'MTN MoMo', hint: 'Validez le paiement sur votre téléphone.' },
  { key: 'moov', label: 'Moov Money', hint: 'Validez le paiement sur votre téléphone.' },
  { key: 'cod', label: 'Paiement à la livraison', hint: 'Vous payez le livreur à la réception.' },
  { key: 'card', label: 'Carte bancaire', hint: 'Visa, Mastercard, depuis n’importe quel pays.' },
] as const;
/** The seller's number for a mobile money transfer that needs the CAPTURE of the transfer before the order leaves
 *  (Orange Money, MTN MoMo, Moov Money; Wave only when she gives a number and no Wave payment link): '' otherwise.
 *  The same rule as the `orders` and `bookings` functions (needsProof). */
export function proofNumber(pay: Cfg['store']['pay'] | undefined, key: string): string {
  if (!pay) return '';
  if (key === 'wave') return pay.wave ? '' : pay.wavePhone ?? '';
  return key === 'orange' || key === 'mtn' || key === 'moov' ? pay[key] ?? '' : '';
}
const PROOF_HINT = 'Vous envoyez le montant au numéro de la boutique, puis la capture du transfert.';

/* ------------------------------------------------------------------ her photos */

const IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const MEDIA_RE = /^https:\/\/aezchxfvzfoqlvzchqyk\.supabase\.co\/storage\/v1\/object\/public\/store-media\/[0-9a-f-]{36}\/[a-z0-9]{8,64}-(\d{2,4})\.(webp|jpg|png)$/;
const MODEL_IMG_RE = /^https:\/\/kreeative\.xyz\/concepts\/(?:michou|seve|soyeuse|anse)\/img\/[a-z0-9-]{1,60}\.(?:webp|jpg|png)$/;
const isImage = (v: unknown): v is string => typeof v === 'string' && ((v.length < 12000000 && IMAGE_RE.test(v)) || (v.length < 300 && MEDIA_RE.test(v)) || (v.length < 200 && MODEL_IMG_RE.test(v)));
const validImage = (v: unknown): string | null => (typeof v === 'string' && v.length < 300 && (MEDIA_RE.test(v) || MODEL_IMG_RE.test(v)) ? v : (typeof v === 'string' && v.length < 16000000 && IMAGE_RE.test(v) ? v.replace(/\s+/g, '') : null));
/** srcset of a hosted photo (the widths creer/media.js made, up to the one in its name) */
export function srcsetOf(src: string): string {
  const m = MEDIA_RE.exec(src);
  if (!m) return '';
  const max = Number(m[1]);
  const ws = [640, 1280, 2048].filter((w) => w < max).concat([max]);
  if (ws.length < 2) return '';
  return ws.map((w) => src.replace(/-\d{2,4}\.(webp|jpg|png)$/, '-' + w + '.$1') + ' ' + w + 'w').join(', ');
}

/* ------------------------------------------------------------------ normalize */

function normalizeWhatsapp(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^(\+|00)/.test(s)) { const intl = s.replace(/^00/, '').replace(/\D/g, ''); return intl ? '+' + intl : ''; }
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (/^225\d{10}$/.test(digits)) return '+' + digits;
  return '+225' + digits;
}
export interface CfgProduct { id: string; name: string; price: number; image: string | null; alt?: string }
export interface Cfg {
  store: {
    name: string; whatsapp: string; currency?: string; logo?: string | null;
    pay?: { wave?: string; wavePhone?: string; orange?: string; mtn?: string; moov?: string };
    /** Paiements › Acompte: the percent paid now by mobile money, the rest on delivery */
    deposit?: number;
    pickup?: { on: true; address: string }; tracking?: { metaPixel?: string; ga4?: string };
  };
  payments: Record<string, boolean>;
  /** the enabled delivery section's zones (the `orders` function reads the same) */
  zones: { name: string; fee: number }[];
  products: CfgProduct[];
  /** her variants as cart lines (`<product>--<variant>`, « Perruque — 20 pouces ») */
  variantLines: CfgProduct[];
}

export function normalize(input: unknown): Cfg {
  const src: Obj = isObj(input) ? input : {};
  const ss: Obj = isObj(src.store) ? src.store : {};
  const cur = currencyCode(ss.currency);
  const money = new Money(cur ?? 'XOF');
  const store: Cfg['store'] = { name: str(ss.name, '').trim(), whatsapp: normalizeWhatsapp(str(ss.whatsapp, '')) };
  if (cur && cur !== 'XOF') store.currency = cur;
  if (has(ss, 'logo')) store.logo = isImage(ss.logo) && ss.logo.length <= 2000000 ? ss.logo.replace(/\s+/g, '') : null;
  if (isObj(ss.pay)) {
    const pay: NonNullable<Cfg['store']['pay']> = {}, sp = ss.pay;
    const wl = str(sp.wave, '').trim();
    if (/^https:\/\/pay\.wave\.com\/[^\s"'<>]{3,200}$/i.test(wl)) pay.wave = wl;
    (['wavePhone', 'orange', 'mtn', 'moov'] as const).forEach((k) => { const n = str(sp[k], '').replace(/[^\d+]/g, ''); if (/^\+?\d{8,15}$/.test(n)) pay[k] = n; });
    if (Object.keys(pay).length) store.pay = pay;
  }
  if (isObj(ss.deposit) && ss.deposit.on === true) { const d = Math.round(Number(ss.deposit.percent)); store.deposit = isFinite(d) ? Math.max(10, Math.min(90, d)) : 50; }
  if (isObj(ss.pickup) && ss.pickup.on === true) store.pickup = { on: true, address: oneLine(ss.pickup.address, 200) };
  if (isObj(ss.tracking)) {
    const trk: NonNullable<Cfg['store']['tracking']> = {};
    const px = String(ss.tracking.metaPixel || '').replace(/\D/g, ''), ga = String(ss.tracking.ga4 || '').trim().toUpperCase();
    if (/^\d{8,20}$/.test(px)) trk.metaPixel = px;
    if (/^G-[A-Z0-9]{4,15}$/.test(ga)) trk.ga4 = ga;
    if (Object.keys(trk).length) store.tracking = trk;
  }

  const sp: Obj = isObj(src.payments) ? src.payments : {};
  const payDefault: Record<string, boolean> = { wave: true, orange: true, mtn: true, moov: false, cod: true, card: false };
  const payments: Record<string, boolean> = {};
  PAYMENTS.forEach((p) => { payments[p.key] = toBool(sp[p.key], payDefault[p.key]!); });

  // the zones: the first enabled delivery section that has some (as the `orders` function)
  let zones: Cfg['zones'] = [];
  (Array.isArray(src.sections) ? src.sections : []).forEach((s) => {
    if (zones.length || !isObj(s) || s.type !== 'delivery' || s.enabled === false || !isObj(s.settings) || !Array.isArray(s.settings.zones)) return;
    zones = (s.settings.zones as unknown[]).filter(isObj).slice(0, 30).map((z) => {
      const n = money.toMoney(z.fee);
      return { name: str(z.name, '').replace(/\s+/g, ' ').trim(), fee: n === null ? 0 : clamp(n, 0, 100000) };
    }).filter((z) => z.name);
  });

  const products: CfgProduct[] = [];
  (Array.isArray(src.products) ? src.products : []).forEach((p) => {
    if (!isObj(p) || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(p.id)) return;
    const price = money.toMoney(p.price);
    const out: CfgProduct = { id: p.id, name: str(p.name, '').trim(), price: price === null || price < 0 ? 0 : price, image: isImage(p.image) ? p.image : null };
    const a = oneLine(p.alt, 160); if (a) out.alt = a;
    products.push(out);
  });
  // her variants, for the cart only (lib/variants.ts): each with its own name, price and photo
  const variantLines: CfgProduct[] = [];
  (Array.isArray(src.products) ? src.products : []).forEach((p) => {
    if (!isObj(p) || typeof p.id !== 'string') return;
    const base = products.find((x) => x.id === p.id);
    if (!base) return;
    variantsOf(p).variants.filter((v) => !v.hidden && v.available !== false && p.available !== false).forEach((v) => {
      variantLines.push({ ...base, id: variantKey(base.id, v.id), name: `${base.name} — ${labelOf(v)}`, price: Math.max(0, v.price), image: typeof v.image === 'string' && isImage(v.image) ? v.image : base.image });
    });
  });
  return { store, payments, zones, products, variantLines };
}

/* ------------------------------------------------------------------ icons (Iconly-like strokes) */

export const ICONS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  bag: '<path d="M5.5 8.5h13l-1 11.5h-11z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  search: '<circle cx="11" cy="11" r="6.3"/><path d="M20 20l-4.3-4.3"/>',
  chat: '<path d="M20 11.6a7.9 7.9 0 0 1-11.6 7l-4.4 1.2 1.2-4.2A7.9 7.9 0 1 1 20 11.6z"/><path d="M8.6 10.4h6.8M8.6 13.4h4.2"/>',
  arrow: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  pin: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>',
  tiktok: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.4 2.6 2.2 4.4 5 4.6"/>',
  facebook: '<path d="M14.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.6 1.6-1.6h1.6V4.3a21 21 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.2H8.6v3h2.7V21"/>',
  truck: '<path d="M2.8 6.5h11v9.5h-11z"/><path d="M13.8 9.5h3.7l3.7 3.6V16h-7.4"/><circle cx="6.8" cy="17.6" r="1.9"/><circle cx="17.2" cy="17.6" r="1.9"/>',
  check: '<path d="M5 12.5l4.3 4.3L19 7.2"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><path d="M12 14.6v2"/>',
  shield: '<path d="M12 3.2l7 2.6v5.6c0 4.5-3 8-7 9.4-4-1.4-7-4.9-7-9.4V5.8z"/><path d="M8.8 12.2l2.2 2.2 4.3-4.4"/>',
  minus: '<path d="M6.5 12h11"/>',
  plus: '<path d="M12 6.5v11M6.5 12h11"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  trash: '<path d="M4.5 6.5h15"/><path d="M9.5 6.5V4.8h5v1.7"/><path d="M6.5 6.5l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3l.9-12.2"/><path d="M10.2 10.5v6M13.8 10.5v6"/>',
  back: '<path d="M19.5 12h-15M10.5 6l-6 6 6 6"/>',
  chevron: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
  down: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.6 17.9h2.8"/>',
  cash: '<rect x="2.8" y="6.5" width="18.4" height="11" rx="1.8"/><circle cx="12" cy="12" r="2.6"/><path d="M6.2 9.6v4.8M17.8 9.6v4.8"/>',
  card: '<rect x="2.8" y="5.5" width="18.4" height="13" rx="2"/><path d="M2.8 9.8h18.4M6.5 15h4"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.6V12l3 2"/>',
};
export type IconName = keyof typeof ICONS;

/* ------------------------------------------------------------------ the model */

export interface Product { id: string; name: string; price: number; alt: string; image: string | null }
export interface Zone { name: string; fee: number }
export interface Payment { key: string; label: string; hint: string; icon: IconName }
export interface Model {
  name: string; logo: string; whatsapp: string; products: Product[]; variantLines: Product[];
  payments: Payment[]; zones: Zone[]; money: Money;
}
const PAY_ICON: Record<string, IconName> = { wave: 'phone', orange: 'phone', mtn: 'phone', moov: 'phone', cod: 'cash', card: 'card' };

export function buildModel(cfg: Cfg): Model {
  const store = cfg.store;
  const money = new Money(store.currency ?? 'XOF');
  const toProduct = (p: CfgProduct): Product => ({
    id: p.id, name: p.name, price: Math.max(0, money.round(p.price)), alt: str(p.alt).slice(0, 160), image: validImage(p.image),
  });
  const payments: Payment[] = [];
  PAYMENTS.forEach((p) => {
    if (cfg.payments[p.key] !== true) return;
    if (money.code !== 'XOF' && p.key !== 'card' && p.key !== 'cod') return;
    const hint = proofNumber(store.pay, p.key) ? PROOF_HINT : p.key === 'wave' && store.pay?.wave ? 'Vous payez avec le lien Wave de la boutique.' : p.hint;
    payments.push({ key: p.key, label: p.label, hint, icon: PAY_ICON[p.key] ?? 'card' });
  });
  // a store that chose no payment yet: the order is still taken here, paid on delivery (never « order on WhatsApp »)
  if (!payments.length) { const cod = PAYMENTS.find((p) => p.key === 'cod')!; payments.push({ key: cod.key, label: cod.label, hint: cod.hint, icon: 'cash' }); }
  const seen: Record<string, boolean> = {};
  const zones: Zone[] = cfg.zones.filter((z) => { const k = z.name.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; })
    .map((z) => ({ name: z.name, fee: Math.max(0, money.round(z.fee)) }));
  if (store.pickup?.on === true && !seen['retrait en boutique']) zones.push({ name: 'Retrait en boutique', fee: 0 });
  const wa = store.whatsapp.trim();
  return {
    name: store.name || 'Boutique', logo: store.logo ?? '', whatsapp: /^\+\d{8,15}$/.test(wa) ? wa : '',
    products: cfg.products.map(toProduct), variantLines: cfg.variantLines.map(toProduct), payments, zones, money,
  };
}

/* ------------------------------------------------------------------ the journey */

export const QTY_MIN = 1;
export const QTY_MAX = 20;
export type Cart = Record<string, number>;
export interface Form { first: string; phone: string; commune: string; address: string; pay: string; email?: string }
export interface Line { p: Product; qty: number; total: number }
export interface Journey { lines: Line[]; count: number; subtotal: number; zone: Zone | null; fee: number; total: number; pay: Payment | null; needZone: boolean; cart: Cart }
export type Page = 'cart' | 'checkout';
/** The cart of the page (unknown products dropped), its totals, the chosen zone and payment. */
export function journey(m: Model, rawCart: Cart, form: Form, page: Page): Journey {
  const byId: Record<string, Product> = {};
  m.products.forEach((p) => { if (!byId[p.id]) byId[p.id] = p; });
  m.variantLines.forEach((p) => { if (!byId[p.id]) byId[p.id] = p; });
  const cart: Cart = {};
  Object.keys(rawCart).forEach((id) => {
    if (!byId[id]) return;
    const q = Math.round(num(rawCart[id]) || 0);
    if (q >= QTY_MIN) cart[id] = clamp(q, QTY_MIN, QTY_MAX);
  });
  const lines = Object.keys(cart).map((id) => { const p = byId[id]!; return { p, qty: cart[id]!, total: m.money.round(p.price * cart[id]!) }; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = m.money.round(lines.reduce((a, l) => a + l.total, 0));
  const zone = m.zones.find((z) => z.name === form.commune) ?? (m.zones.length === 1 ? m.zones[0]! : null);
  const fee = zone ? zone.fee : 0;
  const pay = m.payments.find((p) => p.key === form.pay) ?? m.payments[0] ?? null;
  return { lines, count, subtotal, zone, fee, total: m.money.round(subtotal + fee), pay, cart, needZone: page === 'checkout' && !zone && m.zones.length > 0 && m.payments.length > 0 };
}

/* ------------------------------------------------------------------ the store's addresses */

export interface StoreRow {
  id?: string; slug: string; fiche: unknown; show_badge?: boolean; badge?: boolean; published?: boolean; published_at?: string | null;
  custom_domain?: string | null; domain_status?: string | null; updated_at?: string; preview?: boolean;
}
/** Her own address (the model site the old jehre.com/b/<boutique>… addresses send to): her verified domain, else
 *  <boutique>.store.jehre.com. The home, a product or one of her pages open there, exactly as jehre.com/b/… did. */
export function storeHome(row: StoreRow): string {
  const own = row.custom_domain && row.domain_status === 'verified' ? row.custom_domain : row.slug + '.store.jehre.com';
  return 'https://' + own;
}
export function hrefOf(row: StoreRow, page: 'home' | 'product' | 'cart' | 'checkout', id?: string | null): string {
  const enc = (v: string): string => encodeURIComponent(v);
  if (page === 'cart') return '/b/' + row.slug + '/panier/';
  if (page === 'checkout') return '/b/' + row.slug + '/paiement/';
  if (page === 'product' && id) return storeHome(row) + '/produits/' + enc(id);
  return storeHome(row) + '/';
}

/* ------------------------------------------------------------------ the page's <head> */

export function storeTitle(fiche: unknown, page: 'cart' | 'checkout'): string {
  const st = isObj(fiche) && isObj(fiche.store) ? fiche.store : {};
  const name = str(st.name).replace(/\s+/g, ' ').trim().slice(0, 80) || 'Boutique';
  return ((page === 'cart' ? 'Panier' : 'Commande') + ' · ' + name).slice(0, 120);
}
export function storeDescription(fiche: unknown): string {
  const cfg: Obj = isObj(fiche) ? fiche : {};
  const st: Obj = isObj(cfg.store) ? cfg.store : {};
  const seo: Obj = isObj(st.seo) ? st.seo : {};
  const line = (v: unknown, n: number): string => str(v).replace(/\s+/g, ' ').trim().slice(0, n);
  const city = line(st.city, 60);
  return line(seo.description, 160) || line(st.tagline, 160)
    || line((Array.isArray(cfg.sections) ? cfg.sections : []).map((s) => (isObj(s) && isObj(s.settings) ? (s.settings.subtitle || s.settings.text) : '')).filter(Boolean)[0], 160)
    || line('Boutique en ligne' + (city ? ' à ' + city : '') + ' : commandez sur WhatsApp, payez par mobile money ou à la livraison.', 160);
}
