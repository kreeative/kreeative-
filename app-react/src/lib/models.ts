import { isApp, NOT_IN_APP } from './app';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';
import type { Fiche } from './stores';
import { PRODUCT_PAGE } from './productPage';
import { chargedPrice, payCurrency, seenMoney, type Zone, XOF_ZONE } from './zone';

/* The designer models: a site drawn for one trade, paid once. Same list, same prices and same words as the
   current site (creer/models.js); the server checks every price again (the `billing` function). */

export interface Model {
  slug: string; name: string; kind: string; desc: string; price: number;
  /** the price outside the franc CFA zones, in Canadian dollar cents (billing's CAD_MODEL) */
  cad: number;
  wasCad?: number;
  /** the price before the launch offer, shown struck through */
  was?: number;
  /** the installation by the team, when it is not the usual price */
  install?: number;
  /** the installation is part of the price */
  installIncluded?: boolean;
  /** a booking site (appointments), not a shop */
  rdv?: boolean;
  /** shown in a metal outline: gold for the premium sites, silver for the favourites */
  tier?: 'gold' | 'silver';
}

/** The installation by the team: 100 000 F for up to 10 products and 2 rounds of changes, 5 000 F per product
 *  beyond. Sold only with the form filled and signed (public.install_requests); the server computes the price again. */
export const INSTALL_PRICE = 100000;
export const INSTALL_PRODUCTS = 10;
export const INSTALL_EXTRA = 5000;
export const installFor = (n: number): number => INSTALL_PRICE + Math.max(0, Math.round(n) - INSTALL_PRODUCTS) * INSTALL_EXTRA;
/** The same outside the franc CFA zones, in Canadian dollar cents: 249,99 $ for 10 products, 11,99 $ per product beyond. */
export const INSTALL_CAD = 24999;
export const INSTALL_EXTRA_CAD = 1199;
export const installCad = (n: number): number => INSTALL_CAD + Math.max(0, Math.round(n) - INSTALL_PRODUCTS) * INSTALL_EXTRA_CAD;
export const INSTALL_TERMS_VERSION = 'installation-2026-12-06';
/** What she signs, word for word (kept with her signature). `shop`: a booking site that sells products too (the option). */
export function installTerms(m: Model, n: number, z: Zone = XOF_ZONE, shop = false): string {
  const extra = Math.max(0, n - INSTALL_PRODUCTS);
  const F = (xof: number, cad: number) => chargedPrice(z, xof, cad);
  const opt = shop && !!m.rdv;
  return [
    `Installation de ma boutique par l’équipe Jehre · modèle ${m.name}`,
    `1. Prix. Modèle ${m.name} : ${F(m.price, m.cad)}. Installation : ${F(installFor(n), installCad(n))}${extra ? ` (${F(INSTALL_PRICE, INSTALL_CAD)} pour 10 produits, plus ${extra} produit${extra > 1 ? 's' : ''} à ${F(INSTALL_EXTRA, INSTALL_EXTRA_CAD)})` : ' (jusqu’à 10 produits)'}.${opt ? ` Option vente de produits : ${F(SHOP_OPTION_PRICE, SHOP_OPTION_CAD)}.` : ''} Total payé une seule fois : ${F(m.price + installFor(n) + (opt ? SHOP_OPTION_PRICE : 0), m.cad + installCad(n) + (opt ? SHOP_OPTION_CAD : 0))}.`,
    `2. Ce qui est compris. Le modèle mis à mon nom, avec mon logo ; mes ${n} produit${n > 1 ? 's' : ''} déclaré${n > 1 ? 's' : ''} mis en ligne (photos, noms, prix, descriptions, tailles ou variantes) ; les réglages de ma boutique ; 2 séries de corrections après la remise du site.`,
    '3. Ce que je fournis. Les photos de mes produits ; pour chaque produit, son nom, son prix, sa description et ses tailles ou variantes ; mon logo si j’en ai un. Le travail commence quand tout est reçu.',
    `4. Ce qui n’est pas compris. Les produits au-delà des ${n} déclarés ; les corrections au-delà des 2 séries ; la prise de photos ; l’abonnement mensuel à la plateforme. Toute demande en dehors de ce formulaire fait l’objet d’un nouveau devis.`,
    '5. Une série de corrections est une liste de changements envoyée en une seule fois.',
    'J’ai lu ce formulaire. Il décrit exactement le travail commandé, et je l’accepte.',
  ].join('\n');
}
export const CUSTOM_FROM = 300000;
/** the custom site « à partir de », outside the franc CFA zones (Canadian dollar cents, as GUILLEMOT) */
export const CUSTOM_FROM_CAD = 72999;

export const MODELS: Model[] = [
  { slug: 'seve', name: 'SÈVE', kind: 'Soins et cosmétiques', desc: 'Flacons sur fond crème, titres serif, filtres par catégorie.', price: 90000, cad: 21999 },
  { slug: 'soyeuse', name: 'SOYEUSE', kind: 'Perruques et tissages', desc: 'Rose bonbon, logo à lettres ornées, mannequin en pied.', price: 50000, cad: 11999 },
  { slug: 'michou', name: 'MICHOU', kind: 'Streetwear', desc: 'Police machine à écrire, grandes photos, choix de taille sur la carte.', price: 100000, cad: 23999, tier: 'silver' },
  { slug: 'anse', name: 'ANSE', kind: 'Maroquinerie', desc: 'Chaque sac dans son cadre pastel, les anses qui s’en échappent.', price: 300000, installIncluded: true, cad: 72999, tier: 'gold' },
  { slug: 'regard', name: 'REGARD', kind: 'Cils et sourcils · rendez-vous', desc: 'Vos clientes réservent en ligne : prestation, jour, heure, acompte.', price: 50000, cad: 11999, rdv: true, tier: 'silver' },
  { slug: 'vernie', name: 'VERNIE', kind: 'Ongles · rendez-vous', desc: 'Carte des prestations, demandes à confirmer, rappel la veille.', price: 50000, cad: 11999, rdv: true },
  { slug: 'minuit', name: 'MINUIT', kind: 'Cils et ongles · rendez-vous', desc: 'Noir et champagne, tarifs, conditions, offre du mois.', price: 50000, cad: 11999, rdv: true },
];

/** The colours each model is drawn with (read from its own style sheet): offered first wherever she picks a colour. */
export const MODEL_COLORS: Record<string, [string, string][]> = {
  seve: [['#102A1C', 'Vert nuit'], ['#9AA27E', 'Sauge'], ['#E1EAA8', 'Citron'], ['#EFEEE5', 'Crème'], ['#121410', 'Encre'], ['#868A80', 'Gris']],
  soyeuse: [['#FFDCEE', 'Rose pâle'], ['#FFAAD5', 'Rose'], ['#FF7CBD', 'Rose vif'], ['#C8156F', 'Framboise'], ['#2A2226', 'Encre'], ['#9A8E94', 'Gris rosé']],
  michou: [['#111111', 'Encre'], ['#C4332B', 'Rouge soldes'], ['#F7F7F7', 'Gris clair'], ['#444444', 'Gris foncé'], ['#8B8B8B', 'Gris']],
  anse: [['#1D1C1A', 'Encre'], ['#55524C', 'Taupe'], ['#8A8780', 'Gris'], ['#E9E6E0', 'Lin']],
  regard: [['#0D0B0A', 'Encre'], ['#4A2C1B', 'Brun'], ['#F4EFE9', 'Poudre'], ['#6F6862', 'Gris']],
  vernie: [['#F6F4F1', 'Ivoire'], ['#5C544E', 'Taupe'], ['#F2E6A8', 'Beurre'], ['#4A443F', 'Encre'], ['#EFECE8', 'Sable']],
  minuit: [['#0A0A0A', 'Noir'], ['#E3D9CC', 'Champagne'], ['#F3EFE9', 'Ivoire'], ['#161514', 'Charbon'], ['#A8A099', 'Gris']],
};

/** The model's page background: the setting of its style sheet that colours its pages, and its colour. */
export const MODEL_PAGE: Record<string, [string, string]> = {
  seve: ['--paper', '#FFFFFF'], soyeuse: ['--paper', '#FFFFFF'], michou: ['--paper', '#FFFFFF'], anse: ['--paper', '#FFFFFF'],
  regard: ['--bg', '#FFFFFF'], vernie: ['--bg', '#F6F4F1'], minuit: ['--bg', '#0A0A0A'],
};
/** Her colour for one of the model's (« Couleurs du modèle »): every colour of the model is written (one she kept as
 *  itself) so that the shades of each follow the right one; none changed, nothing is written. */
export function withModelColor(pal: Record<string, string> | undefined, model: string, key: string, v: string | undefined): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  const page = MODEL_PAGE[model];
  for (const [hex] of MODEL_COLORS[model] ?? []) { const k = hex.toUpperCase(); const cur = k === key ? v : pal?.[k]; out[k] = cur && cur.toUpperCase() !== k ? cur.toUpperCase() : k; }
  if (page) { const cur = page[0] === key ? v : pal?.[page[0]]; if (cur && cur.toUpperCase() !== page[1]) out[page[0]] = cur.toUpperCase(); }
  return Object.entries(out).some(([k, x]) => k !== x) ? out : undefined;
}
export const modelBySlug = (slug: string): Model | undefined => MODELS.find((m) => m.slug === slug);
export const installPrice = (m: Model): number => m.install ?? INSTALL_PRICE;
/** The picture of a model (640 × 400) and its real demo, both served by the live site. */
/** A premium site made to measure, shown with the models: its demo (inside Jehre) and « Choisir » writes to us.
 *  Not sold here: the team builds it. */
export const CUSTOM_SITES = [{ slug: 'guillemot', name: 'GUILLEMOT', kind: 'Restaurant gastronomique', price: 300000, cad: 72999, demo: 'https://jehre.com/modeles/guillemot/', ask: 'mailto:bonjour@jehre.com?subject=Mod%C3%A8le%20GUILLEMOT' }] as const;

export const modelThumb = (slug: string): string => `https://jehre.com/studio/sites/thumbs/concepts--${slug}.webp`;
export const modelDemo = (slug: string): string => `https://jehre.com/modeles/${slug}/`;
/** A model seen inside Jehre, by a seller who is logged in (as a theme is previewed inside Shopify or Framer). */
export const modelPreview = (slug: string): string => `/admin/modeles/apercu/?m=${slug}`;

/** The models she already paid for, the latest first (public.my_models). */
export async function myModels(): Promise<string[]> {
  const { data, error } = await supabase().rpc('my_models');
  if (error || !Array.isArray(data)) return [];
  // the models only: an option bought for a store (« option-produits ») is not a model
  return (data as { model?: unknown }[]).map((x) => String(x.model ?? '')).filter((x) => !!modelBySlug(x));
}

/** A booking site (REGARD, VERNIE, MINUIT) sells products only with the option, bought for that store: 25 000 F with
 *  the model, 35 000 F bought later from the Produits page (decided 7 Dec 2026: taken at the start, it costs less). */
export const SHOP_OPTION = 'option-produits';
export const SHOP_OPTION_PRICE = 25000;
export const SHOP_OPTION_CAD = 5999;
export const SHOP_OPTION_LATER_PRICE = 35000;
export const SHOP_OPTION_LATER_CAD = 8399;
/** Is the option bought for this store? Bought with the model before her store existed (her first purchase comes before
 *  her store is made), it was written without a store: it is hers, for her store (the server reads it the same way). */
export async function hasShopOption(storeId: string): Promise<boolean> {
  const { data, error } = await supabase().rpc('my_models');
  if (error || !Array.isArray(data)) return false;
  return (data as { model?: unknown; store_id?: unknown }[]).some((x) => x.model === SHOP_OPTION && (x.store_id === storeId || x.store_id === null || x.store_id === undefined));
}
/** Opens the card payment of the option for one store (the server checks the store and the price). */
export async function buyShopOption(storeId: string): Promise<Outcome> {
  if (isApp()) return { ok: false, message: NOT_IN_APP };
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, message: 'Connectez-vous à votre compte Jehre pour payer.' };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/billing`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'shop_option', storeId, currency: payCurrency(), seen: seenMoney(), returnUrl: window.location.origin + window.location.pathname }),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; url?: string; message?: string } | null;
    if (j?.ok && j.url) { window.location.assign(j.url); return { ok: true }; }
    return { ok: false, message: j?.message || 'Le paiement n’a pas pu s’ouvrir. Rien n’a été prélevé : réessayez.' };
  } catch { return { ok: false, message: 'La connexion a été coupée. Rien n’a été prélevé : réessayez.' }; }
}

/** The model in use: the one chosen for this store if she bought it, else the latest she bought. */
export function currentModel(fiche: Fiche | undefined, owned: string[]): string {
  const want = typeof fiche?.store?.model === 'string' ? fiche.store.model : '';
  return owned.includes(want) ? want : owned[0] ?? '';
}

/** Her store that shows this model (a store named after the model, or one whose model it is), if she has one. */
export function storeOfModel<T extends { id: string; slug: string; role?: string; fiche?: Fiche }>(stores: T[], owned: string[], slug: string): T | undefined {
  return stores.find((s) => s.role === 'owner' && s.slug === slug) ?? stores.find((s) => currentModel(s.fiche, owned) === slug);
}

/** The same store in another model she owns. What she wrote for each model is kept aside (`siteBy`) and comes
 *  back when she returns to it, exactly as the current dashboard does. */
export function withModel(fiche: Fiche, slug: string, from: string): Fiche {
  const st: Record<string, unknown> = { ...(fiche.store ?? {}) };
  const by: Record<string, unknown> = { ...((st.siteBy as Record<string, unknown> | undefined) ?? {}) };
  if (from && st.site) by[from] = st.site;
  if (from && !st.site) delete by[from];
  if (by[slug]) { st.site = by[slug]; delete by[slug]; } else delete st.site;
  if (Object.keys(by).length) st.siteBy = by; else delete st.siteBy;
  st.model = slug;
  return { ...fiche, store: st };
}

export type Outcome = { ok: true } | { ok: false; message: string };

/** The card payment of a model: Stripe opens in this tab and brings her back to the models page. */
export async function buyModel(slug: string, o: { storeId?: string; shopName?: string; sells?: string; installRequestId?: string; shop?: boolean }): Promise<Outcome> {
  if (isApp()) return { ok: false, message: NOT_IN_APP };
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, message: 'Connectez-vous à votre compte Jehre pour payer.' };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/billing`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'model', model: slug, currency: payCurrency(), seen: seenMoney(), shop: !!o.shop, install: !!o.installRequestId, installRequestId: o.installRequestId ?? '', storeId: o.storeId ?? '', shopName: o.shopName ?? '', sells: o.sells ?? '', returnUrl: window.location.origin + (o.installRequestId ? '/admin/modeles/' : window.location.pathname) }),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; url?: string; message?: string } | null;
    if (j?.ok && j.url) { window.location.assign(j.url); return { ok: true }; }
    return { ok: false, message: j?.message || 'Le paiement n’a pas pu s’ouvrir. Rien n’a été prélevé : réessayez.' };
  } catch { return { ok: false, message: 'La connexion a été coupée. Rien n’a été prélevé : réessayez.' }; }
}

/** A quote for the installation, or a call for a made-to-measure site: nothing is paid, the team writes on WhatsApp. */
export async function askTeam(o: { firstName: string; whatsapp: string; link: string; need: string; source: 'devis-installation' | 'tableau-de-bord' }): Promise<Outcome> {
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/appel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ ...o, need: o.need.slice(0, 800) }),
    });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
    return j?.ok ? { ok: true } : { ok: false, message: j?.message || 'La demande n’est pas partie. Réessayez.' };
  } catch { return { ok: false, message: 'La demande n’est pas partie. Réessayez.' }; }
}

/* ---------------------------------------------------------------- the editor
   A model is a real site drawn by the designer. The editor frames that site and speaks with it (the script
   connect/jeere-connect.js every model carries): the editor sends the store being edited, the site answers with
   the list of what can be changed on the page (its sections, their texts and pictures, the product cases) and
   tells which one was clicked. Her changes are kept in her store: `store.site` (t: texts, i: pictures,
   c: categories, h: hidden sections) and `store.slots` (which product goes in which case). */

/** Where each model's site lives. */
export const modelSite = (slug: string): string => `https://kreeative.xyz/concepts/${slug}/`;

/** The pages of each model, as tabs of the editor. « Produit »: the one page of all her products (lib/productPage),
 *  shown with one of her products; not a page a link can go to (each product has its own address). */
export type ModelPage = { path: string; name: string; product?: boolean };
const productTab = (m: string): ModelPage[] => (PRODUCT_PAGE[m] ? [{ path: PRODUCT_PAGE[m], name: 'Produit', product: true }] : []);
export const MODEL_PAGES: Record<string, ModelPage[]> = {
  seve: [{ path: '', name: 'Accueil' }, { path: 'catalogue/', name: 'Catalogue' }, ...productTab('seve'), { path: 'commande/', name: 'Commande' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  soyeuse: [{ path: '', name: 'Accueil' }, { path: 'boutique/', name: 'Boutique' }, ...productTab('soyeuse'), { path: 'commande/', name: 'Commande' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  michou: [{ path: '', name: 'Accueil' }, { path: 'boutique/', name: 'Boutique' }, ...productTab('michou'), { path: 'commande/', name: 'Commande' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  anse: [{ path: '', name: 'Accueil' }, ...productTab('anse'), { path: 'commande/', name: 'Commande' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  regard: [{ path: '', name: 'Accueil' }, { path: 'reserver/', name: 'Réserver' }, { path: 'rendez-vous/', name: 'Mon rendez-vous' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  vernie: [{ path: '', name: 'Accueil' }, { path: 'reserver/', name: 'Réserver' }, { path: 'rendez-vous/', name: 'Mon rendez-vous' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
  minuit: [{ path: '', name: 'Accueil' }, { path: 'reserver/', name: 'Réserver' }, { path: 'rendez-vous/', name: 'Mon rendez-vous' }, { path: 'mentions-legales/', name: 'Mentions légales' }],
};
/** The pages a link can go to (« Page » of a link): every page but « Produit ». */
export const linkPages = <T extends ModelPage>(pages: T[]): T[] => pages.filter((p) => !p.product);
/** The product « Produit » shows in the editor: her first product (none: the model's own). */
export function productShown(fiche: Fiche | null | undefined): { id: string; name: string } | null {
  const list: unknown[] = fiche && Array.isArray(fiche.products) ? fiche.products : [];
  for (const p of list) {
    const o = (p ?? {}) as { id?: unknown; name?: unknown };
    if (typeof o.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(o.id)) return { id: o.id, name: typeof o.name === 'string' ? o.name : '' };
  }
  return null;
}

/** One thing of the page: a text (t), a picture (i), a category (c), a product case (p), the list of services (s). */
export interface SiteItem { key: string; kind: 't' | 'i' | 'c' | 'p' | 's' | 'm'; ref: string; label: string; text: string; role: string; sec: number; src: string; long: boolean; tag: string; href: string; size: number; link: boolean; /** a case of the catalogue: it shows her products by itself, in her order */ auto?: boolean; /** a button: filled (not see-through) and rounded, as drawn now */ fill?: boolean; round?: boolean; /** a text: its spacing as drawn now (letters, lines, under it) */ space?: TextSpace | null }
/** The spacing of a text: letters (hundredths of its size), lines (% of its size), under it (px). */
export interface TextSpace { ls: number; lh: number; mb: number }
export const SPACE_BOUNDS = { ls: [-10, 50], lh: [70, 300], mb: [0, 200] } as const;
/** opt: a block of the page she can remove but not move (the newsletter): the eye and the bin, no handle */
export interface SiteSection { n: number; key: string; name: string; fixed: boolean; demo?: boolean; opt?: boolean }
export interface SiteMap { page: string; items: SiteItem[]; sections: SiteSection[] }
export type SiteKind = 't' | 'i' | 'c' | 'h' | 'k' | 'l';

type Bag = Record<string, unknown>;
const bag = (v: unknown): Bag => (v && typeof v === 'object' && !Array.isArray(v) ? { ...(v as Bag) } : {});

/** Her value for one thing of the model, or undefined when it still shows the model's own. */
export function siteValue(fiche: Fiche, kind: SiteKind, key: string): string | undefined {
  const v = bag(bag(bag(fiche.store).site)[kind])[key];
  return typeof v === 'string' ? v : undefined;
}

/** The store with her change to a text, a picture, a category or a hidden section; `null` gives back the model's own. */
export function withSiteEdit(fiche: Fiche, kind: SiteKind, key: string, value: string | null): Fiche {
  const st = bag(fiche.store), site = bag(st.site), part = bag(site[kind]);
  if (value === null || value === '') delete part[key]; else part[key] = value;
  if (Object.keys(part).length) site[kind] = part; else delete site[kind];
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}

/** The store with another product in a case of the model ('-' hides the case; the case's own product: no entry). */
/** The product a case of one page shows: her choice for this page (« <page>|p1 »), else an older choice made for every
 *  page (« p1 »), else the product of the case's own number. « - »: the case is hidden. */
export function slotOf(fiche: Fiche, page: string, ref: string): string {
  const slots = bag(bag(fiche.store).slots);
  const here = slots[`${page}|${ref}`], all = slots[ref];
  return typeof here === 'string' ? here : typeof all === 'string' ? all : ref;
}
/** Her choice for ONE case of ONE page: the same case number on another page (the catalogue above all) is not touched. */
export function withSlot(fiche: Fiche, page: string, ref: string, value: string): Fiche {
  const st = bag(fiche.store), slots = { ...bag(st.slots) }, key = `${page}|${ref}`, all = slots[ref];
  const fallback = typeof all === 'string' ? all : ref;
  if (!value || value === fallback) delete slots[key]; else slots[key] = value;
  if (Object.keys(slots).length) st.slots = slots; else delete st.slots;
  return { ...fiche, store: st };
}

function readSpace(v: unknown): TextSpace | null {
  const o = bag(v), n = (k: keyof TextSpace, lo: number, hi: number) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? Math.min(hi, Math.max(lo, Math.round(o[k] as number))) : null);
  const ls = n('ls', SPACE_BOUNDS.ls[0], SPACE_BOUNDS.ls[1]), lh = n('lh', SPACE_BOUNDS.lh[0], SPACE_BOUNDS.lh[1]), mb = n('mb', SPACE_BOUNDS.mb[0], SPACE_BOUNDS.mb[1]);
  return ls === null || lh === null || mb === null ? null : { ls, lh, mb };
}
/** What the model's page says about itself, checked before it is trusted (it comes from another window). */
export function readSiteMap(data: unknown): SiteMap | null {
  const m = bag(bag(data).jeereMap);
  if (!Array.isArray(m.items) || !Array.isArray(m.sections)) return null;
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    page: s(m.page),
    items: (m.items as unknown[]).map((x) => bag(x)).filter((x) => typeof x.key === 'string' && /^[ticpsm]$/.test(s(x.kind)))
      .map((x) => ({ key: s(x.key), kind: s(x.kind) as SiteItem['kind'], ref: s(x.ref), label: s(x.label), text: s(x.text), role: s(x.role), sec: typeof x.sec === 'number' ? x.sec : -1, src: s(x.src), long: x.long === true, tag: s(x.tag), href: s(x.href), size: typeof x.size === 'number' && Number.isFinite(x.size) ? x.size : 0, link: x.link === true, ...(x.auto === true ? { auto: true } : {}),
        // a button as the model draws it (filled or see-through, rounded or square): its style is shown as it is
        ...(typeof x.fill === 'boolean' ? { fill: x.fill } : {}), ...(typeof x.round === 'boolean' ? { round: x.round } : {}),
        // a text's spacing as drawn now (letters, lines, under it), kept only as whole numbers in bounds
        ...(readSpace(x.space) ? { space: readSpace(x.space) } : {}) })),
    sections: (m.sections as unknown[]).map((x) => bag(x)).filter((x) => typeof x.key === 'string' && typeof x.n === 'number')
      .map((x) => ({ n: x.n as number, key: s(x.key), name: s(x.name) || 'Section', fixed: x.fixed === true, demo: x.demo === true, ...(x.opt === true ? { opt: true } : {}) })),
  };
}

/** Her products as choices of a list: their name, told apart when two have the same one (« Savon · 2 »). The value
 *  kept is always the product's id, never its name. */
export function productChoices(products: { id: string; name?: string }[]): { id: string; label: string }[] {
  const seen: Record<string, number> = {};
  return products.map((p) => {
    const base = (p.name || p.id).trim() || p.id;
    const n = (seen[base] = (seen[base] ?? 0) + 1);
    return { id: p.id, label: n > 1 ? `${base} · ${n}` : base };
  });
}

/** The name of a text field, told apart from its neighbours: « Bouton – Réserver », « Sous-texte – Livraison offerte ».
 *  The words are the model's own (they do not move while she types). */
export function fieldLabel(x: SiteItem, around: SiteItem[]): string {
  const button = x.tag === 'a' || x.tag === 'button';
  const role = button ? 'Bouton' : x.role || 'Texte';
  const twins = around.filter((y) => y.key !== x.key && (y.role || 'Texte') === (x.role || 'Texte')).length;
  if (!button && !twins) return role;
  const words = x.text.replace(/\s+/g, ' ').trim();
  if (!words) return role;
  return `${role} – ${words.length > 26 ? `${words.slice(0, 25).trimEnd()}…` : words}`;
}

/** Contact details of the model's demo still on the page (« 07 00 00 00 00 », « bonjour@minuit.example »). */
const DEMO_CONTACT = /(\b0?7\s?00\s?00\s?00\s?00\b|\b0{2}\s?0{2}\s?0{2}\s?0{2}\b|@[\w.-]*\.example\b|\bexemple@|@exemple\.|\.example\b)/i;
export function demoContacts(fiche: Fiche, map: SiteMap | null): { item: SiteItem; text: string }[] {
  if (!map) return [];
  return map.items.filter((x) => x.kind === 't' || x.kind === 'c').map((x) => ({ item: x, text: (siteValue(fiche, x.kind === 'c' ? 'c' : 't', x.key) ?? x.text).trim() }))
    .filter((x) => DEMO_CONTACT.test(x.text) || DEMO_CONTACT.test(x.item.href));
}

/** Sites drawn for one client (not a model on sale): edited the same way, found by the store's own address. */
/** `rdv`: a booking business (appointments and services in the dashboard, like REGARD, VERNIE, MINUIT). */
export const CLIENT_SITES: Record<string, { name: string; url: string; rdv?: boolean; icon?: string }> = {
  'sonia-luxury-hair': { name: 'Sonia Luxury Hair', url: 'https://kreeative.xyz/concepts/sonia-luxury-hair/', icon: 'https://kreeative.xyz/concepts/sonia-luxury-hair/favicon.svg' },
  lyzma: { name: 'La dame aux perles', url: 'https://kreeative.xyz/concepts/lyzma/', rdv: true, icon: 'https://kreeative.xyz/concepts/lyzma/img/marque.webp' },
  // a portfolio, not a shop: her videos and services change in the editor (lists data-jeere-list)
  marrasse: { name: 'Marrasse', url: 'https://kreeative.xyz/concepts/marrasse/', icon: 'https://kreeative.xyz/concepts/marrasse/img/favicon.png' },
  'pink-frame-studio': { name: 'Pink Frame Studio', url: 'https://kreeative.xyz/websites/pink-frame-studio/', icon: 'https://kreeative.xyz/websites/pink-frame-studio/img/logo-mark.webp' },
};

/** A booking business: its model takes appointments, or the site drawn for this store does. */
export const isBooking = (storeSlug: string | undefined, model: string): boolean => !!modelBySlug(model)?.rdv || !!(storeSlug && CLIENT_SITES[storeSlug]?.rdv);

/** What the editor opens for a store: the client's own site, else the model in use; null when she has neither.
 *  `key` is the name the site answers to in the conversation with the editor. */
export function editorSite(storeSlug: string, model: string): { key: string; name: string; url: string; pages: ModelPage[] } | null {
  const own = CLIENT_SITES[storeSlug];
  if (own) return { key: storeSlug, name: own.name, url: own.url, pages: [{ path: '', name: 'Accueil' }] };
  const m = modelBySlug(model);
  return m ? { key: m.slug, name: `Modèle ${m.name}`, url: modelSite(m.slug), pages: MODEL_PAGES[m.slug] ?? [{ path: '', name: 'Accueil' }] } : null;
}

/** Where the editor and « Aperçu » show her site: her own address (<slug>.store.jehre.com), opened with her private
 *  token (?apercu=…&edition=1), so the page is prepared by the same server as her site online and only her draft is
 *  laid on it (one way to draw her site: what she sees is what her clients see). Without the token (not readable),
 *  the model's page as before. `key` is the store the page names (its connector answers to it). */
export function storeFrame(storeSlug: string, model: string, token: string | null): { key: string; url: string; query: string } | null {
  const site = editorSite(storeSlug, model);
  if (!site) return null;
  if (!token || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(storeSlug)) return { key: site.key, url: site.url, query: '' };
  const q = new URLSearchParams({ apercu: token, edition: '1' });
  if (!CLIENT_SITES[storeSlug]) q.set('modele', model);
  return { key: storeSlug, url: `https://${storeSlug}.store.jehre.com/`, query: q.toString() };
}

/** The order she gave to the sections of one page of the model (their numbers); null: the model's own order. */
export function sectionOrder(fiche: Fiche, page: string): number[] | null {
  const o = bag(bag(bag(fiche.store).site).o)[page];
  return Array.isArray(o) && o.every((n) => typeof n === 'number') ? (o as number[]) : null;
}
/** The store with another order for the sections of a page (`null` gives back the model's own order). */
export function withSectionOrder(fiche: Fiche, page: string, order: number[] | null): Fiche {
  const st = bag(fiche.store), site = bag(st.site), o = bag(site.o);
  if (order) o[page] = order; else delete o[page];
  if (Object.keys(o).length) site.o = o; else delete site.o;
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}

/** Her look for one section: the space above and under it, the alignment of its texts, its background, a thin
 *  line on top, the corners of its pictures. Every value is optional; none = the model's own look. */
export interface SectionLook { pt?: number; pb?: number; align?: 'left' | 'center' | 'right'; bg?: string; line?: boolean; radius?: number }
export function sectionLook(fiche: Fiche, key: string): SectionLook {
  return bag(bag(bag(bag(fiche.store).site).s)[key]) as SectionLook;
}
/** The store with a change to the look of a section; `undefined` for a value gives back the model's own. */
export function withSectionLook(fiche: Fiche, key: string, patch: SectionLook): Fiche {
  const st = bag(fiche.store), site = bag(st.site), all = bag(site.s), one = { ...bag(all[key]), ...patch } as Record<string, unknown>;
  for (const k of Object.keys(one)) if (one[k] === undefined || one[k] === '' || one[k] === false || (typeof one[k] === 'number' && !Number.isFinite(one[k]))) delete one[k];
  if (Object.keys(one).length) all[key] = one; else delete all[key];
  if (Object.keys(all).length) site.s = all; else delete site.s;
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}

/** Her look for ONE text of the model (its size, colour, weight, alignment, font; hidden or not) and the framing
 *  of ONE picture (filled or whole, the point kept in view; hidden or not). None = the model's own. */
export interface TextLook { size?: number; color?: string; bold?: boolean; align?: 'left' | 'center' | 'right'; font?: 'serif' | 'sans' | 'mono'; hide?: boolean; btn?: 'fill' | 'outline'; fill?: string; round?: boolean; /** between the letters, hundredths of the size (-10 to 50) */ ls?: number; /** between the lines, % of the size (70 to 300) */ lh?: number; /** under the text, px (0 to 200) */ mb?: number }
export interface ImageFrame { fit?: 'cover' | 'contain'; x?: number; y?: number; hide?: boolean }
export const textLook = (fiche: Fiche, key: string): TextLook => bag(bag(bag(bag(fiche.store).site).x)[key]) as TextLook;
export const imageFrame = (fiche: Fiche, key: string): ImageFrame => bag(bag(bag(bag(fiche.store).site).f)[key]) as ImageFrame;
function withSitePatch(fiche: Fiche, part: 'x' | 'f' | 'm', key: string, patch: Record<string, unknown>): Fiche {
  const st = bag(fiche.store), site = bag(st.site), all = bag(site[part]), one = { ...bag(all[key]), ...patch } as Record<string, unknown>;
  for (const k of Object.keys(one)) if (one[k] === undefined || one[k] === '' || one[k] === false || (typeof one[k] === 'number' && !Number.isFinite(one[k]))) delete one[k];
  if (Object.keys(one).length) all[key] = one; else delete all[key];
  if (Object.keys(all).length) site[part] = all; else delete site[part];
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}
export const withTextLook = (fiche: Fiche, key: string, patch: TextLook): Fiche => withSitePatch(fiche, 'x', key, patch as Record<string, unknown>);
export const withImageFrame = (fiche: Fiche, key: string, patch: ImageFrame): Fiche => withSitePatch(fiche, 'f', key, patch as Record<string, unknown>);
/** An address a link of the site may take: https, an e-mail or a phone number (what the site itself accepts). */
/** Where a link of the site goes: an outside address (https, e-mail, phone), a page of the site
 *  (« page:<path> », with « #<part> » for a category of the shop) or one of her products (« p:<id> »). */
export const linkOk = (v: string): boolean => /^(https:\/\/[^\s"'<>]{3,500}|mailto:[^\s"'<>]{3,200}|tel:\+?[0-9 ]{4,20})$/.test(v);
/** A category as the model's shop addresses it (the same rule as the site's own script). */
export const categorySlug = (t: string): string => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '');

/* ---------------------------------------------------------------- the sections she adds
   Besides the model's own sections she can add simple ones to a page: `store.site.a[<page>]`, a list. Each is
   drawn by the site after the model's section number `after`. The model's sections keep their numbers. */
export type AddedType = 'text' | 'image' | 'banner' | 'products' | 'reviews' | 'faq';
export interface Added { id: string; type: AddedType; after: number; title?: string; body?: string; img?: string; cta?: string; href?: string; items?: { a: string; b: string }[] }
export const ADDED_KINDS: { type: AddedType; name: string; start: Partial<Added> }[] = [
  { type: 'banner', name: 'Bannière', start: { title: 'Votre titre', body: 'Une phrase qui donne envie.', cta: 'Découvrir' } },
  { type: 'products', name: 'Grille de produits', start: { title: 'Nos produits' } },
  { type: 'image', name: 'Texte et image', start: { title: 'Votre titre', body: 'Racontez votre histoire, votre savoir-faire, vos engagements.' } },
  { type: 'text', name: 'Texte', start: { title: 'Votre titre', body: 'Votre texte.' } },
  { type: 'reviews', name: 'Avis', start: { title: 'Elles en parlent', items: [{ a: 'Prénom', b: 'Votre premier avis.' }, { a: 'Prénom', b: 'Votre deuxième avis.' }, { a: 'Prénom', b: 'Votre troisième avis.' }] } },
  { type: 'faq', name: 'Questions fréquentes', start: { title: 'Questions fréquentes', items: [{ a: 'Livrez-vous partout ?', b: 'Votre réponse.' }, { a: 'Comment payer ?', b: 'Votre réponse.' }] } },
];
export const addedName = (a: Added): string => ADDED_KINDS.find((k) => k.type === a.type)?.name ?? 'Section';
export function addedSections(fiche: Fiche, page: string): Added[] {
  const l = bag(bag(bag(fiche.store).site).a)[page];
  return Array.isArray(l) ? (l as unknown[]).map((x) => bag(x)).filter((x) => typeof x.id === 'string' && ADDED_KINDS.some((k) => k.type === x.type)).map((x) => x as unknown as Added) : [];
}
export function withAdded(fiche: Fiche, page: string, list: Added[]): Fiche {
  const st = bag(fiche.store), site = bag(st.site), all = bag(site.a);
  if (list.length) all[page] = list; else delete all[page];
  if (Object.keys(all).length) site.a = all; else delete site.a;
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}
export const newAddedId = (): string => Math.random().toString(36).slice(2, 10).padEnd(6, '0');

/** The texts and pictures of the page she hid: they are gone from the site, and listed in the editor to bring back. */
export function hiddenItems(fiche: Fiche, map: SiteMap | null): SiteItem[] {
  return (map?.items ?? []).filter((x) => (x.kind === 'm' ? bandOf(fiche, x.key).hide === true : x.kind === 'i' ? imageFrame(fiche, x.key).hide === true : (x.kind === 't' || x.kind === 'c') && textLook(fiche, x.key).hide === true));
}
export const hiddenLabel = (x: SiteItem): string => (x.kind === 'm' ? 'le bandeau défilant' : x.kind === 'i' ? 'une photo' : `« ${(x.text || x.role).slice(0, 28)}${(x.text || x.role).length > 28 ? '…' : ''} »`);

/** The scrolling band of a model: ONE text (its messages separated by « • ») that runs in a loop, the colour of
 *  the band and of its words, its speed; hidden or not. None = the model's own. */
export interface Band { text?: string; bg?: string; color?: string; speed?: 'slow' | 'fast'; hide?: boolean }
export const bandOf = (fiche: Fiche, key: string): Band => bag(bag(bag(bag(fiche.store).site).m)[key]) as Band;
export const withBand = (fiche: Fiche, key: string, patch: Band): Fiche => withSitePatch(fiche, 'm', key, patch as Record<string, unknown>);

/* A section is hidden when she hid it ('1'). The example reviews of a model are hidden on her store until she
   shows them ('show'). */
export function sectionHidden(fiche: Fiche, s: SiteSection): boolean {
  const v = siteValue(fiche, 'h', s.key);
  return v === 'show' ? false : v !== undefined ? true : !!s.demo;
}
export const withSectionHidden = (fiche: Fiche, s: SiteSection, hide: boolean): Fiche => withSiteEdit(fiche, 'h', s.key, hide ? (s.demo ? null : '1') : (s.demo ? 'show' : null));

/** Where a link of the site leads, in words: « Page Boutique », « Catégorie Tissages », « Produit … ». */
export function linkLabel(v: string, fiche: Fiche, pages: { path: string; name: string }[]): string {
  if (!v) return '';
  const products = Array.isArray(fiche.products) ? fiche.products : [];
  if (v.startsWith('p:')) { const p = products.find((x) => x.id === v.slice(2)); return p ? `Produit ${p.name || p.id}` : 'Un produit'; }
  if (v.startsWith('c:')) return `Catégorie ${v.slice(2)}`;
  if (v.startsWith('page:')) {
    const [path, part] = v.slice(5).split('#');
    if (part) { const c = [...new Set(products.map((x) => String(x.category ?? '').trim()).filter(Boolean))].find((c) => categorySlug(c) === part); return `Catégorie ${c ?? part}`; }
    return `Page ${pages.find((p) => p.path === path)?.name ?? 'Accueil'}`;
  }
  return 'Lien externe';
}

/** A section of product cases can show the products of ONE category (her own, as they come) instead of a choice made
 *  case by case: store.site.q[<section key>] = { cat }. */
export const sectionSource = (fiche: Fiche, key: string): string => String(bag(bag(bag(bag(fiche.store).site).q)[key]).cat ?? '');
export function withSectionSource(fiche: Fiche, key: string, cat: string): Fiche {
  const st = bag(fiche.store), site = bag(st.site), all = bag(site.q);
  if (cat) all[key] = { cat }; else delete all[key];
  if (Object.keys(all).length) site.q = all; else delete site.q;
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}
export const categoriesOf = (fiche: Fiche): string[] => [...new Set((Array.isArray(fiche.products) ? fiche.products : []).map((x) => String(x.category ?? '').trim()).filter(Boolean))];

/** Her brand, for the whole site: colours, buttons. Every value optional; none = the model's own. */
export interface Brand { /** the metal of a model with a metallic effect (MINUIT): one colour, the shine is drawn from it */ metal?: string; btnBg?: string; btnText?: string; bg?: string; text?: string; muted?: string; accent?: string; shape?: 'square' | 'round' | 'pill'; btnStyle?: 'fill' | 'outline'; logoH?: number; /** fonts of lib/fonts.ts: titles, sub-titles, texts of the interface, paragraphs */ headFont?: string; subFont?: string; textFont?: string; paraFont?: string; /** her colours for the model's own (the model's colour → hers; one she kept is written as itself), and « --paper » / « --bg »: the model's page background */ pal?: Record<string, string> }
/** The models drawn with a metallic effect, and their own metal (the colour its shine is made from). */
export const MODEL_METAL: Record<string, string> = { minuit: '#C4BAAE' };
export const METALS: [string, string][] = [['#C4BAAE', 'Champagne'], ['#D4AF37', 'Or'], ['#BFC1C6', 'Argent'], ['#C98B7E', 'Or rose'], ['#B07A45', 'Bronze']];
/** The shine of a metal: dark at the edges, light in the middle (the same recipe as the model's own, from one colour). */
export function metalGradient(hex: string): string {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mix = (to: number, t: number) => `#${c.map((v) => Math.round(v + (to - v) * t).toString(16).padStart(2, '0')).join('')}`;
  return `linear-gradient(90deg, ${mix(0, 0.28)}, ${mix(255, 0.62)} 50%, ${mix(0, 0.28)})`;
}
export const brandOf = (fiche: Fiche): Brand => bag(bag(bag(fiche.store).site).b) as Brand;
export function withBrand(fiche: Fiche, patch: Brand): Fiche {
  const st = bag(fiche.store), site = bag(st.site), one = { ...bag(site.b), ...patch } as Record<string, unknown>;
  for (const k of Object.keys(one)) if (one[k] === undefined || one[k] === '') delete one[k];
  if (Object.keys(one).length) site.b = one; else delete site.b;
  if (Object.keys(site).length) st.site = site; else delete st.site;
  return { ...fiche, store: st };
}

/** « hauts-t-shirts » → « Hauts t shirts »: a category of the model, read from its own link */
const unslug = (v: string) => { const w = decodeURIComponent(v).replace(/[-_]+/g, ' ').trim(); return w ? w[0]!.toUpperCase() + w.slice(1) : ''; };
/** Where a picture of the model leads by itself (its link in the page): « Catégorie Hauts », « Boutique », « Produit » */
export function modelLinkLabel(href: string): string {
  const h = href.trim();
  if (!h) return '';
  const hash = /#([a-z0-9-]+)$/i.exec(h);
  if (hash && /boutique|shop|catalogue/i.test(h)) return `Catégorie ${unslug(hash[1]!)}`;
  if (/produits?\//i.test(h)) return 'Produit du modèle';
  if (/boutique|shop|catalogue/i.test(h)) return 'Boutique';
  return 'Lien du modèle';
}
/** A picture that leads somewhere (a campaign banner, a slide): its name in its section (« Bannière », « Visuel 2 »)
 *  and what it is associated with: her choice (store.site.l), else the model's own link. */
export function photoTarget(fiche: Fiche, item: SiteItem, items: SiteItem[]): { who: string; to: string; own: boolean } {
  const peers = items.filter((x) => x.kind === 'i' && x.link && x.sec === item.sec);
  const who = peers.length > 1 ? `Visuel ${peers.findIndex((x) => x.key === item.key) + 1}` : 'Bannière';
  const v = siteValue(fiche, 'l', item.key.replace('|i|', '|l|')) ?? '';
  const prods = Array.isArray(fiche.products) ? fiche.products : [];
  if (v.startsWith('c:')) return { who, to: `Catégorie ${v.slice(2)}`, own: true };
  if (v.startsWith('p:')) return { who, to: `Produit ${prods.find((x) => x.id === v.slice(2))?.name ?? ''}`.trim(), own: true };
  return { who, to: modelLinkLabel(item.href) || 'Lien du modèle', own: false };
}
