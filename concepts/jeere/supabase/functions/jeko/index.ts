// Jehre — Edge Function `jeko` (Supabase project « Jehre », ref aezchxfvzfoqlvzchqyk): mobile money paid
// automatically, with Jèko (Côte d'Ivoire: Wave, Orange Money, MTN, Moov, Djamo). Jehre is a Jèko « Service
// Provider »: each store links its OWN Jèko account (she accepts in the Jèko app); the customer pays on Jèko's page,
// the money goes to the store's Jèko account, never to Jehre; Jèko tells Jehre, and the order is paid on its own.
// Jehre's commission, if any, is the fee catalog it assigns to the store in Jèko (Jèko takes it, not this code).
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/jeko
//   headers: apikey: <publishable key>[, Authorization: Bearer <session> for the store's managers]
//   body: { action: 'status', storeId }                   → { ok, configured, state, phone, name }            managers
//         { action: 'link', storeId, phone }              → { ok, state, redirectUrl }  a request to her Jèko app  owner
//         { action: 'refresh', storeId }                  → { ok, state }  asks Jèko where the link is          managers
//         { action: 'unlink', storeId }                   → { ok }  forgets the link here (Jèko keeps her account) owner
//         { action: 'available', slug }                   → { ok, jeko, methods }  does this store take Jèko?      anyone
//         { action: 'checkout', orderId, method, returnUrl } → { ok, url }  Jèko's page for an order of the `orders`
//                                                           function (amount from the order, never the browser) anyone
//         { action: 'confirm', slug, number }             → { ok, paid }  read from Jèko, paid → « payée »          anyone
//   Jèko's webhooks POST here with a Jeko-Signature header (HMAC-SHA256 of the raw body, hex):
//     ?hook=jehre            Jehre's own (Service Provider): SERVICE_PROVIDER_LINK_REQUEST → the link is finished
//     ?hook=store&s=<store>  the store's (made by Jehre for her): TRANSACTION_COMPLETED → the order is paid
//
// Secrets (Supabase › Edge Functions › Secrets), all from Jèko's dashboard (Paramètres › API & Webhooks) once
// Jehre is a Service Provider: JEKO_API_KEY and JEKO_API_KEY_ID (Jehre's key; scopes merchants:write,
// api_keys:write, webhooks:write), JEKO_WEBHOOK_SECRET (the secret of Jehre's webhook, URL …/jeko?hook=jehre).
// Optional: JEKO_FEE_CATALOGS, JSON by plan, e.g. {"gratuit":"<uuid>","essentiel":"<uuid>"} (catalogs made in Jèko's
// dashboard: Jehre's commission per plan); JEERE_SITE (https://jehre.com).
// Without the keys the function says « bientôt » and nothing changes for the stores.
// Deployed with verify_jwt = false (the publishable key is not a JWT; Jèko sends no JWT): checked here.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const JEKO = (Deno.env.get('JEKO_API_URL') ?? 'https://api.jeko.africa').replace(/\/$/, '');
const SP_KEY = (Deno.env.get('JEKO_API_KEY') ?? '').trim();
const SP_KEY_ID = (Deno.env.get('JEKO_API_KEY_ID') ?? '').trim();
const SP_HOOK_SECRET = (Deno.env.get('JEKO_WEBHOOK_SECRET') ?? '').trim();
const FEE_CATALOGS: Record<string, string> = (() => {
  try { const o = JSON.parse(Deno.env.get('JEKO_FEE_CATALOGS') ?? '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
})();
const SITE = (Deno.env.get('JEERE_SITE') ?? 'https://jehre.com').replace(/\/$/, '');
const CONFIGURED = !!(SP_KEY && SP_KEY_ID && SP_HOOK_SECRET);
const SELF = SUPABASE_URL + '/functions/v1/jeko';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400'
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_CONFIGURED = 'Le paiement mobile automatique (Jèko) arrive bientôt sur Jehre.';
// what a customer may pay with on Jèko's page (Jèko's own names); « jeko » and « pi » are left out
const METHODS = ['wave', 'orange', 'mtn', 'moov', 'djamo'];
export const METHOD_NAMES: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money', djamo: 'Djamo' };

/* ------------------------------------------------------------------ data */
const admin = (path: string, init: RequestInit = {}) => fetch(SUPABASE_URL + '/rest/v1/' + path, {
  ...init, headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) }
});
async function rows(path: string) { const r = await admin(path); return r.ok ? await r.json() as Obj[] : []; }
async function linkOf(storeId: string): Promise<Obj | null> { return (await rows('store_jeko?select=*&store_id=eq.' + storeId))[0] ?? null; }
async function saveLink(storeId: string, patch: Obj) {
  await admin('store_jeko?store_id=eq.' + storeId, { method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) });
}
// a phone typed by her: « 07 07 12 34 56 », « +225 0707123456 », « 225… » → « +2250707123456 »
export function phoneOf(v: unknown): string {
  const d = String(v ?? '').replace(/[^\d+]/g, '').replace(/^00/, '+');
  const n = d.startsWith('+225') ? d.slice(4) : d.startsWith('225') && d.length === 13 ? d.slice(3) : d.replace(/^\+/, '');
  return /^(01|05|07)\d{8}$/.test(n) ? '+225' + n : '';
}

// A push notification to the store's owner and team (the `push` function); never blocks nor breaks the caller
async function notify(storeId: unknown, title: string, body: string, url: string, tag: string) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
    await fetch(SUPABASE_URL + '/functions/v1/push', { method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE, 'x-jeere-internal': SECRET },
      body: JSON.stringify({ action: 'notify', storeId: String(storeId ?? ''), title, body, url, tag }) }).catch(() => null);
    clearTimeout(t);
  } catch { /* a notification is a bonus */ }
}
function moneyOf(o: Obj) { return String(Math.round(Number(o.total) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FCFA'; }
async function userOf(req: Request): Promise<{ id: string } | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth) || auth.includes(PUBLISHABLE)) return null;
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  return u && typeof u.id === 'string' ? { id: u.id } : null;
}
async function canManage(store: Obj, userId: string) {
  if (store.owner === userId) return true;
  return (await rows('store_members?select=user_id&store_id=eq.' + store.id + '&user_id=eq.' + userId)).length > 0;
}

/* ------------------------------------------------------------------ Jèko (its Partner API, JSON) */
async function jeko(method: string, path: string, body?: unknown, key = { id: SP_KEY_ID, key: SP_KEY }): Promise<{ ok: boolean; status: number; data: Obj & { list?: Obj[] } }> {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(JEKO + path, {
      method, signal: ctl.signal,
      headers: { 'X-API-KEY': key.key, 'X-API-KEY-ID': key.id, 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    clearTimeout(t);
    const raw = await r.json().catch(() => ({}));
    const data = (Array.isArray(raw) ? { list: raw } : isObj(raw) ? raw : {}) as Obj & { list?: Obj[] };
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: { id: 'network', message: 'Jèko ne répond pas.' } }; }
}
const merchantKey = (l: Obj) => ({ id: String(l.api_key_id ?? ''), key: String(l.api_key ?? '') });
// Jèko's errors, in her words
function jekoError(d: Obj): string {
  const id = String(d.id ?? '');
  const known: Record<string, string> = {
    user_not_found: 'Aucun compte Jèko avec ce numéro. Créez votre compte dans l’app Jèko, puis réessayez.',
    no_owned_business: 'Ce numéro Jèko n’a pas encore de compte professionnel. Ouvrez-le dans l’app Jèko, puis réessayez.',
    already_linked: 'Ce compte Jèko est déjà relié à Jehre.',
    business_not_enabled_for_api_access: 'Ce compte Jèko doit d’abord terminer ses informations dans l’app Jèko.',
    monthly_collection_limit_exceeded: 'Le plafond mensuel du compte Jèko de la boutique est atteint.',
    operating_balance_limit_exceeded: 'Le plafond du compte Jèko de la boutique est atteint.',
    payment_method_disabled: 'Ce moyen de paiement est fermé pour le moment. Choisissez-en un autre.',
    unsupported_payment_method: 'Ce moyen de paiement n’est pas proposé.',
    pay_ins_disabled: 'Jèko ne prend pas de paiements pour le moment. Réessayez plus tard.',
    network: 'Jèko ne répond pas. Réessayez dans un instant.',
  };
  return known[id] ?? 'Jèko a refusé la demande. Réessayez dans un instant.';
}

/* ------------------------------------------------------------------ the link: her account, Jehre's key for it */
// once she accepted in the Jèko app: a key for her business, the store Jèko made for Jehre, its webhook, the fee
async function finish(l: Obj, merchantBusinessId: string, merchantName = ''): Promise<boolean> {
  const storeId = String(l.store_id);
  const patch: Obj = { merchant_business_id: merchantBusinessId, ...(merchantName ? { merchant_name: str(merchantName, 255) } : {}) };
  let key = merchantKey(l);
  if (!key.id || !key.key) {
    const k = await jeko('POST', '/partner_api/service_providers/business_api_keys', { merchantBusinessId, name: 'Jehre · ' + storeId.slice(0, 8), scopes: ['stores:read', 'payments:read', 'payments:write', 'transactions:read'] });
    if (!k.ok || typeof k.data.key !== 'string' || typeof k.data.id !== 'string') { await saveLink(storeId, patch); return false; }
    key = { id: k.data.id, key: k.data.key };
    patch.api_key_id = key.id; patch.api_key = key.key;
    // saved at once: Jèko shows the secret only once
    await saveLink(storeId, patch);
  }
  if (!l.jeko_store_id) {
    // the store dedicated to Jehre in her account (Jèko makes one per Service Provider): the key sees it
    const s = await jeko('GET', '/partner_api/stores', undefined, key);
    const list = (s.data.list ?? (Array.isArray(s.data.data) ? s.data.data as Obj[] : [])).filter(isObj);
    const one = list.find((x) => /jehre/i.test(String(x.name ?? ''))) ?? list[0];
    if (!s.ok || !one || !UUID.test(String(one.id ?? ''))) { await saveLink(storeId, patch); return false; }
    patch.jeko_store_id = String(one.id);
  }
  if (!l.webhook_id) {
    const w = await jeko('POST', '/partner_api/service_providers/business_webhook_subscriptions', { merchantBusinessId, url: SELF + '?hook=store&s=' + storeId, name: 'Jehre', events: ['TRANSACTION_COMPLETED'] });
    if (w.ok && typeof w.data.secret === 'string' && UUID.test(String(w.data.id ?? ''))) { patch.webhook_id = String(w.data.id); patch.webhook_secret = w.data.secret; }
    // without it the order is still confirmed when the customer comes back (« confirm »), only later otherwise
  }
  const st = (await rows('stores?select=plan&id=eq.' + storeId))[0];
  const cat = str(FEE_CATALOGS[String(st?.plan ?? 'gratuit')] ?? FEE_CATALOGS.default ?? '', 40);
  if (UUID.test(cat) && cat !== String(l.fee_catalog_id ?? '')) {
    const f = await jeko('PUT', '/partner_api/service_providers/business_links/' + merchantBusinessId + '/fee_catalog', { feeCatalogId: cat });
    if (f.ok) patch.fee_catalog_id = cat;
  }
  patch.status = 'lie'; patch.linked_at = l.linked_at ?? new Date().toISOString();
  await saveLink(storeId, patch);
  if (l.status !== 'lie') await notify(storeId, 'Jèko est relié', 'Vos clients paient Wave, Orange Money, MTN et Moov en un geste : la commande est payée toute seule.', '/admin/paiements/', 'jeko-' + storeId);
  return true;
}
// where her link is, asked to Jèko (the webhook may be late, or lost)
async function refresh(l: Obj): Promise<Obj> {
  if (!CONFIGURED) return l;
  if (l.status === 'lie' && l.api_key && l.jeko_store_id) return l;
  const r = await jeko('GET', '/partner_api/service_providers/business_links');
  const list = (r.data.list ?? (Array.isArray(r.data.data) ? r.data.data as Obj[] : [])).filter(isObj);
  const mine = list.find((x) => (l.merchant_business_id && String(x.merchantBusinessId) === String(l.merchant_business_id)));
  if (mine) { await finish(l, String(mine.merchantBusinessId), str(mine.merchantBusinessName, 255)); return (await linkOf(String(l.store_id))) ?? l; }
  return l;
}
const stateOf = (l: Obj | null) => (!l ? 'off' : l.status === 'lie' && l.api_key && l.jeko_store_id ? 'on' : l.status === 'lie' ? 'pending' : String(l.status));

/* ------------------------------------------------------------------ webhooks */
async function hmacHex(secret: string, body: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function signed(secret: string, body: string, header: string) { return !!secret && same(header.trim().toLowerCase(), await hmacHex(secret, body)); }

// an order paid: read from Jèko itself (never only from what was sent), on THIS store's own Jèko store, for the
// payment request Jehre opened for THIS order
async function settle(o: Obj, l: Obj): Promise<'paid' | 'failed' | 'pending'> {
  const ref = String(o.payment_ref ?? '');
  if (!UUID.test(ref)) return 'pending';
  const r = await jeko('GET', '/partner_api/payment_requests/' + ref, undefined, merchantKey(l));
  if (!r.ok) return 'pending';
  const p = r.data;
  if (String(p.storeId ?? '') !== String(l.jeko_store_id ?? '') || !String(p.reference ?? '').startsWith(refBase(o))) return 'pending';
  const status = String(p.status ?? '');
  if (status === 'error') {
    await admin('orders?id=eq.' + o.id + '&payment_status=eq.en_attente', { method: 'PATCH', body: JSON.stringify({ payment_status: 'echouee', updated_at: new Date().toISOString() }) });
    return 'failed';
  }
  if (status !== 'success') return 'pending';
  const patch: Obj = { payment_status: 'payee', paid_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  if (o.status === 'nouvelle') patch.status = 'confirmee';
  // only the first to mark it paid (webhook or the customer's return) sends the notification
  const done = await admin('orders?id=eq.' + o.id + '&or=(payment_status.is.null,payment_status.neq.payee)', { method: 'PATCH', body: JSON.stringify(patch) });
  const changed = done.ok ? ((await done.json().catch(() => [])) as Obj[]).length > 0 : false;
  if (changed) await notify(o.store_id, 'Paiement reçu', 'Commande n° ' + o.number + ' payée par ' + (str(o.payment, 40) || 'mobile money') + ' · ' + moneyOf(o), '/admin/#commandes', 'paid-' + o.id);
  return 'paid';
}
const refBase = (o: Obj) => 'jehre-' + String(o.id).replace(/-/g, '').slice(0, 24) + '-';

async function webhook(req: Request, url: URL): Promise<Response> {
  const raw = await req.text();
  const sig = req.headers.get('Jeko-Signature') ?? '';
  const event = req.headers.get('Jeko-Event') ?? '';
  let b: Obj = {};
  try { const x = JSON.parse(raw); if (isObj(x)) b = x; } catch { /* checked below */ }
  const hook = url.searchParams.get('hook');
  if (hook === 'jehre') {
    if (!(await signed(SP_HOOK_SECRET, raw, sig))) return json({ ok: false, code: 'signature' }, 401);
    if (event === 'SERVICE_PROVIDER_LINK_REQUEST' && UUID.test(String(b.id ?? ''))) {
      const l = (await rows('store_jeko?select=*&link_request_id=eq.' + b.id))[0];
      if (!l) return json({ ok: true, ignored: 'request' });
      const st = String(b.status ?? '');
      if (st === 'accepted' && UUID.test(String(b.merchantBusinessId ?? ''))) await finish(l, String(b.merchantBusinessId), str(b.merchantBusinessName, 255));
      else if (st === 'rejected' || st === 'expired') await saveLink(String(l.store_id), { status: st === 'rejected' ? 'refuse' : 'expire' });
    }
    return json({ ok: true });
  }
  if (hook === 'store') {
    const storeId = str(url.searchParams.get('s'), 40);
    const l = UUID.test(storeId) ? await linkOf(storeId) : null;
    if (!l || !(await signed(String(l.webhook_secret ?? ''), raw, sig))) return json({ ok: false, code: 'signature' }, 401);
    const det = isObj(b.transactionDetails) ? b.transactionDetails as Obj : {};
    const prId = str(det.id, 40), ref = str(det.reference, 100);
    if (String(b.transactionType ?? '') !== 'payment' || !UUID.test(prId)) return json({ ok: true });
    const o = (await rows('orders?select=id,store_id,number,total,currency,payment,payment_ref,payment_status,status&store_id=eq.' + storeId + '&payment_ref=eq.' + prId))[0];
    if (!o || o.payment_status === 'payee' || !ref.startsWith(refBase(o))) return json({ ok: true, ignored: 'order' });
    await settle(o, l);
    return json({ ok: true });
  }
  return json({ ok: false, code: 'hook' }, 404);
}

/* ------------------------------------------------------------------ the handler */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);
  if (!SECRET) return json({ ok: false, code: 'config', message: 'Clé serveur absente.' }, 500);
  const url = new URL(req.url);
  if (url.searchParams.get('hook') || req.headers.get('Jeko-Signature')) return webhook(req, url);
  let b: Obj = {};
  try { const x = await req.json(); if (isObj(x)) b = x; } catch { /* empty */ }
  const action = String(b.action ?? '');

  // does this store take Jèko? (the checkout asks before offering it)
  if (action === 'available') {
    const slug = str(b.slug, 40).toLowerCase();
    const st = /^[a-z0-9-]{3,40}$/.test(slug) ? (await rows('stores?select=id&published=is.true&slug=eq.' + encodeURIComponent(slug)))[0] : undefined;
    const l = st && CONFIGURED ? await linkOf(String(st.id)) : null;
    const on = stateOf(l) === 'on';
    return json({ ok: true, jeko: on, methods: on ? METHODS : [] });
  }

  // a customer pays an order placed by the `orders` function, on Jèko's page
  if (action === 'checkout') {
    if (!CONFIGURED) return json({ ok: false, code: 'config', message: NOT_CONFIGURED }, 503);
    const orderId = str(b.orderId, 40);
    const method = str(b.method, 10);
    if (!UUID.test(orderId)) return json({ ok: false, code: 'order', message: 'Commande introuvable.' }, 400);
    if (!METHODS.includes(method)) return json({ ok: false, code: 'method', message: 'Ce moyen de paiement n’est pas proposé.' }, 400);
    const o = (await rows('orders?select=*&id=eq.' + orderId))[0];
    if (!o) return json({ ok: false, code: 'order', message: 'Commande introuvable.' }, 404);
    if (o.payment_status === 'payee') return json({ ok: false, code: 'paid', message: 'Cette commande est déjà payée.' }, 409);
    if (o.status === 'annulee') return json({ ok: false, code: 'cancelled', message: 'Cette commande a été annulée.' }, 409);
    // Jèko takes francs CFA only (XOF, no subunit: Jèko counts in hundredths, multiples of 100)
    if (String(o.currency ?? 'XOF').toUpperCase() !== 'XOF') return json({ ok: false, code: 'currency', message: 'Jèko se paie en francs CFA.' }, 409);
    const st = (await rows('stores?select=id,slug,custom_domain&id=eq.' + o.store_id))[0];
    const l = st ? await linkOf(String(st.id)) : null;
    if (!st || !l || stateOf(l) !== 'on') return json({ ok: false, code: 'not_connected', message: 'Cette boutique ne prend pas encore Jèko.' }, 409);
    // what she pays now: the deposit when the store asks one (as for mobile money), else the total
    const deposit = Math.round(Number(o.deposit) || 0), total = Math.round(Number(o.total) || 0);
    const amount = deposit > 0 && deposit < total ? deposit : total;
    if (!(amount >= 1)) return json({ ok: false, code: 'empty', message: 'Le panier est vide.' }, 400);
    // back to the store: its own page (or the seller's site, when the order came from it)
    const want = str(b.returnUrl, 300);
    const host = (/^https:\/\/([a-z0-9.-]+)(\/[^\s]*)?$/i.exec(want) || [])[1]?.toLowerCase() ?? '';
    const cd = String(st.custom_domain ?? '').toLowerCase();
    const okHost = host && (host === new URL(SITE).host || host === 'kreeative.xyz' || host === 'www.kreeative.xyz' || (cd && (host === cd || host === 'www.' + cd || 'www.' + host === cd)));
    const back = okHost ? want.replace(/#.*$/, '') : SITE + '/b/' + st.slug + '/';
    const sep = back.includes('?') ? '&' : '?';
    // a new reference each time (Jèko refuses one already used): the order's own, and a counter of tries
    const reference = refBase(o) + Date.now().toString(36);
    const r = await jeko('POST', '/partner_api/payment_requests', {
      storeId: l.jeko_store_id, amountCents: amount * 100, currency: 'XOF', reference,
      paymentDetails: { type: 'redirect', data: { paymentMethod: method, successUrl: back + sep + 'paiement=ok&via=jeko&commande=' + o.number, errorUrl: back + sep + 'paiement=annule&via=jeko&commande=' + o.number } }
    }, merchantKey(l));
    if (!r.ok || typeof r.data.redirectUrl !== 'string' || !UUID.test(String(r.data.id ?? ''))) return json({ ok: false, code: 'jeko', message: jekoError(r.data) }, 502);
    await admin('orders?id=eq.' + orderId, { method: 'PATCH', body: JSON.stringify({ payment_status: 'en_attente', payment_ref: String(r.data.id), payment: METHOD_NAMES[method] + ' (Jèko)', updated_at: new Date().toISOString() }) });
    return json({ ok: true, url: r.data.redirectUrl });
  }

  // back from Jèko's page (?paiement=ok&via=jeko&commande=N): read from Jèko, so an order never waits on the webhook
  if (action === 'confirm') {
    if (!CONFIGURED) return json({ ok: false, code: 'config' }, 503);
    const slug = str(b.slug, 40).toLowerCase();
    const number = Math.round(Number(b.number));
    if (!/^[a-z0-9-]{3,40}$/.test(slug) || !(number > 0)) return json({ ok: false, code: 'order' }, 400);
    const st = (await rows('stores?select=id&slug=eq.' + encodeURIComponent(slug)))[0];
    if (!st) return json({ ok: false, code: 'order' }, 404);
    const o = (await rows('orders?select=id,store_id,number,total,currency,payment,payment_ref,payment_status,status&store_id=eq.' + st.id + '&number=eq.' + number))[0];
    if (!o) return json({ ok: false, code: 'order' }, 404);
    if (o.payment_status === 'payee') return json({ ok: true, paid: true });
    const l = await linkOf(String(st.id));
    if (!l || stateOf(l) !== 'on') return json({ ok: true, paid: false });
    const s = await settle(o, l);
    return json({ ok: true, paid: s === 'paid', failed: s === 'failed' });
  }

  // everything else: the store's managers
  const user = await userOf(req);
  if (!user) return json({ ok: false, code: 'login', message: 'Connectez-vous à votre compte Jehre.' }, 401);
  const storeId = str(b.storeId, 40);
  if (!UUID.test(storeId)) return json({ ok: false, code: 'store', message: 'Boutique introuvable.' }, 400);
  const store = (await rows('stores?select=id,owner,slug,plan&id=eq.' + storeId))[0];
  if (!store || !(await canManage(store, user.id))) return json({ ok: false, code: 'forbidden', message: 'Cette boutique n’est pas la vôtre.' }, 403);
  const owner = store.owner === user.id;

  if (action === 'status') {
    let l = await linkOf(storeId);
    if (l && CONFIGURED && stateOf(l) !== 'on' && (l.status === 'lie' || l.merchant_business_id)) l = await refresh(l);
    return json({ ok: true, configured: CONFIGURED, state: CONFIGURED ? stateOf(l) : 'soon', phone: l ? String(l.owner_phone) : '', name: l ? String(l.merchant_name ?? '') : '' });
  }

  if (action === 'link') {
    if (!owner) return json({ ok: false, code: 'owner', message: 'Seule la propriétaire de la boutique relie son compte Jèko.' }, 403);
    if (!CONFIGURED) return json({ ok: false, code: 'config', message: NOT_CONFIGURED }, 503);
    const phone = phoneOf(b.phone);
    if (!phone) return json({ ok: false, code: 'phone', message: 'Écrivez le numéro de votre compte Jèko (Côte d’Ivoire, 10 chiffres).' }, 400);
    const cur = await linkOf(storeId);
    if (cur && stateOf(cur) === 'on') return json({ ok: true, state: 'on' });
    // one Jèko account for one store only: another store of Jehre already linked to it is refused
    const r = await jeko('POST', '/partner_api/service_providers/business_link_requests', { phone });
    const first = (r.data.list ?? []).filter(isObj)[0];
    if (!r.ok || !first) {
      if (String(r.data.id) === 'already_linked' && UUID.test(String(r.data.extras ?? ''))) {
        const other = (await rows('store_jeko?select=store_id&merchant_business_id=eq.' + r.data.extras))[0];
        if (other && String(other.store_id) !== storeId) return json({ ok: false, code: 'taken', message: 'Ce compte Jèko est déjà relié à une autre boutique Jehre.' }, 409);
        const row = { store_id: storeId, owner_phone: phone, status: 'lie', merchant_business_id: String(r.data.extras) };
        await admin('store_jeko?on_conflict=store_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }) });
        const l = await linkOf(storeId);
        if (l) await finish(l, String(r.data.extras));
        return json({ ok: true, state: stateOf(await linkOf(storeId)) });
      }
      return json({ ok: false, code: String(r.data.id ?? 'jeko'), message: jekoError(r.data) }, r.status === 404 ? 404 : 502);
    }
    const row = { store_id: storeId, owner_phone: phone, link_request_id: str(first.id, 40), status: 'demande', merchant_business_id: UUID.test(String(first.merchantBusinessId ?? '')) ? first.merchantBusinessId : null, merchant_name: str(first.merchantBusinessName, 255), api_key_id: '', api_key: '', jeko_store_id: null, webhook_id: null, webhook_secret: '' };
    await admin('store_jeko?on_conflict=store_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }) });
    return json({ ok: true, state: 'demande', redirectUrl: typeof first.redirectUrl === 'string' && /^https:\/\//.test(first.redirectUrl) ? first.redirectUrl : '' });
  }

  if (action === 'refresh') {
    const l = await linkOf(storeId);
    if (!l) return json({ ok: true, state: CONFIGURED ? 'off' : 'soon' });
    return json({ ok: true, state: stateOf(await refresh(l)) });
  }

  if (action === 'unlink') {
    if (!owner) return json({ ok: false, code: 'owner', message: 'Seule la propriétaire de la boutique retire son compte Jèko.' }, 403);
    await admin('store_jeko?store_id=eq.' + storeId, { method: 'DELETE' });
    return json({ ok: true });
  }

  return json({ ok: false, code: 'action' }, 400);
});
