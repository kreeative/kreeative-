/* Server code only (route handlers and server components). Jehre — a published store, read and served on the server (étape 3 of the migration: the work of the current site's
   api/store.js, api/catalogue.js and api/sitemap.js, unchanged in what it does).

   A store's address is <slug>.store.jehre.com, or her own domain once verified. It shows the designer model her
   account bought, in the frozen copy she bought (lib/frozenModels: the designer may change the model, her store does
   not move), or the site made to measure for her (CLIENT_SITES, read from the Kreeative site): the model's page with
   her store in it. The model's scripts read HER store (data-store), its pictures and styles stay with the copy, its
   page links stay on her address; the demo band goes, the model's name and city become
   hers. Never an element taken out of the model's page: her changes are numbered in page order (incident Sleekslay).
   jehre.com/b/<slug>/ sends to that address; the cart and the payment stay on jehre.com/b/<slug>/panier|paiement/. */

import { studioFiche } from './studio/jehre';
import { checkRedirects, resolveRedirect, type RedirectRule } from './studio/redirects';
import { PRODUCT_PAGE } from './productPage';
import { frozenBase, frozenFile, isFrozen, latestFrozen } from './frozenModels';

export const SB_URL = process.env.JEERE_SB_URL || 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const SB_KEY = process.env.JEERE_SB_KEY || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const COLS = 'id,slug,fiche,show_badge,published,published_at,custom_domain,domain_status,updated_at';

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
/** Her free address: <slug>.store.jehre.com (the wildcard domain). */
export const SHOP_HOST = /^([a-z0-9][a-z0-9-]{1,38}[a-z0-9])\.store\.jehre\.com$/;
/** Jehre's own hosts: never a store's own domain. */
export const JEHRE_HOST = /^(jehre\.com|www\.jehre\.com|jeere\.kreeative\.xyz|kreeative\.xyz|localhost|127\.0\.0\.1)$|\.kreeative\.xyz$|\.vercel\.app$/;

const MODEL_ORIGIN = process.env.JEERE_MODEL_SOURCE || 'https://kreeative.xyz/concepts/';
/** Her country from her WhatsApp number's code (the countries of the sign-up form). */
const DIAL_COUNTRY: Record<string, string> = { '225': 'Côte d’Ivoire', '221': 'Sénégal', '223': 'Mali', '226': 'Burkina Faso', '228': 'Togo', '229': 'Bénin', '227': 'Niger', '224': 'Guinée', '237': 'Cameroun', '243': 'RD Congo', '242': 'Congo', '241': 'Gabon', '212': 'Maroc', '1': 'Canada', '33': 'France', '32': 'Belgique' };
const countryOf = (st: Record<string, unknown>): string => {
  const dial = String(st.whatsapp || '').replace(/\D/g, '');
  return Object.entries(DIAL_COUNTRY).find(([code]) => dial.startsWith(code))?.[1] ?? '';
};
/** Her city and her country, for the addresses proposed at her checkout. */
export function countryOfRow(row: StoreRow): { city: string; country: string } {
  const st = isObj(row.fiche) && isObj(row.fiche.store) ? row.fiche.store : {};
  return { city: String(st.city || '').trim().slice(0, 60), country: countryOf(st) };
}
export const MODEL_NAMES: Record<string, string> = { seve: 'SÈVE', soyeuse: 'SOYEUSE', michou: 'MICHOU', anse: 'ANSE', regard: 'REGARD', vernie: 'VERNIE', minuit: 'MINUIT' };
/** The sites made to measure for a client (on the Kreeative site too, under the store's own name: 1), or at the
 *  address given (a site of kreeative.xyz/websites/). */
export const CLIENT_SITES: Record<string, 1 | string> = { 'sonia-luxury-hair': 1, lyzma: 1, marrasse: 1, 'pink-frame-studio': 'https://kreeative.xyz/websites/pink-frame-studio/' };
const ASSET = /\.(?:css|js|mjs|webp|avif|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|mp4|webm|json)(?:[?#].*)?$/i;

type Obj = Record<string, unknown>;
export type StoreRow = {
  id: string; slug: string; fiche: Obj | null; show_badge?: boolean; published?: boolean; published_at?: string | null;
  custom_domain?: string | null; domain_status?: string | null; updated_at?: string; preview?: boolean;
};
export type Got = { ok: true; row: StoreRow } | { ok: false; code: 'notfound' | 'network' };

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const headers = { apikey: SB_KEY, Accept: 'application/json' };

/** JSON inside a <script>: nothing in it can close the tag. */
export function jsonScript(o: unknown): string {
  return JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
const textEsc = (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A published store, by its address on Jehre or by her own domain. */
export async function fetchRow(q: { slug?: string; host?: string }): Promise<Got> {
  let qs: string;
  if (q.slug) {
    if (!SLUG_RE.test(q.slug)) return { ok: false, code: 'notfound' };
    qs = 'slug=eq.' + encodeURIComponent(q.slug) + '&limit=1';
  } else {
    const h = String(q.host || '');
    if (!/^[a-z0-9.-]{4,253}$/.test(h)) return { ok: false, code: 'notfound' };
    const alt = /^www\./.test(h) ? h.slice(4) : 'www.' + h;
    qs = 'custom_domain=in.(' + encodeURIComponent('"' + h + '","' + alt + '"') + ')&limit=2';
  }
  try {
    const r = await fetch(SB_URL + '/rest/v1/stores?select=' + COLS + '&published=is.true&' + qs, { headers, signal: AbortSignal.timeout(3500), cache: 'no-store' });
    if (r.status >= 500) return { ok: false, code: 'network' };
    const rows = r.ok ? await r.json() as StoreRow[] : null;
    if (!Array.isArray(rows) || !rows.length) return { ok: false, code: r.ok ? 'notfound' : 'network' };
    const row = (q.host && rows.length > 1 ? rows.find((x) => x.custom_domain === q.host) : undefined) || rows[0];
    return row ? { ok: true, row: await withStock(row) } : { ok: false, code: 'notfound' };
  } catch {
    return { ok: false, code: 'network' };
  }
}

/** Her pieces in stock (public.product_stock) laid on the fiche as `stock` ({ productId: pieces }): the site reads it
 *  (jeere-connect.js: « Épuisé » at 0). Without an answer, the fiche as it is. */
async function withStock(row: StoreRow): Promise<StoreRow> {
  if (!isObj(row.fiche)) return row;
  let map: Record<string, number> = {};
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/store_stock', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: row.slug }), signal: AbortSignal.timeout(2000), cache: 'no-store' });
    const d = r.ok ? await r.json() : null;
    if (isObj(d)) map = d as Record<string, number>;
  } catch { /* the fiche as it is */ }
  if (!Object.keys(map).length) return row;
  const had = isObj(row.fiche.stock) ? row.fiche.stock : {};
  return { ...row, fiche: { ...row.fiche, stock: { ...had, ...map } } };
}

/** « Aperçu privé » (client projects): the store published or not, for whoever has its token (rpc store_preview). */
export async function fetchPreview(slug: string, token: string): Promise<Got> {
  if (!SLUG_RE.test(slug) || !/^[A-Za-z0-9_-]{24,64}$/.test(token)) return { ok: false, code: 'notfound' };
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/store_preview', {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug, p_token: token }), signal: AbortSignal.timeout(3500), cache: 'no-store',
    });
    if (r.status >= 500) return { ok: false, code: 'network' };
    const row = r.ok ? await r.json() as StoreRow | null : null;
    if (!row || typeof row !== 'object' || !row.fiche) return { ok: false, code: 'notfound' };
    return { ok: true, row: { ...row, preview: true } };
  } catch {
    return { ok: false, code: 'network' };
  }
}

/** What her address shows: `model` (a model, a client's own site, or STUDIO) and, for a model she bought, `hash`: the
 *  frozen copy that is hers. No hash: read where it lives (the founder's model stores, the clients' own sites). */
export type Site = { model: string; hash: string | null };

/** The frozen copy of `model` this store has (public.store_model_version, table store_models). */
async function pinOf(slug: string, model: string | null): Promise<Site | null> {
  const r = await rpc('store_model_version', model ? { p_slug: slug, p_model: model } : { p_slug: slug });
  if (!isObj(r) || typeof r.model !== 'string' || !MODEL_NAMES[r.model]) return null;
  return isFrozen(r.model, r.hash) ? { model: r.model, hash: r.hash as string } : { model: r.model, hash: latestFrozen(r.model) };
}
/** The model her account paid for, in her copy; or null. */
async function boughtModel(slug: string): Promise<Site | null> {
  const pin = await pinOf(slug, null);
  if (pin) return pin;
  const m = await rpc('store_model', { p_slug: slug });
  return typeof m === 'string' && MODEL_NAMES[m] ? { model: m, hash: latestFrozen(m) } : null;
}
/** A model opened by name in the editor: the founder's own model store reads it where it is drawn; any other store,
 *  her copy, else (a model she tries before buying it) the last one, the one she would receive. */
export async function modelNamed(slug: string, model: string): Promise<Site> {
  if (slug === model) return { model, hash: null };
  return (await pinOf(slug, model)) ?? { model, hash: latestFrozen(model) };
}

async function rpc(name: string, body: Record<string, unknown>): Promise<unknown> {
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(2500), cache: 'no-store',
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** A site made in the Studio and published for this store: it takes the place of her model at her address. */
export const STUDIO = 'studio';
async function hasStudioSite(slug: string): Promise<boolean> {
  return (await rpc('studio_published', { p_slug: slug })) === true;
}
/** Her Studio page at `rest` ('' = home), or null when the site has no such page. */
export async function studioPage(slug: string, rest: string): Promise<string | null> {
  const clean = String(rest || '').replace(/^\/+|\/+$/g, '');
  if (clean && !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/i.test(clean)) return null;
  const html = await rpc('studio_page', { p_slug: slug, p_path: '/' + (clean ? clean + '/' : '') });
  return typeof html === 'string' && html ? html : null;
}

/** Her Studio site's redirections (« Réglages du site › Redirections », published with it; migration
    2026120814xxxx_jeere_studio_publish.sql › studio_redirects). None when the function is not there yet. */
export async function studioRedirects(slug: string): Promise<RedirectRule[]> {
  const r = await rpc('studio_redirects', { p_slug: slug });
  return Array.isArray(r) ? (r as RedirectRule[]).filter((x) => x && typeof x.id === 'string' && typeof x.from === 'string' && typeof x.to === 'string' && (x.code === 301 || x.code === 302)).slice(0, 200) : [];
}
/** Where a Studio site's address sends (its redirections), or null: an address of her site, a path or https. */
export function studioRedirect(rules: RedirectRule[], rest: string): { to: string; code: 301 | 302 } | null {
  // only the well-formed ones, never in a loop (the Studio says which are not)
  const bad = checkRedirects(rules);
  const hit = resolveRedirect(rules.filter((r) => !bad[r.id]), '/' + String(rest || '').replace(/^\/+/, ''));
  return hit && hit !== 'loop' ? hit : null;
}

/** Her Studio page with her published store in it, when the page has Jehre blocks (its connector draws it at once,
    without asking Supabase again). The fiche given is the Studio's: her model site's own cases and texts left out. */
export function withStudioStore(html: string | null, row: StoreRow): string | null {
  if (!html || !/jeere-(connect|booking)\.js/.test(html) || !isObj(row.fiche)) return html;
  return html.replace(/<head(\s[^>]*)?>/i, (h) => h + '<script>window.__JEHRE_STORE__=' + jsonScript({ slug: row.slug, fiche: studioFiche(row.fiche) }) + ';</script>');
}

/** What her address shows: her Studio site once published; else the model she bought; the founder's own model stores
    (their address IS the model's name) carry their model without a purchase; a client's own site. Null: no site to
    show (the old simple store). */
export async function siteOf(slug: string): Promise<Site | null> {
  if (await hasStudioSite(slug)) return { model: STUDIO, hash: null };
  return modelOf(slug);
}
/** The model of her store (the one she bought, the founder's model stores, a client's own site), Studio aside. */
export async function modelOf(slug: string): Promise<Site | null> {
  return (await boughtModel(slug)) || (MODEL_NAMES[slug] || CLIENT_SITES[slug] ? { model: slug, hash: null } : null);
}

/** Her own address: her domain once verified, else <slug>.store.jehre.com. */
export function ownOrigin(row: StoreRow): string {
  const own = row.custom_domain && row.domain_status === 'verified' ? row.custom_domain : row.slug + '.store.jehre.com';
  return 'https://' + own;
}

function storeOf(row: StoreRow): Obj {
  const f = isObj(row.fiche) ? row.fiche : {};
  return isObj(f.store) ? f.store : {};
}

/** A word written with at least one ornamental (private) character, of the model's name's length, whose plain letters
    are the model's own at their place: the model's name drawn as a logo. */
function ornamentOf(word: string, model: string): boolean {
  const chars = word.match(/&#x[0-9a-fA-F]+;|[\s\S]/g) || [];
  const letters = Array.from(model);
  if (chars.length !== letters.length) return false;
  let pua = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    if (c.length > 1 || /[\uE000-\uF8FF]/.test(c)) { const cp = c.length > 1 ? parseInt(c.slice(3, -1), 16) : c.codePointAt(0)!; if (cp < 0xe000 || cp > 0xf8ff) return false; pua = true; }
    else if (c.toUpperCase() !== letters[i]!.toUpperCase()) return false;
  }
  return pua;
}

/** The model's (or her made-to-measure site's) page at `rest`, with her store in it. Null when it cannot be read.
 *  `edit`: the page the editor and « Aperçu » show (her address, ?apercu=<token>&edition=1): prepared exactly as her
 *  site online, except what her draft decides — her name, city and country are drawn by the connector from the draft
 *  the editor sends (not written here from the saved store), the saved store is not put in the page, and a page never
 *  leaves for the payment. One way to draw her site: what the editor shows is what her clients will see. */
export async function modelPage({ model, hash }: Site, rest: string, row: StoreRow, canonical: string, opts: { edit?: boolean } = {}): Promise<string | null> {
  const client = !!CLIENT_SITES[model];
  const edit = !!opts.edit;
  const clean = String(rest || '').replace(/^\/+/, '').replace(/\.\.+/g, '');
  if (clean && !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/i.test(clean)) return null;
  const asked = clean && !clean.endsWith('/') ? clean + '/' : clean;
  // the page of one of her products (/produits/<nom>/, the address stays): always the model's one product page
  // (lib/productPage), so what she changed on « Produit » in the editor is on each of them. The product is the one
  // ?p= names (her cards add it), else the one the model's page of that address shows (told to the connector).
  const tpl = !client ? PRODUCT_PAGE[model] : undefined;
  // where the model is read: her frozen copy, or (the founder's model stores, a client's own site) the Kreeative site
  const own = CLIENT_SITES[model];
  const base = hash ? frozenBase(model, hash) : typeof own === 'string' ? own : MODEL_ORIGIN + model + '/';
  const readPage = async (path: string): Promise<string | null> => {
    if (hash) return frozenFile(model, hash, path + 'index.html');
    try {
      const r = await fetch(base + path, { signal: AbortSignal.timeout(4000), headers: { Accept: 'text/html' }, cache: 'no-store' });
      return r.ok && /text\/html/.test(r.headers.get('content-type') || '') ? await r.text() : null;
    } catch { return null; }
  };
  let named = '';
  if (tpl && asked !== tpl && /^produits\/[a-z0-9-]+\/$/i.test(asked)) {
    const a = await readPage(asked);
    if (a === null) return null;
    named = (/\bdata-jeere-product="([A-Za-z0-9_-]{1,64})"/.exec(a) || [])[1] || '';
  }
  const path = (named || (tpl && asked === tpl) ? tpl : asked) || '';
  const pageUrl = base + path;
  const read = await readPage(path);
  if (read === null) return null;
  let html = read;
  if (named) html = html.replace(/<head(\s[^>]*)?>/i, (h) => h + '\n<meta name="jeere-product" content="' + named + '">');
  const abs = (v: string) => { try { return new URL(v, pageUrl).href; } catch { return v; } };
  // pictures, styles and scripts from where the model is read; page links stay relative (her address)
  html = html.replace(/\b(src|href|poster)=("|')([^"']+)\2/g, (all, a: string, q: string, v: string) => (/^(?:[a-z]+:|\/\/|#|data:)/i.test(v) || !ASSET.test(v) ? all : a + '=' + q + abs(v) + q));
  html = html.replace(/\bsrcset=("|')([^"']+)\1/g, (_all, q: string, v: string) => 'srcset=' + q + v.split(',').map((part) => { const t = part.trim().split(/\s+/), first = t[0] || ''; return /^(?:[a-z]+:|\/\/|data:)/i.test(first) ? part : [abs(first)].concat(t.slice(1)).join(' '); }).join(', ') + q);
  // pictures named in the page's own styles (url(img/…) in a <style> or a style=""): from where the model is read too
  html = html.replace(/url\((\s*)("|'|)([^"')]+)\2(\s*)\)/g, (all, s1: string, q: string, v: string, s2: string) => (/^(?:[a-z]+:|\/\/|#|data:)/i.test(v.trim()) || !ASSET.test(v.trim()) ? all : 'url(' + s1 + q + abs(v.trim()) + q + s2 + ')'));
  // every page of her site reads her store (the booking pages of a model do not carry the script)
  if (!client && !/jeere-connect\.js/.test(html)) html = html.replace('</head>', '<script src="https://jehre.com/connect/jeere-connect.js" data-store="' + row.slug + '" defer></script>\n</head>');
  // her store, not the model's; the connector from Jehre itself (an older address only redirects to it), told which
  // model the page is (data-store names her store, not the model: the model's name in its logo is found by it)
  if (!client) html = html.replace(/(<script\b[^>]*\bsrc=["'])(?:https?:)?\/\/[a-z0-9.-]+(\/connect\/jeere-(?:connect|booking)\.js)(?=["'?#])/gi, '$1https://jehre.com$2');
  html = html.replace(/data-store="[a-z0-9-]+"/g, 'data-store="' + row.slug + '"');
  if (!client && MODEL_NAMES[model]) html = html.replace(/(<script\b[^>]*jeere-connect\.js[^>]*?)(\s+data-model="[^"]*")?(\s*(?:defer)?\s*>)/gi, (_all, a: string, _m: string, b: string) => a + ' data-model="' + model + '"' + b);
  // her published store comes with the page (the connector draws it at once), and the page waits hidden until her
  // texts and photos are in it, so the model's own never show for a moment (at most 1,5 s, then shown anyway)
  if (!client && !edit && isObj(row.fiche)) {
    html = html.replace(/<head(\s[^>]*)?>/i, (h) => h + '\n<style>html.jeere-wait body{opacity:0}</style><script>document.documentElement.classList.add("jeere-wait");setTimeout(function(){document.documentElement.classList.remove("jeere-wait")},1500);window.__JEHRE_STORE__=' + jsonScript({ slug: row.slug, fiche: row.fiche }) + ';</script>');
  }
  // the model's checkout script names the model's demo store (var SLUG = '<model>'): her orders must reach HER
  // store, so the script is read here and given her name (served inline as a data: script, still deferred)
  const ck = base + 'commande/commande.js';
  // a transfer to her own number needs the capture of the transfer (the `orders` function refuses the order without
  // it): the model's own order page cannot ask for it, so her buyers go to the Jehre checkout, which does
  const pay = isObj(row.fiche) && isObj(row.fiche.store) && isObj(row.fiche.store.pay) ? row.fiche.store.pay : {};
  const needsCapture = ['orange', 'mtn', 'moov', 'wavePhone'].some((k) => typeof pay[k] === 'string' && /\d{8}/.test(pay[k] as string));
  if (!client && !edit && needsCapture && html.includes(ck)) {
    html = html.split('src="' + ck + '"').join('data-off="' + ck + '"');
    html = html.replace(/<head(\s[^>]*)?>/i, (h) => h + '\n<style>body{visibility:hidden}</style><script>(function(){var n=0;(function go(){var c=window.JeereConnect;'
      + 'if(c&&c.checkoutUrl){var u=c.checkoutUrl().replace(/&retour=[^&]*/,"")+(c.checkoutUrl().indexOf("?")>0?"&":"?")+"retour="+encodeURIComponent(location.origin+"/");location.replace(u);return}'
      + 'if(++n<100)setTimeout(go,50);else document.body.style.visibility="visible"})()})();</script>');
  } else if (!client && html.includes(ck)) {
    try {
      let js = hash ? (await frozenFile(model, hash, 'commande/commande.js')) ?? ''
        : await fetch(ck, { signal: AbortSignal.timeout(3000), cache: 'no-store' }).then((j) => (j.ok ? j.text() : ''));
      const named = new RegExp("var SLUG = '" + escRe(model) + "';");
      if (named.test(js)) {
        js = js.replace(named, "var SLUG = '" + row.slug + "';").replace(new RegExp("'" + escRe(model) + ":derniere-commande'", 'g'), "'" + row.slug + ":derniere-commande'");
        html = html.split('src="' + ck + '"').join('src="data:text/javascript;base64,' + Buffer.from(js, 'utf8').toString('base64') + '"');
      }
    } catch { /* the page keeps the model's script */ }
  }
  // the demo band and the demo words
  html = html.replace(/<p class="concept">[\s\S]*?<\/p>/g, '').replace(/<div class="concept-bar"[\s\S]*?<\/div>/g, '');
  // ANSE's footer and checkout say its orders are tests (« Boutique de démonstration par Kreeative … — commandes test,
  // aucun sac n'est expédié. Photos utilisées à titre d'illustration uniquement. »): on her store, only the credit stays
  // (words taken out of a sentence, never an element)
  html = html.replace(/(?:Boutique|Site|Studio) de démonstration par(?=\s*<a)/g, 'Modèle par')
    .replace(/\s*—\s*commandes? test,? aucun (?:sac|produit|article) n['’]est expédié\.?(?:\s*Photos utilisées à titre d['’]illustration uniquement\.)?/gi, '.')
    .replace(/\.\.(?=\s*·)/g, '.')
    .replace(/\s*Commandes? test(?:&nbsp;|\u00a0|\s)*:\s*aucun (?:sac|produit|article) n['’]est expédié\./gi, '');
  html = html.replace(/\s*(?:—|-)\s*(?:boutique|site) de démonstration\.?/gi, '').replace(/<p class="avis__note-exemple">[\s\S]*?<\/p>/g, '');
  html = html.replace(/,? ?(?:studio|boutique|site) de démonstration ?:?/gi, ' :').replace(/ : :/g, ' :');
  html = html.replace(/\s*(?:·|—|-|\|)\s*Concept de site par Kreeative/gi, '');
  // the address search engines keep: her own domain once verified, else her free address
  if (canonical && !/rel="canonical"/.test(html)) {
    const u = canonical + (clean ? '/' + clean.replace(/\/?$/, '/') : '/');
    html = html.replace('</head>', '<link rel="canonical" href="' + textEsc(u) + '">\n<meta property="og:url" content="' + textEsc(u) + '">\n<meta property="og:type" content="website">\n</head>');
  }
  html = html.replace(/<meta name="robots" content="noindex, nofollow">/, '<meta name="robots" content="' + (row.preview ? 'noindex' : 'index, follow') + '">');
  if (client || edit) return html;   // a site made for her already carries her name and her city
  // her name and city in place of the model's; without a name, her address (never the model's own name on her shop)
  const st = storeOf(row);
  const name = String(st.name || (row.slug !== model ? row.slug : '') || '').trim().slice(0, 40);
  const city = (String(st.city || '').split(',')[0] || '').trim().slice(0, 40);
  const n = MODEL_NAMES[model];
  if (name && n) {
    // « MICHOU » and « Michou » (the header logo); never the lower-case form, which is in the model's addresses
    const t = n.charAt(0) + n.slice(1).toLowerCase();
    [n, t].forEach((w) => { html = html.replace(new RegExp('(?<![\\p{L}/._-])' + escRe(w) + '(?![\\p{L}/._-])', 'gu'), textEsc(name)); });
    // the name drawn in ornamental letters of the model's font (SOYEUSE's logo: private characters, often written
    // &#xe020;), letter for letter the model's name where it has plain letters: it is her name too
    html = html.replace(/(?:&#x[eEfF][0-9a-fA-F]{3};|[\uE000-\uF8FF]|[A-ZÀ-Þ])+/g, (w) => (ornamentOf(w, n) ? textEsc(name) : w));
    // a logo that writes it in small letters (SÈVE: « sève »); only there, the word may be in her sentences
    html = html.replace(new RegExp('(class="[^"]*\\b(?:logo|brand|logo__mark)\\b[^"]*"[^>]*>)(\\s*)' + escRe(n.toLocaleLowerCase('fr')) + '(\\s*<)', 'g'), (_a, a: string, b: string, c: string) => a + b + textEsc(name) + c);
  }
  if (city && city !== 'Abidjan') html = html.replace(/(?<![\p{L}-])Abidjan(?![\p{L}])/gu, textEsc(city)).replace(/(?<![\p{L}-])ABIDJAN(?![\p{L}])/gu, textEsc(city.toLocaleUpperCase('fr')));
  // the model's country after her city (« Yaoundé, Côte d'Ivoire ») becomes her country, read from her WhatsApp
  // number (+237 → Cameroun); unknown, the country leaves the line (never a wrong country under her city)
  if (city && city !== 'Abidjan') {
    const country = countryOf(st);
    if (country !== 'Côte d’Ivoire') html = html.replace(new RegExp('(' + escRe(textEsc(city)) + ')\\s*,\\s*Côte d(?:’|\'|&#39;|&rsquo;)Ivoire', 'gu'), (_a, c: string) => c + (country ? ', ' + textEsc(country) : ''));
  }
  // no city given: the model's city leaves the sentences of her site (« Sur rendez-vous · Abidjan » → « Sur rendez-vous »).
  // Never an element taken out: her changes are numbered in page order, a missing element would move them all.
  if (row.slug !== model && !city) html = html.replace(/(?<=[\p{L}.!?)»])\s*(?:·|—|,)\s*(?:Abidjan|ABIDJAN)(?![\p{L}])/gu, '').replace(/\s+à Abidjan(?![\p{L}])/gu, '');
  return html;
}

/* ------------------------------------------------------------------ the catalogue feed for Meta
   https://<slug>.store.jehre.com/catalogue.csv or https://jehre.com/b/<slug>/catalogue.csv: her products as a data
   feed (Meta Commerce Manager › Catalogue › Sources de données › Flux programmé). Published store only; a product
   without one of her photos is left out (Meta needs one). */
const CUR: Record<string, string> = { XOF: 'XOF', CAD: 'CAD', USD: 'USD', EUR: 'EUR', MAD: 'MAD' };
const cell = (v: unknown) => { const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

export async function catalogueResponse(slug: string): Promise<Response> {
  const text = (body: string, status: number) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  if (!SLUG_RE.test(slug)) return text('Boutique introuvable', 404);
  let row: { slug: string; fiche: unknown; custom_domain: string | null } | null = null;
  try {
    const r = await fetch(SB_URL + '/rest/v1/stores?slug=eq.' + encodeURIComponent(slug) + '&published=is.true&select=slug,fiche,custom_domain', { headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, cache: 'no-store' });
    row = r.ok ? (await r.json())[0] ?? null : null;
  } catch { row = null; }
  if (!row) return text('Boutique introuvable ou pas encore en ligne', 404);
  const f = isObj(row.fiche) ? row.fiche : {};
  const st = isObj(f.store) ? f.store : {};
  const cur = CUR[String(st.currency || '').toUpperCase()] || 'XOF';
  const base = row.custom_domain ? 'https://' + String(row.custom_domain).replace(/^www\./, '') + '/' : 'https://' + slug + '.store.jehre.com/';
  const brand = String(st.name || slug).slice(0, 100);
  const lines = [['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'additional_image_link', 'brand', 'product_type'].join(',')];
  (Array.isArray(f.products) ? f.products : []).forEach((p: unknown) => {
    if (!isObj(p) || !p.id || !p.name) return;
    const imgs = (Array.isArray(p.images) ? p.images : []).filter((u): u is string => typeof u === 'string' && /^https:\/\//.test(u));
    const img = typeof p.image === 'string' && /^https:\/\//.test(p.image) ? p.image : imgs[0];
    if (!img) return;
    const price = Math.max(0, Number(p.price) || 0);
    const off = p.stock === 0 || p.available === false;
    lines.push([p.id, String(p.name).slice(0, 150), String(p.description || p.name).slice(0, 5000), off ? 'out of stock' : 'in stock', 'new',
      (cur === 'XOF' ? Math.round(price) : price.toFixed(2)) + ' ' + cur, base + '?produit=' + encodeURIComponent(String(p.id)), img, imgs.filter((u) => u !== img).slice(0, 9).join(','), brand, String(p.category || '')].map(cell).join(','));
  });
  return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}

/* ------------------------------------------------------------------ the stores' sitemap
   https://jehre.com/b/sitemap.xml: the list is made by the Edge Function `store-sitemap` (every published store, its
   pages and its products); Supabase serves it as text/plain, so it is served again here as XML, cached 15 minutes. */
const SITEMAP_SOURCE = process.env.JEERE_SITEMAP_URL || SB_URL + '/functions/v1/store-sitemap';
const EMPTY_SITEMAP = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n';

export async function sitemapResponse(): Promise<Response> {
  let xml = '', ok = false;
  try {
    const r = await fetch(SITEMAP_SOURCE, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
    xml = await r.text();
    ok = r.ok && /^<\?xml[\s\S]*<urlset[\s\S]*<\/urlset>\s*$/.test(xml);
  } catch { ok = false; }
  const h: Record<string, string> = { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': ok ? 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600' : 'no-store' };
  if (!ok) h['Retry-After'] = '600';
  return new Response(ok ? xml : EMPTY_SITEMAP, { status: ok ? 200 : 503, headers: h });
}
