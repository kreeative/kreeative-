import demoPhotos from './demoPhotos.json';
import { CLIENT_SITES } from './models';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

/* The seller's stores, products and orders, read from and written to the database (the server is the truth:
   nothing here lives only in a browser).
     public.stores   one row per store; `fiche` (JSON) holds its name, products, sections, theme…
     public.orders   one row per order of a store
   The shape of `fiche` is the current site's (creer/data.js): this module reads and writes the parts the
   dashboard edits and leaves every other key exactly as it found it. */

export type Badge = '' | 'best' | 'new' | 'promo';

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  description: string;
  badge?: Badge | string;
  image?: string | null;
  photo?: string | null;
  /** fields this dashboard does not edit yet (drawing, colour, options…) are kept as they are */
  [key: string]: unknown;
}

/** How buyers pay her by mobile money: her Wave payment link and the numbers that receive each service. */
export interface PayNumbers { wave?: string; wavePhone?: string; orange?: string; mtn?: string; moov?: string }
export type PaymentKey = 'wave' | 'orange' | 'mtn' | 'moov' | 'cod' | 'card';
export const PAYMENT_METHODS: { key: PaymentKey; label: string; number?: keyof PayNumbers }[] = [
  { key: 'wave', label: 'Wave', number: 'wavePhone' },
  { key: 'orange', label: 'Orange Money', number: 'orange' },
  { key: 'mtn', label: 'MTN MoMo', number: 'mtn' },
  { key: 'moov', label: 'Moov Money', number: 'moov' },
  { key: 'cod', label: 'Paiement à la livraison' },
];
/** the money her prices are shown in on her site (fiche.store.currency, read by the sites' connector) */
export const CURRENCIES: [string, string][] = [['XOF', 'Franc CFA (FCFA)'], ['EUR', 'Euro (€)'], ['CAD', 'Dollar canadien ($ CA)'], ['USD', 'Dollar américain ($ US)'], ['MAD', 'Dirham marocain (DH)']];
export interface Zone { name: string; fee: number }
export interface Section { id: string; type: string; enabled?: boolean; settings?: Record<string, unknown>; [key: string]: unknown }

export interface Fiche {
  version?: number;
  store?: { name?: string; city?: string; tagline?: string; whatsapp?: string; niche?: string; pay?: PayNumbers; [key: string]: unknown };
  products?: Product[];
  payments?: Partial<Record<PaymentKey, boolean>>;
  sections?: Section[];
  [key: string]: unknown;
}

export interface Store {
  id: string;
  slug: string;
  fiche: Fiche;
  published: boolean;
  published_at: string | null;
  custom_domain: string | null;
  domain_status: string | null;
  plan: string | null;
  plan_until?: string | null;
  /** when the store was made: it can keep the orders its plan had then (keptOrders) */
  created_at?: string | null;
  /** 'essai' / 'lancement' while the free month runs, '…-fini' once paid, '…-coupe' when it ended without a card */
  plan_promo?: string | null;
  updated_at: string;
  /** 'owner' for her own stores, otherwise her role in a store shared with her */
  role: string;
}

export type OrderStatus = 'nouvelle' | 'confirmee' | 'preparee' | 'expediee' | 'livree' | 'annulee';
export const ORDER_STATUSES: { id: OrderStatus; label: string }[] = [
  { id: 'nouvelle', label: 'Nouvelle' },
  { id: 'confirmee', label: 'Confirmée' },
  { id: 'preparee', label: 'Préparée' },
  { id: 'expediee', label: 'Expédiée' },
  { id: 'livree', label: 'Livrée' },
  { id: 'annulee', label: 'Annulée' },
];
export const statusLabel = (s: string): string => ORDER_STATUSES.find((x) => x.id === s)?.label ?? s;
export const PAYMENT_LABEL: Record<string, string> = { '': 'À encaisser', en_attente: 'Paiement en attente', a_verifier: 'Capture à vérifier', payee: 'Payée', refusee: 'Paiement non reçu', echouee: 'Paiement échoué', remboursee: 'Remboursée' };

export interface OrderLine { id?: string; name: string; qty: number; price: number; amount: number }
export interface Order {
  id: string;
  store_id: string;
  number: number;
  status: OrderStatus;
  customer: { name?: string; phone?: string; email?: string; commune?: string; address?: string };
  lines: OrderLine[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  currency: string;
  payment: string;
  payment_status: string;
  /** the capture of a mobile money transfer (a private file: see orderProofUrl) */
  payment_proof?: string | null;
  note: string | null;
  source: string | null;
  created_at: string;
}

const STORE_COLS = 'id, slug, fiche, published, published_at, custom_domain, domain_status, plan, plan_until, plan_promo, created_at, updated_at';

/** Her own stores, then the ones shared with her (a partner, an agency). Never the other sellers' public stores. */
export async function listStores(userId: string): Promise<Store[]> {
  const sb = supabase();
  // HER stores are named by the server (`my_stores`): the browser may not read or filter the `owner` column, and
  // reading the table without it would also bring every published store of every seller.
  const [mine, memberships] = await Promise.all([
    sb.rpc('my_stores'),
    sb.from('store_members').select('store_id, role').eq('user_id', userId),
  ]);
  const ids = (Array.isArray(mine.data) ? (mine.data as { id?: unknown }[]) : []).map((x) => String(x.id ?? '')).filter(Boolean);
  const own = ids.length ? await sb.from('stores').select(STORE_COLS).in('id', ids).order('updated_at', { ascending: false }) : { data: [] };
  const stores: Store[] = ((own.data ?? []) as Omit<Store, 'role'>[]).map((s) => ({ ...s, role: 'owner' }));
  const shared = ((memberships.data ?? []) as { store_id: string; role: string }[]).filter((m) => !stores.some((s) => s.id === m.store_id));
  if (shared.length) {
    const r = await sb.from('stores').select(STORE_COLS).in('id', shared.map((m) => m.store_id));
    for (const s of (r.data ?? []) as Omit<Store, 'role'>[]) stores.push({ ...s, role: shared.find((m) => m.store_id === s.id)?.role ?? 'editor' });
  }
  return stores;
}

export const storeName = (s: Store): string => (typeof s.fiche?.store?.name === 'string' && s.fiche.store.name.trim()) || s.slug;
/** Where the public sees the store: her own domain once verified; a site drawn for her alone (CLIENT_SITES) at its
 *  own address; else <name>.store.jehre.com (the model's site with her store in it). The old simple store at
 *  jehre.com/b/<name> is never given out: that address now sends to <name>.store.jehre.com. */
export const storeUrl = (s: Store, _model = ''): string => (s.custom_domain && s.domain_status === 'verified' ? `https://${s.custom_domain}` : CLIENT_SITES[s.slug]?.url ?? `https://${s.slug}.store.jehre.com`);
/** The store's little picture (the top bar): the icon of a site drawn for her, else her logo; '' when she has none
 *  (her initial shows instead). */
export const storeIcon = (s: Store): string => {
  const own = CLIENT_SITES[s.slug]?.icon;
  if (own) return own;
  const logo = typeof (s.fiche?.store as Record<string, unknown> | undefined)?.logo === 'string' ? String((s.fiche!.store as Record<string, unknown>).logo) : '';
  return /^https:\/\/\S+$/.test(logo) || /^data:image\//.test(logo) ? logo : '';
};
export const productsOf = (s: Store): Product[] => (Array.isArray(s.fiche?.products) ? s.fiche.products : []);

export type SaveResult = { ok: true; store: Store } | { ok: false; conflict: boolean };

/** Write a store's fiche. The row's `updated_at` guards against overwriting a change made elsewhere meanwhile
 *  (another tab, a partner): then nothing is written and `conflict` is true. */
export async function saveFiche(store: Store, fiche: Fiche, publish = false): Promise<SaveResult> {
  // « Publier »: the same write, and the store goes (or stays) online. Without it, `published` is left as it is.
  const { data, error } = await supabase().from('stores').update(publish ? { fiche, published: true } : { fiche }).eq('id', store.id).eq('updated_at', store.updated_at).select(STORE_COLS);
  if (error) return { ok: false, conflict: false };
  const row = (data ?? [])[0] as Omit<Store, 'role'> | undefined;
  if (!row) return { ok: false, conflict: true };
  return { ok: true, store: { ...row, role: store.role } };
}

/** Write the products of a store: only `products` changes in the fiche. */
export const saveProducts = (store: Store, products: Product[]): Promise<SaveResult> => saveFiche(store, { ...store.fiche, products });

/** The photo a product shows: her own first, then the example photo it came with, else none. */
export function productPhoto(p: Product): string | null {
  for (const v of [p.image, p.photo]) {
    if (typeof v !== 'string' || !v) continue;
    if (/^(https:\/\/|data:image\/)/.test(v)) return v;
    const file = (demoPhotos as Record<string, string>)[v];
    if (file) return `https://jehre.com/creer/img/demo/${file}`;
  }
  return null;
}

/** The delivery zones live in the « Livraison » section of the store's page. */
export function zonesOf(s: Store): Zone[] {
  const sec = (s.fiche.sections ?? []).find((x) => x.type === 'delivery');
  const z = sec?.settings?.zones;
  return Array.isArray(z) ? (z as Zone[]).filter((x) => x && typeof x.name === 'string').map((x) => ({ name: x.name, fee: Number(x.fee) || 0 })) : [];
}
export function withZones(fiche: Fiche, zones: Zone[]): Fiche {
  const sections = [...(fiche.sections ?? [])];
  const i = sections.findIndex((x) => x.type === 'delivery');
  if (i >= 0) { const cur = sections[i]!; sections[i] = { ...cur, settings: { ...(cur.settings ?? {}), zones } }; }
  else {
    let n = sections.length + 1;
    while (sections.some((x) => x.id === `s${n}`)) n++;
    sections.push({ id: `s${n}`, type: 'delivery', enabled: true, settings: { title: 'Nos frais de livraison', text: 'Les frais de livraison de votre commune s’ajoutent à la commande.', zones } });
  }
  return { ...fiche, sections };
}

export function newProductId(products: Product[]): string {
  let n = products.length + 1;
  while (products.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
}

export async function listOrders(storeId: string): Promise<Order[]> {
  const { data } = await supabase().from('orders')
    .select('id, store_id, number, status, customer, lines, subtotal, delivery_fee, total, currency, payment, payment_status, payment_proof, note, source, created_at')
    .eq('store_id', storeId).order('created_at', { ascending: false }).limit(500);
  return (data ?? []) as Order[];
}

/* The capture of a mobile money transfer: the `orders` function checks the order is hers, then answers. */
async function ordersCall(body: Record<string, unknown>): Promise<Record<string, unknown> & { ok: boolean; message?: string }> {
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, message: 'Connectez-vous à votre compte Jehre.' };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => null)) as (Record<string, unknown> & { ok?: boolean; message?: string }) | null;
    return j?.ok ? { ...j, ok: true } : { ok: false, message: j?.message || 'Cela n’a pas fonctionné. Réessayez.' };
  } catch { return { ok: false, message: 'La connexion a été coupée. Réessayez.' }; }
}
/** A link to see the capture, valid a few minutes; '' when it cannot be shown. */
export async function orderProofUrl(orderId: string): Promise<string> {
  const r = await ordersCall({ action: 'proof', orderId });
  return r.ok && typeof r.url === 'string' ? r.url : '';
}
/** « Paiement reçu » (the order is confirmed) or « Pas reçu »; the buyer is told by e-mail when she gave one. */
export async function verifyOrderPayment(orderId: string, paid: boolean): Promise<{ ok: true; payment_status: string; status: OrderStatus } | { ok: false; message: string }> {
  const r = await ordersCall({ action: 'verify', orderId, paid });
  return r.ok ? { ok: true, payment_status: String(r.payment_status ?? ''), status: r.status as OrderStatus } : { ok: false, message: r.message || 'Cela n’a pas fonctionné. Réessayez.' };
}

export async function setOrderStatus(order: Order, status: OrderStatus): Promise<boolean> {
  const { data, error } = await supabase().from('orders').update({ status }).eq('id', order.id).select('id');
  return !error && (data ?? []).length === 1;
}

/** Her first store, made for her when she buys a model before having one: a free address from its name, the
 *  model noted in it, not online yet (she publishes from the editor). Null when it could not be created. */
export async function createStore(name: string, model: string): Promise<Store | null> {
  const sb = supabase();
  const base = (name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34).replace(/-+$/g, '')) || 'ma-boutique';
  const tries = [base.length >= 3 ? base : `${base}-boutique`, ...[2, 3, 4, 5].map((n) => `${base}-${n}`), `${base}-${Math.random().toString(36).slice(2, 6)}`];
  for (const slug of tries) {
    const free = await sb.rpc('slug_available', { p_slug: slug });
    if (free.error || (free.data as { available?: boolean } | null)?.available === false) continue;
    const { data, error } = await sb.from('stores').insert({ slug, fiche: { version: 1, store: { name: name.trim() || 'Ma boutique', model } } }).select(STORE_COLS);
    const row = (data ?? [])[0] as Omit<Store, 'role'> | undefined;
    if (!error && row) return { ...row, role: 'owner' };
  }
  return null;
}

/** Her store's private preview token (rpc my_store_preview: her team only), for the editor's view of her own address;
 *  null when it cannot be read (the editor then shows the model's page). */
export async function myPreviewToken(storeId: string): Promise<string | null> {
  try {
    const { data, error } = await supabase().rpc('my_store_preview', { p_store: storeId });
    return !error && typeof data === 'string' && /^[A-Za-z0-9_-]{24,64}$/.test(data) ? data : null;
  } catch { return null; }
}
