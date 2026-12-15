import demoPhotos from './demoPhotos.json';
import { labelOf, variantKey, variantsOf } from './variants';
import demoPhotoLook from './demoPhotoLook.json';

/* The public store's cart, checkout and confirmation (jehre.com/b/<boutique>/panier/ and /paiement/): what the
   current site's store engine (creer/data.js + creer/render.js) computes for those pages, ported as it is, so the
   pages read the same fiche and look exactly the same:
     - normalize(fiche)      the fiche repaired the same way (data.js normalizeConfig), for the keys these pages read;
     - buildModel(cfg, dev)  everything the views draw (render.js buildModel): the template, the palette's colours
                             and the derived readable ones, the fonts, the products, the zones, the payments;
     - storeVars(m)          the CSS variables and data-* the root carries (render.js render);
     - journey(…)            the cart and the form of the page (render.js journey), and the money formats.
   The seller's own colours (theme.colors), her own fonts (theme.typography / customFonts), section colours and the
   Studio's element styles are not read here: no published store uses them on these pages (the palette's colours
   and the pair's fonts are then exactly what the current site shows). */

/* ------------------------------------------------------------------ small helpers */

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

/* ------------------------------------------------------------------ the catalogue (data.js) */

export const BADGES: Record<string, string> = { new: 'Nouveau', best: 'Best-seller', promo: 'Promo' };
export const PAYMENTS = [
  { key: 'wave', label: 'Wave', hint: 'Vous recevrez une demande de paiement sur votre numéro Wave.', status: 'Paiement Wave reçu' },
  { key: 'orange', label: 'Orange Money', hint: 'Validez le paiement sur votre téléphone.', status: 'Paiement Orange Money reçu' },
  { key: 'mtn', label: 'MTN MoMo', hint: 'Validez le paiement sur votre téléphone.', status: 'Paiement MTN MoMo reçu' },
  { key: 'moov', label: 'Moov Money', hint: 'Validez le paiement sur votre téléphone.', status: 'Paiement Moov Money reçu' },
  { key: 'cod', label: 'Paiement à la livraison', hint: 'Vous payez le livreur en espèces ou par mobile money à la réception.', status: 'À payer à la livraison' },
  { key: 'card', label: 'Carte bancaire', hint: 'Visa, Mastercard ou carte Djamo, aussi depuis le Canada, les États-Unis ou l’Europe.', status: 'Paiement par carte reçu' },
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
const PAY_ICON: Record<string, IconName> = { wave: 'phone', orange: 'phone', mtn: 'phone', moov: 'phone', cod: 'cash', card: 'card' };
const ART_KINDS = ['jar', 'bottle', 'bag', 'dress', 'tshirt', 'shoe', 'cap', 'jewel', 'hair', 'plate', 'basket', 'box'];
const RADII: Record<string, number> = { none: 0, soft: 10, round: 22 };
const SECTION_TYPES = ['announcement', 'hero', 'categories', 'products', 'about', 'reviews', 'delivery', 'whatsapp'];
const ANNOUNCEMENT_TEXT = 'Livraison rapide dans tout Abidjan · Paiement à la livraison';
export const COMMUNES = [
  { name: 'Abobo', fee: 2500 }, { name: 'Adjamé', fee: 2000 }, { name: 'Attécoubé', fee: 2500 }, { name: 'Cocody', fee: 1500 },
  { name: 'Koumassi', fee: 2000 }, { name: 'Marcory', fee: 1500 }, { name: 'Plateau', fee: 1500 }, { name: 'Port-Bouët', fee: 2500 },
  { name: 'Treichville', fee: 1500 }, { name: 'Yopougon', fee: 3000 }, { name: 'Bingerville', fee: 3000 },
];
type Tpl = 'plateau' | 'cocody' | 'treichville';
const TEMPLATES: Record<Tpl, { palette: string; fonts: string; radius: string; buttons: 'solid' | 'outline'; niche: string; sections: string[] }> = {
  plateau: { palette: 'sable', fonts: 'editorial', radius: 'none', buttons: 'solid', niche: 'fashion', sections: ['announcement', 'hero', 'categories', 'products', 'about', 'reviews', 'delivery', 'whatsapp'] },
  cocody: { palette: 'hibiscus', fonts: 'doux', radius: 'round', buttons: 'solid', niche: 'beauty', sections: ['announcement', 'hero', 'categories', 'products', 'reviews', 'about', 'delivery', 'whatsapp'] },
  treichville: { palette: 'nuit', fonts: 'audacieux', radius: 'none', buttons: 'solid', niche: 'shoes', sections: ['announcement', 'hero', 'products', 'whatsapp', 'categories', 'reviews', 'delivery', 'about'] },
};
interface Palette { bg: string; surface: string; text: string; muted: string; accent: string; onAccent: string; line: string }
const PALETTES: Record<string, Palette> = {
  sable: { bg: '#F5F4F0', surface: '#FFFFFF', text: '#111111', muted: '#5B5A56', accent: '#111111', onAccent: '#FFFFFF', line: 'rgba(17,17,17,0.13)' },
  karite: { bg: '#FFF1E7', surface: '#FFFFFF', text: '#2B1308', muted: '#77442B', accent: '#EE5A2A', onAccent: '#1F0B03', line: 'rgba(43,19,8,0.13)' },
  lagune: { bg: '#ECFBFB', surface: '#FFFFFF', text: '#052326', muted: '#2F5F63', accent: '#00BFCB', onAccent: '#04272B', line: 'rgba(5,35,38,0.13)' },
  hibiscus: { bg: '#FFEDF5', surface: '#FFFFFF', text: '#2E0618', muted: '#7D3556', accent: '#DE0F7B', onAccent: '#FFFFFF', line: 'rgba(46,6,24,0.12)' },
  indigo: { bg: '#EFF1FF', surface: '#FFFFFF', text: '#0C1342', muted: '#454E86', accent: '#3657FF', onAccent: '#FFFFFF', line: 'rgba(12,19,66,0.12)' },
  mangue: { bg: '#FFF7E1', surface: '#FFFFFF', text: '#261800', muted: '#6E5418', accent: '#FFB000', onAccent: '#261800', line: 'rgba(38,24,0,0.13)' },
  menthe: { bg: '#EAFBF1', surface: '#FFFFFF', text: '#05261A', muted: '#2F5E47', accent: '#14C46C', onAccent: '#05261A', line: 'rgba(5,38,26,0.13)' },
  nuit: { bg: '#0F100F', surface: '#1C1E1C', text: '#F4F5EF', muted: '#A6AB9F', accent: '#CCFF33', onAccent: '#0F100F', line: 'rgba(244,245,239,0.14)' },
};
const INTER = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
const FONT_PAIRS: Record<string, { display: string; weight: number; text: string; url: string }> = {
  editorial: { display: "'Playfair', 'Playfair Display', Georgia, 'Times New Roman', serif", weight: 600, text: INTER, url: 'https://fonts.googleapis.com/css2?family=Playfair:ital,opsz,wght@0,5..1200,400..700;1,5..1200,400..700&family=Inter:wght@400;500;600;700&display=swap' },
  moderne: { display: "'Montserrat', system-ui, -apple-system, 'Segoe UI', sans-serif", weight: 700, text: INTER, url: 'https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,600;0,700;1,700&family=Inter:wght@400;500;600;700&display=swap' },
  doux: { display: "'Onest', system-ui, -apple-system, 'Segoe UI', sans-serif", weight: 600, text: "'Onest', system-ui, -apple-system, 'Segoe UI', sans-serif", url: 'https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700&display=swap' },
  audacieux: { display: "'Unbounded', system-ui, -apple-system, 'Segoe UI', sans-serif", weight: 600, text: INTER, url: 'https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap' },
  classique: { display: "'EB Garamond', Garamond, Georgia, 'Times New Roman', serif", weight: 600, text: "'Fira Sans', system-ui, -apple-system, 'Segoe UI', sans-serif", url: 'https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,500;0,600;1,500&family=Fira+Sans:wght@400;500;600&display=swap' },
  simple: { display: "'Poppins', 'Montserrat', sans-serif", weight: 600, text: "'Poppins', 'Montserrat', sans-serif", url: 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&family=Montserrat:wght@400;600&display=swap' },
};
// the niches: their template, palette, example announcement and colours (only what these pages read)
const NICHES: Record<string, { template: Tpl; palette: string; announcement: string; name: string; tagline: string; art: string; color: string }> = {
  fashion: { template: 'plateau', palette: 'sable', announcement: 'Livraison en 24\u00A0h dans tout Abidjan · Retouche offerte', name: 'Maison Adjoa', tagline: 'Prêt-à-porter cousu à Abidjan', art: 'dress', color: '#E6D5BC' },
  hair: { template: 'cocody', palette: 'hibiscus', announcement: 'Pose offerte au salon d’Angré pour toute perruque achetée', name: 'Mariam Hair', tagline: 'Perruques et mèches, vérifiées une par une', art: 'hair', color: '#9C6B4E' },
  beauty: { template: 'cocody', palette: 'karite', announcement: 'Livraison offerte dès 20\u202F000\u00A0FCFA à Cocody', name: 'Awa Beauté', tagline: 'Soins naturels faits à Abidjan', art: 'jar', color: '#E9D8BD' },
  jewellery: { template: 'plateau', palette: 'indigo', announcement: 'Emballage cadeau offert sur chaque commande', name: 'Fatou Bijoux', tagline: 'Bijoux dorés et perles, faits main à Abidjan', art: 'jewel', color: '#D8B56B' },
  shoes: { template: 'treichville', palette: 'nuit', announcement: 'Échange de pointure gratuit sous 7\u00A0jours', name: 'Pointure 225', tagline: 'Sneakers et sandales, du 36 au 46', art: 'shoe', color: '#E8E6DF' },
  food: { template: 'treichville', palette: 'mangue', announcement: 'Commandez avant 10\u00A0h, vous êtes livré pour le déjeuner', name: 'Chez Aminata', tagline: 'Plats maison et traiteur, livrés à Abidjan', art: 'plate', color: '#F2D59B' },
  home: { template: 'plateau', palette: 'lagune', announcement: 'Livraison offerte dès 30\u202F000\u00A0FCFA dans tout Abidjan', name: 'Kouamé Déco', tagline: 'Déco et linge de maison, choisis avec soin', art: 'bottle', color: '#D7A98C' },
  crafts: { template: 'cocody', palette: 'menthe', announcement: 'Chaque pièce est unique · Envoi partout en Côte d’Ivoire', name: 'Atelier Yao', tagline: 'Artisanat ivoirien, fait main et durable', art: 'basket', color: '#D8C59A' },
};
const DEFAULT_PAGES = [
  { title: 'À propos', slug: 'a-propos', inMenu: true, inFooter: true },
  { title: 'Livraison et retours', slug: 'livraison-et-retours', inMenu: false, inFooter: true },
  { title: 'Contact', slug: 'contact', inMenu: true, inFooter: true },
  { title: 'Conditions de vente', slug: 'conditions-de-vente', inMenu: false, inFooter: true },
];

/* ------------------------------------------------------------------ pictures */

const IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const MEDIA_RE = /^https:\/\/aezchxfvzfoqlvzchqyk\.supabase\.co\/storage\/v1\/object\/public\/store-media\/[0-9a-f-]{36}\/[a-z0-9]{8,64}-(\d{2,4})\.(webp|jpg|png)$/;
const MODEL_IMG_RE = /^https:\/\/kreeative\.xyz\/concepts\/(?:michou|seve|soyeuse|anse)\/img\/[a-z0-9-]{1,60}\.(?:webp|jpg|png)$/;
const isImage = (v: unknown): v is string => typeof v === 'string' && ((v.length < 12000000 && IMAGE_RE.test(v)) || (v.length < 300 && MEDIA_RE.test(v)) || (v.length < 200 && MODEL_IMG_RE.test(v)));
const validImage = (v: unknown): string | null => (typeof v === 'string' && v.length < 300 && (MEDIA_RE.test(v) || MODEL_IMG_RE.test(v)) ? v : (typeof v === 'string' && v.length < 16000000 && IMAGE_RE.test(v) ? v.replace(/\s+/g, '') : null));
/** where the example photos are (the current site's creer/img/demo/, served on jehre.com) */
export const PHOTO_BASE = 'https://jehre.com/creer/img/demo/';
export interface DemoPhoto { id: string; src: string; alt: string; focus: string }
function photoInfo(id: unknown): DemoPhoto | null {
  if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return null;
  const file = (demoPhotos as Record<string, string>)[id];
  if (!file) return null;
  const look = (demoPhotoLook as Record<string, string[]>)[id] ?? [];
  return { id, src: PHOTO_BASE + file, focus: look[0] ?? '', alt: look[1] ?? '' };
}
/** srcset of a hosted photo (the widths creer/media.js made, up to the one in its name) */
export function srcsetOf(src: string): string {
  const m = MEDIA_RE.exec(src);
  if (!m) return '';
  const max = Number(m[1]);
  const ws = [640, 1280, 2048].filter((w) => w < max).concat([max]);
  if (ws.length < 2) return '';
  return ws.map((w) => src.replace(/-\d{2,4}\.(webp|jpg|png)$/, '-' + w + '.$1') + ' ' + w + 'w').join(', ');
}

/* ------------------------------------------------------------------ slugs */

function slugify(raw: unknown): string {
  let s = String(raw == null ? '' : raw).normalize('NFD');
  s = s.replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[œ]/g, 'oe').replace(/[æ]/g, 'ae').replace(/ß/g, 'ss')
    .replace(/[ɛ]/g, 'e').replace(/[ɔ]/g, 'o').replace(/[ŋ]/g, 'n').replace(/[ø]/g, 'o').replace(/[đ]/g, 'd').replace(/[ł]/g, 'l')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length > 60) { const cut = s.slice(0, 60); const at = cut.lastIndexOf('-'); s = (at >= 30 ? cut.slice(0, at) : cut).replace(/-+$/g, ''); }
  return s;
}
function freeSlug(base: string, used: Record<string, boolean>): string {
  const s = slugify(base) || 'page';
  if (!used[s]) return s;
  for (let k = 2; ; k++) { const tail = '-' + k; const c = s.slice(0, 60 - tail.length).replace(/-+$/g, '') + tail; if (!used[c]) return c; }
}
function assignIds<T extends { id: unknown }>(list: T[], prefix: string): T[] {
  const re = new RegExp('^' + prefix + '[1-9]\\d*$');
  const used: Record<string, boolean> = {};
  const pending: T[] = [];
  list.forEach((item) => { if (typeof item.id === 'string' && re.test(item.id) && !used[item.id]) used[item.id] = true; else { item.id = null; pending.push(item); } });
  let i = 1;
  pending.forEach((item) => { while (used[prefix + i]) i++; item.id = prefix + i; used[prefix + i] = true; });
  return list;
}

/* ------------------------------------------------------------------ normalize (data.js normalizeConfig) */

export interface CfgProduct { id: string; name: string; price: number; category: string; badge: string | null; art: string; color: string; description: string; image: string | null; photo: string | null; alt?: string }
export interface CfgPage { id: string; title: string; slug: string; inMenu: boolean; inFooter: boolean }
export interface CfgSection { id: string; type: string; enabled: boolean; settings: Obj }
export interface Cfg {
  template: Tpl;
  store: {
    name: string; tagline: string; whatsapp: string; city: string; niche: string | null; currency?: string;
    logo?: string | null; logoSize?: string | number; logoPosition?: string | null; showName?: boolean;
    pay?: { wave?: string; wavePhone?: string; orange?: string; mtn?: string; moov?: string };
    /** Paiements › Acompte: the percent paid now by mobile money, the rest on delivery */
    deposit?: number;
    pickup?: { on: true; address: string }; tracking?: { metaPixel?: string; ga4?: string };
    social?: Record<string, string>; seo?: { title?: string; description?: string; noindex?: boolean };
  };
  theme: { palette: string; fonts: string; radius: string; buttons: 'solid' | 'outline'; intensity: 'vivid' | 'soft' };
  payments: Record<string, boolean>;
  sections: CfgSection[];
  products: CfgProduct[];
  /** her variants as cart lines (`<product>--<variant>`, « Perruque — 20 pouces »): never shown as cards */
  variantLines: CfgProduct[];
  pages: CfgPage[];
}
function normalizeWhatsapp(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^(\+|00)/.test(s)) { const intl = s.replace(/^00/, '').replace(/\D/g, ''); return intl ? '+' + intl : ''; }
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (/^225\d{10}$/.test(digits)) return '+' + digits;
  return '+225' + digits;
}
function normColor(v: unknown, def: string): string {
  if (typeof v !== 'string') return def;
  const s = v.trim();
  const m3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m3) return ('#' + m3[1] + m3[1] + m3[2] + m3[2] + m3[3] + m3[3]).toUpperCase();
  const m6 = /^#?([0-9a-f]{6})$/i.exec(s);
  return m6 ? ('#' + m6[1]).toUpperCase() : def;
}
function normBadge(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  const s = v.trim().toLowerCase();
  if (BADGES[s]) return s;
  for (const k of Object.keys(BADGES)) if (BADGES[k]!.toLowerCase() === s) return k;
  return s === 'bestseller' || s === 'best seller' ? 'best' : null;
}
const SOCIAL_RE: Record<string, RegExp> = { instagram: /^[A-Za-z0-9._]{1,30}$/, tiktok: /^[A-Za-z0-9._]{2,24}$/, facebook: /^[A-Za-z0-9.\-]{2,80}$/ };
function socialHandle(kind: string, v: unknown): string | null {
  if (typeof v !== 'string' || !SOCIAL_RE[kind]) return null;
  const h = v.trim().replace(/^https?:\/\//i, '').replace(/^(www\.|m\.)/i, '').replace(/^(instagram\.com|tiktok\.com|facebook\.com|fb\.com)\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return SOCIAL_RE[kind]!.test(h) ? h : null;
}
const socialUrl = (kind: string, h: string): string => (kind === 'instagram' ? 'https://www.instagram.com/' + h + '/' : kind === 'tiktok' ? 'https://www.tiktok.com/@' + h : 'https://www.facebook.com/' + h);
function normLogoSize(v: unknown): string | number {
  if (typeof v === 'string') {
    const s = v.trim().toUpperCase();
    if (s === 'S' || s === 'M' || s === 'L') return s;
    if (!/^\d+(\s*px)?$/i.test(s)) return 'M';
    v = parseInt(s, 10);
  }
  if (typeof v !== 'number' || !isFinite(v)) return 'M';
  return Math.min(72, Math.max(24, Math.round(v)));
}

export function normalize(input: unknown): Cfg {
  const src: Obj = isObj(input) ? input : {};
  const ss: Obj = isObj(src.store) ? src.store : {};
  const nicheKnown = typeof ss.niche === 'string' && NICHES[ss.niche] ? ss.niche : null;
  const tpl: Tpl = typeof src.template === 'string' && src.template in TEMPLATES ? src.template as Tpl : (nicheKnown ? NICHES[nicheKnown]!.template : 'plateau');
  const tdef = TEMPLATES[tpl];
  const baseNiche = nicheKnown ?? tdef.niche;
  const bn = NICHES[baseNiche]!;
  const cur = currencyCode(ss.currency);
  const money = new Money(cur ?? 'XOF');
  const store: Cfg['store'] = {
    name: str(ss.name, bn.name), tagline: str(ss.tagline, bn.tagline), whatsapp: normalizeWhatsapp(str(ss.whatsapp, '')),
    city: str(ss.city, 'Abidjan'), niche: has(ss, 'niche') ? nicheKnown : baseNiche,
  };
  if (cur && cur !== 'XOF') store.currency = cur;
  if (has(ss, 'logo')) store.logo = isImage(ss.logo) && ss.logo.length <= 2000000 ? ss.logo.replace(/\s+/g, '') : null;
  if (has(ss, 'logoSize')) store.logoSize = normLogoSize(ss.logoSize);
  if (has(ss, 'logoPosition')) store.logoPosition = ss.logoPosition === 'left' || ss.logoPosition === 'center' ? ss.logoPosition : null;
  if (has(ss, 'showName')) store.showName = toBool(ss.showName, false);
  if (isObj(ss.seo)) {
    const seo: NonNullable<Cfg['store']['seo']> = {};
    const t = oneLine(ss.seo.title, 70), d = oneLine(ss.seo.description, 160);
    if (t) seo.title = t; if (d) seo.description = d; if (ss.seo.noindex === true) seo.noindex = true;
    if (Object.keys(seo).length) store.seo = seo;
  }
  if (isObj(ss.pay)) {
    const pay: NonNullable<Cfg['store']['pay']> = {}, sp = ss.pay;
    const wl = str(sp.wave, '').trim();
    if (/^https:\/\/pay\.wave\.com\/[^\s"'<>]{3,200}$/i.test(wl)) pay.wave = wl;
    (['wavePhone', 'orange', 'mtn', 'moov'] as const).forEach((k) => { const n = str(sp[k], '').replace(/[^\d+]/g, ''); if (/^\+?\d{8,15}$/.test(n)) pay[k] = n; });
    if (Object.keys(pay).length) store.pay = pay;
  }
  if (isObj(ss.deposit) && ss.deposit.on === true) { const d = Math.round(Number(ss.deposit.percent)); store.deposit = isFinite(d) ? Math.max(10, Math.min(90, d)) : 50; }
  if (isObj(ss.social)) {
    const soc: Record<string, string> = {};
    ['instagram', 'tiktok', 'facebook'].forEach((k) => { const h = socialHandle(k, (ss.social as Obj)[k]); if (h) soc[k] = h; });
    if (Object.keys(soc).length) store.social = soc;
  }
  if (isObj(ss.pickup) && ss.pickup.on === true) store.pickup = { on: true, address: oneLine(ss.pickup.address, 200) };
  if (isObj(ss.tracking)) {
    const trk: NonNullable<Cfg['store']['tracking']> = {};
    const px = String(ss.tracking.metaPixel || '').replace(/\D/g, ''), ga = String(ss.tracking.ga4 || '').trim().toUpperCase();
    if (/^\d{8,20}$/.test(px)) trk.metaPixel = px;
    if (/^G-[A-Z0-9]{4,15}$/.test(ga)) trk.ga4 = ga;
    if (Object.keys(trk).length) store.tracking = trk;
  }

  const st: Obj = isObj(src.theme) ? src.theme : {};
  const intensity = typeof st.intensity === 'string' && ['soft', 'douces'].includes(st.intensity.trim().toLowerCase()) ? 'soft' : 'vivid';
  const theme: Cfg['theme'] = {
    palette: typeof st.palette === 'string' && PALETTES[st.palette] ? st.palette : (nicheKnown ? bn.palette : tdef.palette),
    fonts: typeof st.fonts === 'string' && FONT_PAIRS[st.fonts] ? st.fonts : tdef.fonts,
    radius: typeof st.radius === 'string' && st.radius in RADII ? st.radius : tdef.radius,
    buttons: st.buttons === 'solid' || st.buttons === 'outline' ? st.buttons : tdef.buttons,
    intensity,
  };

  const sp: Obj = isObj(src.payments) ? src.payments : {};
  const payDefault: Record<string, boolean> = { wave: true, orange: true, mtn: true, moov: false, cod: true, card: false };
  const payments: Record<string, boolean> = {};
  PAYMENTS.forEach((p) => { payments[p.key] = toBool(sp[p.key], payDefault[p.key]!); });

  // the sections: the fiche's own, else the template's (with the niche's announcement)
  const srcSections: unknown[] = Array.isArray(src.sections) ? src.sections
    : tdef.sections.map((type, i) => ({ id: 's' + (i + 1), type, enabled: true, settings: type === 'announcement' ? { text: bn.announcement } : {} }));
  const sections: CfgSection[] = [];
  srcSections.forEach((s) => {
    if (!isObj(s) || typeof s.type !== 'string' || !SECTION_TYPES.includes(s.type)) return;
    const set: Obj = isObj(s.settings) ? s.settings : {};
    const settings: Obj = {};
    if (s.type === 'announcement') settings.text = str(set.text, ANNOUNCEMENT_TEXT);
    if (s.type === 'delivery') {
      const list = Array.isArray(set.zones) ? set.zones : COMMUNES.slice(0, 6);
      const fee = (v: unknown): number => { const n = money.toMoney(v); return n === null ? 1500 : clamp(n, 0, 100000); };
      settings.zones = list.filter(isObj).slice(0, 30).map((z) => ({ name: str(z.name, ''), fee: has(z, 'fee') ? fee(z.fee) : 1500 }));
    }
    sections.push({ id: s.id as string, type: s.type, enabled: toBool(s.enabled, true), settings });
  });
  assignIds(sections, 's');

  const products: CfgProduct[] = [];
  (Array.isArray(src.products) ? src.products : []).forEach((p) => {
    if (!isObj(p)) return;
    const price = money.toMoney(p.price);
    const out: CfgProduct = {
      id: p.id as string, name: str(p.name, '').trim(), price: price === null || price < 0 ? 0 : price, category: str(p.category, '').trim(),
      badge: normBadge(p.badge), art: typeof p.art === 'string' && ART_KINDS.includes(p.art) ? p.art : 'box', color: normColor(p.color, '#E9D8BD'),
      description: str(p.description, ''), image: isImage(p.image) ? p.image : null, photo: photoInfo(p.photo) ? p.photo as string : null,
    };
    if (has(p, 'alt')) { const a = oneLine(p.alt, 160); if (a) out.alt = a; }
    products.push(out);
  });
  assignIds(products, 'p');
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

  let pages: CfgPage[];
  if (!Array.isArray(src.pages)) pages = DEFAULT_PAGES.map((k, i) => ({ id: 'pg' + (i + 1), ...k }));
  else {
    pages = [];
    src.pages.forEach((pg) => {
      if (!isObj(pg) || pages.length >= 20) return;
      let title = str(pg.title, '').replace(/[\r\n\t]+/g, ' ');
      if (title.length > 60) title = title.slice(0, 60).replace(/[\uD800-\uDBFF]$/, '');
      pages.push({ id: pg.id as string, title, slug: typeof pg.slug === 'string' ? pg.slug : '', inMenu: toBool(pg.inMenu, false), inFooter: toBool(pg.inFooter, true) });
    });
    assignIds(pages, 'pg');
    const used: Record<string, boolean> = {};
    pages.forEach((pg) => { const own = slugify(pg.slug); pg.slug = freeSlug(own || pg.title, used); used[pg.slug] = true; });
  }
  return { template: tpl, store, theme, payments, sections, products, variantLines, pages };
}

/* ------------------------------------------------------------------ colours (render.js) */

function parseHex(h: unknown): [number, number, number] | null {
  if (typeof h !== 'string') return null;
  let s = h.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb: number[]): string => '#' + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const validHex = (h: unknown): string | null => { const p = parseHex(h); return p ? toHex(p) : null; };
function mix(a: string, b: string, t: number): string {
  const A = parseHex(a) ?? [0, 0, 0], B = parseHex(b) ?? [255, 255, 255];
  return toHex(A.map((v, i) => v + (B[i]! - v) * t));
}
function rgbToHsl(rgb: number[]): [number, number, number] {
  const r = rgb[0]! / 255, g = rgb[1]! / 255, b = rgb[2]! / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const dd = max - min;
  const s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
  let h: number;
  if (max === r) h = (g - b) / dd + (g < b ? 6 : 0); else if (max === g) h = (b - r) / dd + 2; else h = (r - g) / dd + 4;
  return [h / 6, s, l];
}
function hslToRgb(h: number, s: number, l: number): number[] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}
function shade(hex: string, dl: number, ds = 0): string {
  const hsl = rgbToHsl(parseHex(hex) ?? [200, 200, 200]);
  return toHex(hslToRgb(hsl[0], clamp(hsl[1] + ds, 0, 1), clamp(hsl[2] + dl, 0.07, 0.97)));
}
function lum(hex: string): number {
  const c = parseHex(hex) ?? [0, 0, 0];
  const f = (v: number): number => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function contrast(a: string, b: string): number { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function readable(fg: string, bgs: string[], min: number, lighten: boolean): string {
  const hsl = rgbToHsl(parseHex(fg) ?? [0, 0, 0]);
  let out = validHex(fg) ?? '#000000';
  for (let i = 0; i < 48; i++) {
    if (bgs.every((b) => contrast(out, b) >= min)) return out;
    hsl[2] = clamp(hsl[2] + (lighten ? 0.02 : -0.02), 0, 1);
    out = toHex(hslToRgb(hsl[0], hsl[1], hsl[2]));
  }
  return out;
}
function vividColors(c: Palette, dark: boolean) {
  const ahsl = rgbToHsl(parseHex(c.accent) ?? [0, 0, 0]);
  const neutral = ahsl[1] < 0.25 || ahsl[2] < 0.13 || ahsl[2] > 0.92;
  let tint: string, tintStrong: string;
  if (neutral) { tint = shade(c.bg, dark ? 0.07 : -0.055, 0.1); tintStrong = shade(c.bg, dark ? 0.13 : -0.11, 0.16); }
  else if (dark) { tint = c.surface; tintStrong = mix(c.surface, c.text, 0.07); }
  else { tint = mix(c.bg, c.accent, 0.13); tintStrong = mix(c.bg, c.accent, 0.3); }
  const surfaces = [c.bg, c.surface, tint, tintStrong];
  const soft = mix(c.accent, c.onAccent, 0.84);
  return {
    tint, tintStrong,
    accentText: readable(c.accent, surfaces, 4.5, dark),
    mutedTint: readable(c.muted, [tint, c.surface, c.bg], 4.5, dark),
    mutedStrong: readable(c.muted, [tintStrong], 4.5, dark),
    onAccentSoft: contrast(soft, c.accent) >= 4.5 ? soft : c.onAccent,
    fieldLine: readable(mix(c.surface, c.muted, 0.7), [c.surface, c.bg], 3, dark),
  };
}
// the tile behind a product illustration (soft or vivid)
function tileColors(hex: string, vivid: boolean): { tile: string; hi: string } {
  const hsl = rgbToHsl(parseHex(hex) ?? [233, 216, 189]);
  const L = hsl[2], S = hsl[1];
  if (vivid) {
    const s = S < 0.04 ? S : clamp(S * 1.3 + 0.14, 0, 0.82);
    const tl = L > 0.78 ? L - 0.14 : clamp(L + (0.8 - L) * 0.42, 0.3, 0.8);
    return { tile: toHex(hslToRgb(hsl[0], s, tl)), hi: toHex(hslToRgb(hsl[0], s * 0.9, Math.min(0.94, tl + 0.08))) };
  }
  const tl = L > 0.8 ? L - 0.075 : L + (0.93 - L) * 0.62;
  return { tile: toHex(hslToRgb(hsl[0], S * 0.72, tl)), hi: toHex(hslToRgb(hsl[0], S * 0.6, Math.min(0.975, tl + 0.055))) };
}
const inkOn = (bg: string): string => (contrast('#15120E', bg) >= contrast('#FFFFFF', bg) ? '#15120E' : '#FFFFFF');
export function tileStyle(color: string, vivid: boolean): Record<string, string> {
  const t = tileColors(color, vivid);
  return { '--tile': t.tile, '--tile-hi': t.hi, '--ink': inkOn(t.tile) };
}

/* ------------------------------------------------------------------ icons and illustrations (render.js) */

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
  back: '<path d="M19.5 12h-15M10.5 6l-6 6 6 6"/>',
  chevron: '<path d="M9.5 5.5l6.5 6.5-6.5 6.5"/>',
  down: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
  phone: '<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.6 17.9h2.8"/>',
  cash: '<rect x="2.8" y="6.5" width="18.4" height="11" rx="1.8"/><circle cx="12" cy="12" r="2.6"/><path d="M6.2 9.6v4.8M17.8 9.6v4.8"/>',
  card: '<rect x="2.8" y="5.5" width="18.4" height="13" rx="2"/><path d="M2.8 9.8h18.4M6.5 15h4"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.6V12l3 2"/>',
};
export type IconName = keyof typeof ICONS;

function shadeSet(color: string) {
  const c = validHex(color) ?? '#E9D8BD';
  return { c, d1: shade(c, -0.11, 0.02), d2: shade(c, -0.22, 0.04), d3: shade(c, -0.36, 0.04), l1: shade(c, 0.07), l2: shade(c, 0.15), w: mix(c, '#FFFFFF', 0.8) };
}
type Sh = ReturnType<typeof shadeSet>;
const SH = (cx: number, cy: number, rx: number, ry: number): string => '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="#000" fill-opacity=".11"/>';
const HI = 'fill="#fff" fill-opacity=".32"';
const ART: Record<string, (p: Sh) => string> = {
  jar: (p) => SH(100, 214, 64, 7) + '<rect x="46" y="116" width="108" height="97" rx="20" fill="' + p.c + '"/><path d="M46 140v-4c0-11 9-20 20-20h68c11 0 20 9 20 20v4z" fill="' + p.d1 + '" fill-opacity=".5"/><rect x="138" y="128" width="16" height="78" rx="8" fill="' + p.d1 + '" fill-opacity=".35"/><rect x="40" y="84" width="120" height="42" rx="12" fill="' + p.d2 + '"/><rect x="48" y="89" width="104" height="6" rx="3" fill="#fff" fill-opacity=".18"/><rect x="40" y="114" width="120" height="6" fill="' + p.d3 + '" fill-opacity=".35"/><rect x="64" y="148" width="72" height="46" rx="9" fill="' + p.w + '"/><rect x="76" y="161" width="48" height="6" rx="3" fill="' + p.d2 + '"/><rect x="84" y="174" width="32" height="5" rx="2.5" fill="' + p.d1 + '"/><rect x="55" y="140" width="8" height="60" rx="4" ' + HI + '/>',
  bottle: (p) => SH(100, 215, 48, 6.5) + '<rect x="62" y="100" width="76" height="114" rx="24" fill="' + p.c + '"/><rect x="120" y="112" width="18" height="90" rx="9" fill="' + p.d1 + '" fill-opacity=".4"/><rect x="86" y="82" width="28" height="26" rx="5" fill="' + p.d1 + '"/><rect x="77" y="42" width="46" height="46" rx="10" fill="' + p.d3 + '"/><rect x="77" y="56" width="46" height="4" fill="#000" fill-opacity=".14"/><rect x="77" y="68" width="46" height="4" fill="#000" fill-opacity=".14"/><rect x="84" y="47" width="6" height="34" rx="3" fill="#fff" fill-opacity=".16"/><rect x="74" y="134" width="52" height="58" rx="8" fill="' + p.w + '"/><circle cx="100" cy="152" r="7" fill="' + p.d1 + '"/><rect x="84" y="166" width="32" height="5" rx="2.5" fill="' + p.d2 + '"/><rect x="89" y="177" width="22" height="4" rx="2" fill="' + p.d1 + '"/><rect x="69" y="112" width="8" height="88" rx="4" ' + HI + '/>',
  bag: (p) => SH(100, 216, 70, 7.5) + '<path d="M72 120V96a28 28 0 0 1 56 0v24" fill="none" stroke="' + p.d3 + '" stroke-width="9" stroke-linecap="round"/><path d="M46 110h108l12 94a10 10 0 0 1-10 11H44a10 10 0 0 1-10-11z" fill="' + p.c + '"/><path d="M138 110h16l12 94a10 10 0 0 1-10 11h-12z" fill="' + p.d1 + '" fill-opacity=".45"/><path d="M46 110h108l2.4 20H43.6z" fill="' + p.d1 + '"/><rect x="88" y="122" width="24" height="18" rx="5" fill="' + p.d3 + '"/><rect x="94" y="128" width="12" height="6" rx="3" fill="' + p.l2 + '"/><path d="M64 150h72" stroke="' + p.d1 + '" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 7" fill="none"/><rect x="54" y="140" width="8" height="62" rx="4" ' + HI + '/><path d="M72 120v-8M128 120v-8" stroke="' + p.d3 + '" stroke-width="9" stroke-linecap="round"/>',
  dress: (p) => SH(100, 219, 62, 7) + '<path d="M93 34a7 7 0 1 1 7 7v7" fill="none" stroke="' + p.d3 + '" stroke-width="4" stroke-linecap="round"/><path d="M100 48L60 68h80z" fill="none" stroke="' + p.d3 + '" stroke-width="4" stroke-linejoin="round"/><path d="M78 64h11c3 10 7 15 11 15s8-5 11-15h11l4 40c-4 4-5 9-3 14l38 88c-18 9-40 13-61 13s-43-4-61-13l38-88c2-5 1-10-3-14z" fill="' + p.c + '"/><path d="M74 104c8 5 17 7 26 7s18-2 26-7l-1 16c-8 4-16 6-25 6s-17-2-25-6z" fill="' + p.d1 + '"/><path d="M100 126v94M84 126l-22 86M116 126l22 86" stroke="' + p.d1 + '" stroke-width="2.5" stroke-opacity=".55" fill="none"/><path d="M120 126l38 82c-6 3-12 5-19 7l-21-89z" fill="' + p.d1 + '" fill-opacity=".35"/><path d="M80 72l3 28" stroke="#fff" stroke-opacity=".4" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="118" r="4" fill="' + p.l2 + '"/>',
  tshirt: (p) => SH(100, 215, 64, 7) + '<path d="M72 62l18-7c3 10 6 14 10 14s7-4 10-14l18 7 38 23-14 30-17-8v95c0 3-2 5-5 5H68c-3 0-5-2-5-5v-95l-17 8-14-30z" fill="' + p.c + '"/><path d="M90 55c3 10 6 14 10 14s7-4 10-14c-3-1.6-6.5-2.4-10-2.4s-7 .8-10 2.4z" fill="' + p.d2 + '"/><path d="M32 85l14 30 9.5-4.5L41.5 80.6z" fill="' + p.d1 + '" fill-opacity=".7"/><path d="M168 85l-14 30-9.5-4.5 14-29.9z" fill="' + p.d1 + '" fill-opacity=".7"/><path d="M118 99l19 9v95c0 3-2 5-5 5h-14z" fill="' + p.d1 + '" fill-opacity=".38"/><path d="M90 55c3 10 6 14 10 14s7-4 10-14" fill="none" stroke="' + p.d1 + '" stroke-width="4.5" stroke-linecap="round"/><rect x="108" y="92" width="18" height="20" rx="3" fill="' + p.d1 + '" fill-opacity=".6"/><path d="M76 92v100" stroke="#fff" stroke-opacity=".3" stroke-width="7" stroke-linecap="round"/>',
  shoe: (p) => SH(102, 172, 86, 7) + '<path d="M14 140h170c6 0 9 4 7 10-3 9-10 14-20 14H30c-10 0-16-6-16-14z" fill="' + p.w + '"/><path d="M15.5 155H190c-4 6-10 9-19 9H30c-8 0-12.5-3-14.5-9z" fill="' + p.d2 + '" fill-opacity=".55"/><path d="M24 147.5h156" stroke="' + p.d1 + '" stroke-width="2" stroke-dasharray="3 5" stroke-opacity=".7"/><path d="M18 140l4-38c1-9 6-14 15-14h22c7 0 11 3 15 9 10 15 22 22 40 24l34 5c22 3 33 6 36 14z" fill="' + p.c + '"/><path d="M150 126.3c20 3 30 6 34 13.7h-30c-.5-5-2-9.5-4-13.7z" fill="' + p.l1 + '"/><path d="M22 102c1-9 6-14 15-14h6l-4 52H18z" fill="' + p.d1 + '"/><path d="M72 95c10 15 22 23 42 26l6 19c-28 0-50-9-62-26z" fill="' + p.d1 + '" fill-opacity=".5"/><path d="M80 104l10-7M90 112l10-7M101 118l10-6" stroke="' + p.w + '" stroke-width="4.5" stroke-linecap="round"/><path d="M30 91c10-5 20-5 30 0" stroke="' + p.d3 + '" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M48 129h66" stroke="' + p.d2 + '" stroke-width="4" stroke-linecap="round" stroke-opacity=".5"/><path d="M30 106v24" stroke="#fff" stroke-opacity=".3" stroke-width="6" stroke-linecap="round"/>',
  cap: (p) => SH(102, 184, 76, 7) + '<path d="M38 160c-3-48 24-78 62-78 36 0 58 28 56 66z" fill="' + p.c + '"/><path d="M100 82c24 4 46 24 56 66l-46 6c-2-30-5-52-10-72z" fill="' + p.l1 + '"/><path d="M100 82c-7 24-9 50-7 76M100 82c-26 12-42 40-46 78" stroke="' + p.d1 + '" stroke-width="2.5" fill="none" stroke-opacity=".8"/><path d="M38 160c-1-14 0-26 4-38 6 20 12 30 24 36z" fill="' + p.d1 + '" fill-opacity=".45"/><circle cx="72" cy="116" r="3" fill="' + p.d2 + '"/><circle cx="124" cy="104" r="3" fill="' + p.d2 + '"/><ellipse cx="100" cy="83" rx="9" ry="4.5" fill="' + p.d2 + '"/><path d="M38 160l118-12" stroke="' + p.d2 + '" stroke-width="5" stroke-linecap="round"/><path d="M126 150c24-7 50-7 68 2 5 3 3 9-3 10-26 5-50 4-68-2z" fill="' + p.d2 + '"/><path d="M136 152c18-4 36-4 50 0" stroke="#fff" stroke-opacity=".22" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M58 132c4-16 12-28 22-36" stroke="#fff" stroke-opacity=".35" stroke-width="6" stroke-linecap="round" fill="none"/>',
  jewel: (p) => {
    let beads = '';
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      if (Math.abs(t - 0.5) < 0.03) continue;
      const x = (1 - t) * (1 - t) * 46 + 2 * (1 - t) * t * 100 + t * t * 154;
      const y = (1 - t) * (1 - t) * 52 + 2 * (1 - t) * t * 206 + t * t * 52;
      const big = i % 2 === 0;
      beads += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (big ? 6.2 : 3.4) + '" fill="' + (big ? p.c : p.d2) + '"/>';
      if (big) beads += '<circle cx="' + (x - 1.8).toFixed(1) + '" cy="' + (y - 1.8).toFixed(1) + '" r="1.8" fill="#fff" fill-opacity=".45"/>';
    }
    return SH(100, 222, 34, 5) + beads + '<circle cx="100" cy="134" r="6" fill="none" stroke="' + p.d3 + '" stroke-width="3.5"/><path d="M100 141l25 24-25 45-25-45z" fill="' + p.c + '"/><path d="M100 141l25 24-25 7z" fill="' + p.l2 + '"/><path d="M100 141l-25 24 25 7z" fill="' + p.l1 + '"/><path d="M75 165l25 7v38z" fill="' + p.d1 + '"/><path d="M125 165l-25 7v38z" fill="' + p.d2 + '"/><path d="M146 150l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5z" fill="' + p.l2 + '"/><path d="M56 182l1.6 4.4 4.4 1.6-4.4 1.6-1.6 4.4-1.6-4.4-4.4-1.6 4.4-1.6z" fill="' + p.l1 + '"/>';
  },
  hair: (p) => SH(100, 224, 58, 6) + '<path d="M50 224c4-20 24-30 50-30s46 10 50 30z" fill="#E4D4C3"/><path d="M88 150h24v48c-4 2-8 3-12 3s-8-1-12-3z" fill="#EADCCD"/><path d="M100 44c-40 0-58 30-58 70 0 30-6 54-13 76 11 9 26 11 38 6 4-24 8-48 6-72h54c-2 24 2 48 6 72 12 5 27 3 38-6-7-22-13-46-13-76 0-40-18-70-58-70z" fill="' + p.c + '"/><ellipse cx="100" cy="128" rx="25" ry="32" fill="#F2E8DD"/><path d="M76 110c-3 22-1 44 6 62M124 110c3 22 1 44-6 62" stroke="' + p.d2 + '" stroke-width="4" stroke-linecap="round" fill="none" stroke-opacity=".45"/><path d="M100 44c-34 0-52 24-54 60 13-17 30-27 52-28 18-1 36 7 52 24-2-34-17-56-50-56z" fill="' + p.c + '"/><path d="M48 110c10-21 31-33 58-31-17 8-27 21-31 39-8-6-18-9-27-8z" fill="' + p.d1 + '"/><path d="M57 124c-5 22 4 38-3 64M66 118c-3 26 4 44 0 72M143 124c5 22-4 38 3 64M134 118c3 26-4 44 0 72" stroke="' + p.d2 + '" stroke-width="2.5" stroke-linecap="round" fill="none" stroke-opacity=".6"/><path d="M80 58c12-7 27-8 40-3" stroke="' + p.l2 + '" stroke-width="5" stroke-linecap="round" fill="none" stroke-opacity=".85"/>',
  plate: (p) => '<path d="M82 62c-7 8-7 15 0 22s7 14 0 22M108 54c-7 8-7 15 0 22s7 14 0 22" fill="none" stroke="' + p.d2 + '" stroke-width="4" stroke-linecap="round" stroke-opacity=".35"/><ellipse cx="100" cy="174" rx="84" ry="24" fill="#000" fill-opacity=".1"/><ellipse cx="100" cy="166" rx="82" ry="35" fill="' + shade(p.w, -0.08) + '"/><ellipse cx="100" cy="161" rx="82" ry="35" fill="' + p.w + '"/><ellipse cx="100" cy="161" rx="60" ry="24" fill="' + mix(p.w, p.c, 0.28) + '"/><path d="M54 162c2-34 22-50 46-50s44 16 46 50c-14 6-30 9-46 9s-32-3-46-9z" fill="' + p.c + '"/><path d="M100 112c24 0 44 16 46 50-8 3-16 5-25 7 6-22-4-46-21-57z" fill="' + p.d1 + '" fill-opacity=".45"/><ellipse cx="128" cy="146" rx="25" ry="12" transform="rotate(-20 128 146)" fill="' + p.d2 + '"/><path d="M114 146l8-8M124 150l9-9M134 152l7-8" stroke="' + p.d3 + '" stroke-width="2.5" stroke-linecap="round"/><circle cx="76" cy="140" r="2.6" fill="' + p.l2 + '"/><circle cx="88" cy="128" r="2.6" fill="' + p.l2 + '"/><circle cx="72" cy="154" r="2.6" fill="' + p.l2 + '"/><circle cx="96" cy="142" r="2.6" fill="' + p.l2 + '"/><circle cx="84" cy="150" r="2.6" fill="' + p.l2 + '"/><circle cx="104" cy="124" r="2.6" fill="' + p.l2 + '"/><path d="M80 118c-8-2-14 2-16 8 8 2 14-2 16-8zM92 113c-3-7-10-9-16-6 3 7 10 9 16 6z" fill="#6F9A4E"/>',
  basket: (p) => {
    const leftX = (y: number): number => 42 + (y - 116) * (10 / 92);
    let weave = '';
    for (let r = 0; r < 5; r++) {
      const y = 130 + r * 17;
      const xl = leftX(y) + 2, xr = 200 - xl;
      weave += '<path d="M' + xl.toFixed(1) + ' ' + y + 'H' + xr.toFixed(1) + '" stroke="' + p.d1 + '" stroke-width="3" stroke-opacity=".7"/>';
      for (let x = xl + (r % 2 ? 9 : 2); x < xr - 6; x += 14) weave += '<rect x="' + x.toFixed(1) + '" y="' + (y + 4) + '" width="6" height="9" rx="3" fill="' + p.l1 + '"/>';
    }
    return SH(100, 216, 66, 7) + '<path d="M58 118c0-44 18-66 42-66s42 22 42 66" fill="none" stroke="' + p.d2 + '" stroke-width="9" stroke-linecap="round"/><path d="M42 116h116l-11 90c-1 5-5 8-10 8H63c-5 0-9-3-10-8z" fill="' + p.c + '"/>' + weave + '<path d="M136 116h22l-11 90c-1 5-5 8-10 8h-15z" fill="' + p.d1 + '" fill-opacity=".3"/><rect x="34" y="106" width="132" height="18" rx="8" fill="' + p.d2 + '"/><rect x="42" y="109" width="116" height="4" rx="2" fill="#fff" fill-opacity=".2"/>';
  },
  box: (p) => SH(100, 215, 66, 7) + '<rect x="48" y="118" width="104" height="96" rx="6" fill="' + p.c + '"/><path d="M122 118h24a6 6 0 0 1 6 6v84a6 6 0 0 1-6 6h-24z" fill="' + p.d1 + '" fill-opacity=".4"/><rect x="40" y="98" width="120" height="28" rx="6" fill="' + p.d1 + '"/><rect x="40" y="122" width="120" height="5" fill="#000" fill-opacity=".1"/><rect x="91" y="98" width="18" height="116" fill="' + p.d3 + '"/><path d="M100 98c-10-20-34-28-38-14-3 9 14 15 38 14z" fill="' + p.d3 + '"/><path d="M100 98c10-20 34-28 38-14 3 9-14 15-38 14z" fill="' + p.d3 + '"/><path d="M100 98c-6-11-22-17-26-9" stroke="#fff" stroke-opacity=".22" stroke-width="3" stroke-linecap="round" fill="none"/><rect x="93" y="91" width="14" height="13" rx="4" fill="' + p.d2 + '"/><rect x="57" y="134" width="8" height="70" rx="4" ' + HI + '/>',
};
const ART_FIT: Record<string, string> = { jar: 'translate(0 -14)', bag: 'translate(0 -10)', tshirt: 'translate(0 -6)', cap: 'translate(-12 -8)', box: 'translate(0 -12)', hair: 'translate(0 -8)', basket: 'translate(0 -6)' };
/** the inside of a product illustration's <svg viewBox="0 0 200 250"> */
export function artInner(kind: string, color: string): string {
  const k = ART[kind] ? kind : 'box';
  const inner = ART[k]!(shadeSet(validHex(color) ?? '#E9D8BD'));
  return ART_FIT[k] ? '<g transform="' + ART_FIT[k] + '">' + inner + '</g>' : inner;
}

/* ------------------------------------------------------------------ the model (render.js buildModel) */

export interface Product { id: string; name: string; price: number | null; category: string; badge: string | null; art: string; color: string; alt: string; image: string | null; photo: DemoPhoto | null }
export interface Zone { name: string; fee: number | null }
export interface Payment { key: string; label: string; hint: string; status: string; icon: IconName }
export interface Brand { logo: string; showName: boolean; size: string | number; position: string; positionSet: boolean }
export interface Model {
  tpl: Tpl; device: 'phone' | 'desktop'; buttons: 'solid' | 'outline'; dark: boolean; intensity: 'vivid' | 'soft'; vivid: boolean;
  colors: Palette; v: ReturnType<typeof vividColors>; accentInk: string; accentSoft: string; errorInk: string; textSoft: string;
  radius: number; fontDisplay: string; fontText: string; displayWeight: number; fontUrl: string;
  rawName: string; name: string; tagline: string; city: string; whatsapp: string; brand: Brand | null;
  social: { kind: 'instagram' | 'tiktok' | 'facebook'; url: string; label: string }[];
  products: Product[]; variantLines: Product[]; pages: (CfgPage & { title: string })[]; payments: Payment[]; zones: Zone[];
  announcements: { id: string; text: string }[]; money: Money;
}
const LOGO_SIZES: Record<string, { phone: number; desktop: number }> = { S: { phone: 28, desktop: 34 }, M: { phone: 36, desktop: 46 }, L: { phone: 46, desktop: 60 } };
export function logoHeight(size: string | number, device: string): number {
  const s = normLogoSize(size);
  const phone = device !== 'desktop';
  if (typeof s === 'string') return LOGO_SIZES[s]![phone ? 'phone' : 'desktop'];
  return phone ? Math.max(24, Math.round(s * 0.8)) : s;
}
const LOGO_DEFAULT_POSITION: Record<Tpl, string> = { plateau: 'center', cocody: 'left', treichville: 'left' };

export function buildModel(cfg: Cfg, device: 'phone' | 'desktop'): Model {
  const tpl = cfg.template;
  const theme = cfg.theme;
  const pal = PALETTES[theme.palette] ?? PALETTES.sable!;
  const colors: Palette = { ...pal };
  const pair = FONT_PAIRS[theme.fonts] ?? FONT_PAIRS.editorial!;
  const store = cfg.store;
  const money = new Money(store.currency ?? 'XOF');
  const wa = store.whatsapp.trim();
  const toProduct = (p: CfgProduct, i: number): Product => {
    const mine = validImage(p.image);
    const photo = mine ? null : photoInfo(p.photo);
    return {
      id: p.id || 'p' + (i + 1), name: p.name.trim(), price: Math.max(0, money.round(p.price)), category: p.category.trim(),
      badge: p.badge && BADGES[p.badge] ? p.badge : null, art: ART[p.art] ? p.art : 'box', color: validHex(p.color) ?? '#E9D8BD',
      alt: str(p.alt).replace(/\s+/g, ' ').trim().slice(0, 160), image: mine ?? (photo ? photo.src : null), photo,
    };
  };
  const products: Product[] = cfg.products.map(toProduct);
  const variantLines: Product[] = (cfg.variantLines ?? []).map(toProduct);
  const sections = cfg.sections.filter((s) => s.enabled);
  const payments: Payment[] = [];
  PAYMENTS.forEach((p) => {
    if (cfg.payments[p.key] !== true) return;
    if (money.code !== 'XOF' && p.key !== 'card' && p.key !== 'cod') return;
    const hint = proofNumber(cfg.store.pay, p.key) ? PROOF_HINT : p.key === 'wave' && cfg.store.pay?.wave ? 'Vous payez avec le lien Wave de la boutique.' : p.hint;
    payments.push({ key: p.key, label: p.label, hint, status: p.status, icon: PAY_ICON[p.key] ?? 'card' });
  });
  // the zones: the delivery section's (an enabled one first), else Abidjan's communes, then « Retrait en boutique »
  const zoneList = (s: CfgSection): Zone[] => ((s.settings.zones as { name: string; fee: number }[] | undefined) ?? COMMUNES.slice(0, 6)).map((z) => {
    const fee = num(z.fee);
    return { name: str(z.name).replace(/\s+/g, ' ').trim(), fee: fee === null ? null : Math.max(0, Math.round(fee)) };
  }).filter((z) => z.name);
  const del = cfg.sections.filter((s) => s.type === 'delivery');
  const ordered = del.filter((s) => s.enabled).concat(del.filter((s) => !s.enabled));
  let zones: Zone[] = [];
  for (let i = 0; i < ordered.length && !zones.length; i++) zones = zoneList(ordered[i]!);
  if (!zones.length) zones = COMMUNES.map((z) => ({ name: z.name, fee: z.fee }));
  const seen: Record<string, boolean> = {};
  zones = zones.filter((z) => { const k = z.name.toLowerCase(); if (seen[k]) return false; seen[k] = true; return true; });
  if (store.pickup?.on === true && !seen['retrait en boutique']) zones.push({ name: 'Retrait en boutique', fee: 0 });

  const usedPg: Record<string, boolean> = {};
  const pages: Model['pages'] = [];
  cfg.pages.forEach((p, i) => {
    const id = p.id.trim() || 'pg' + (i + 1);
    if (usedPg[id]) return;
    usedPg[id] = true;
    const title = p.title.replace(/\s+/g, ' ').trim().slice(0, 120);
    pages.push({ ...p, id, title, slug: slugify(p.slug.trim() || title) });
  });

  const dark = lum(colors.bg) < 0.18;
  const vivid = theme.intensity !== 'soft';
  const v = vividColors(colors, dark);
  const accentSoft = mix(colors.surface, colors.accent, dark ? 0.2 : 0.14);
  const accentInk = vivid ? readable(v.accentText, [accentSoft], 4.5, dark)
    : (contrast(colors.accent, colors.bg) >= 4.5 ? readable(colors.accent, [colors.bg, colors.surface, accentSoft], 4.5, dark) : colors.text);
  const logo = store.logo ?? null;
  const pos = store.logoPosition === 'left' || store.logoPosition === 'center' ? store.logoPosition : null;
  const brand: Brand | null = logo || pos ? { logo: logo ?? '', showName: !!logo && store.showName === true, size: store.logoSize ?? 'M', position: pos ?? LOGO_DEFAULT_POSITION[tpl], positionSet: !!pos } : null;
  const LABEL: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
  const social = (['instagram', 'tiktok', 'facebook'] as const).map((k) => {
    const h = socialHandle(k, store.social?.[k]);
    return h ? { kind: k, url: socialUrl(k, h), label: LABEL[k] + ' · ' + (k === 'facebook' ? h : '@' + h) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  const announcements: Model['announcements'] = [];
  for (let i = 0; i < sections.length && sections[i]!.type === 'announcement'; i++) announcements.push({ id: sections[i]!.id, text: str(sections[i]!.settings.text) });

  return {
    tpl, device, buttons: theme.buttons, dark, intensity: vivid ? 'vivid' : 'soft', vivid, colors, v, accentInk, accentSoft,
    errorInk: dark ? '#FF8A80' : '#B3261E', textSoft: mix(colors.bg, colors.text, 0.82),
    radius: clamp(RADII[theme.radius] ?? 0, 0, 40), fontDisplay: pair.display, fontText: pair.text, displayWeight: pair.weight, fontUrl: pair.url,
    rawName: store.name.trim(), name: store.name.trim() || 'Votre boutique', tagline: store.tagline.trim(), city: store.city.trim(),
    whatsapp: /^\+\d{8,15}$/.test(wa) ? wa : '', brand, social, products, variantLines, pages, payments, zones, announcements, money,
  };
}

/** The root's CSS variables and data-* (render.js render). */
export function storeVars(m: Model): { vars: Record<string, string>; data: Record<string, string> } {
  const c = m.colors, v = m.v;
  return {
    data: { 'data-tpl': m.tpl, 'data-device': m.device, 'data-buttons': m.buttons, 'data-tone': m.dark ? 'dark' : 'light', 'data-intensity': m.intensity },
    vars: {
      '--st-bg': c.bg, '--st-surface': c.surface, '--st-text': c.text, '--st-muted': c.muted, '--st-accent': c.accent, '--st-on-accent': c.onAccent,
      '--st-line': c.line, '--st-radius': m.radius + 'px', '--st-font-display': m.fontDisplay, '--st-font-text': m.fontText,
      '--st-display-weight': String(m.displayWeight), '--st-accent-ink': m.accentInk, '--st-accent-soft': m.accentSoft,
      '--st-surface-2': mix(c.surface, c.accent, m.dark ? 0.035 : 0.05), '--st-text-soft': m.textSoft,
      '--st-photo-btn-bg': lum(c.accent) < 0.2 ? '#FFFFFF' : c.accent, '--st-photo-btn-fg': lum(c.accent) < 0.2 ? '#15120E' : c.onAccent,
      '--st-tint': v.tint, '--st-tint-strong': v.tintStrong, '--st-accent-text': v.accentText, '--st-muted-tint': v.mutedTint,
      '--st-muted-strong': v.mutedStrong, '--st-on-accent-soft': v.onAccentSoft, '--st-field-line': v.fieldLine, '--st-error': m.errorInk,
    },
  };
}

/* ------------------------------------------------------------------ the journey (render.js journey) */

export const QTY_MIN = 1;
export const QTY_MAX = 20;
export type Cart = Record<string, number>;
export interface Form { first: string; phone: string; commune: string; address: string; pay: string; email?: string }
export interface Line { p: Product; qty: number; total: number }
export interface Journey { lines: Line[]; count: number; subtotal: number; zone: Zone | null; fee: number; total: number; pay: Payment | null; needZone: boolean; cart: Cart }
export type Page = 'cart' | 'checkout' | 'confirmation';
/** The cart of the page (unknown products dropped; an empty cart shows the first product, except right after she
 *  emptied it on the cart page), its totals, the chosen zone and payment. */
export function journey(m: Model, rawCart: Cart, cleared: boolean, form: Form, page: Page): Journey {
  const byId: Record<string, Product> = {};
  m.products.forEach((p) => { if (!byId[p.id]) byId[p.id] = p; });
  m.variantLines.forEach((p) => { if (!byId[p.id]) byId[p.id] = p; });
  const cart: Cart = {};
  Object.keys(rawCart).forEach((id) => {
    if (!byId[id]) return;
    const q = Math.round(num(rawCart[id]) || 0);
    if (q >= QTY_MIN) cart[id] = clamp(q, QTY_MIN, QTY_MAX);
  });
  if (!Object.keys(cart).length && m.products.length && !(page === 'cart' && cleared)) cart[m.products[0]!.id] = 1;
  const lines = Object.keys(cart).map((id) => { const p = byId[id]!; return { p, qty: cart[id]!, total: m.money.round((typeof p.price === 'number' ? p.price : 0) * cart[id]!) }; });
  const count = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = m.money.round(lines.reduce((a, l) => a + l.total, 0));
  const zone = m.zones.find((z) => z.name === form.commune) ?? ((m.zones.length === 1 || page === 'confirmation') ? m.zones[0] ?? null : null);
  const fee = zone && typeof zone.fee === 'number' ? zone.fee : 0;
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
export function hrefOf(row: StoreRow, m: Model, page: 'home' | 'product' | 'page' | 'cart' | 'checkout', id?: string | null): string {
  const enc = (v: string): string => encodeURIComponent(v);
  if (page === 'cart') return '/b/' + row.slug + '/panier/';
  if (page === 'checkout') return '/b/' + row.slug + '/paiement/';
  if (page === 'product' && id) return storeHome(row) + '/produits/' + enc(id);
  if (page === 'page' && id) return storeHome(row) + '/pages/' + enc(m.pages.find((p) => p.id === id)?.slug || id);
  return storeHome(row) + '/';
}

/* ------------------------------------------------------------------ the page's <head> (render.js storeMeta) */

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
