// Jehre — Edge Function `billing` (Supabase project « Jehre », ref aezchxfvzfoqlvzchqyk): what sellers pay JEERE,
// by card through Stripe (Jehre's own Stripe account, not Connect): the Studio subscriptions, the boutique plans,
// and the domain names Jehre buys for them. Mobile money comes later (CinetPay).
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/billing
//   headers: apikey: <publishable key>, Authorization: Bearer <her Supabase session>
//   body: { action: 'prices' }                                   → the price lists (anyone)
//         { action: 'subscribe', kind: 'studio'|'boutique', plan, period, storeId (boutique: one subscription = one store), returnUrl }
//                                                               → { ok, url } Stripe Checkout (subscription)
//         { action: 'portal', returnUrl }                       → { ok, url } her Stripe billing portal (cards, invoices, cancel)
//         { action: 'domain', domain, storeId?, returnUrl }     → { ok, url, price } Stripe Checkout (one payment)
//         { action: 'sync' }                                    → her subscriptions read from Stripe and applied now
//   Stripe's webhook (events of Jehre's own account) POSTs here with Stripe-Signature:
//     customer.subscription.created / updated / deleted → profiles.plan (boutique) or profiles.studio (Studio)
//     invoice.paid                                        → the invoice in profiles.studio.invoices
//     checkout.session.completed (kind domain, paid)      → buys the domain at Vercel, adds it to the store
//
// Prices are decided HERE (never by the browser): the Studio plans of studio/plans.js, the boutique plans of
// creer/data.js, the domains at Vercel's price × 600 FCFA/USD + 40 % + 2 000 FCFA (creer/domains.js).
// Secrets: STRIPE_SECRET_KEY (shared with `payments`), STRIPE_BILLING_WEBHOOK_SECRET (the whsec_ of the webhook
// endpoint « Your account » → this URL), VERCEL_TOKEN (domains), RESEND_API_KEY (the team's e-mail), optional
// JEERE_TEAM_EMAIL (default annklyy@gmail.com).
// Deployed with verify_jwt = false (the publishable key is not a JWT; Stripe sends no JWT): checked here.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const STRIPE_KEY = (Deno.env.get('STRIPE_SECRET_KEY') ?? '').trim();
const WEBHOOK_SECRET = (Deno.env.get('STRIPE_BILLING_WEBHOOK_SECRET') ?? '').trim();
const VERCEL_TOKEN = (Deno.env.get('VERCEL_TOKEN') ?? '').trim();
const PROJECT_ID = Deno.env.get('VERCEL_PROJECT_ID') || 'prj_sm5rloic5l934qiErQnQ6YZqD0z7';
const TEAM_ID = Deno.env.get('VERCEL_TEAM_ID') || 'team_baaIo2HD3gXK1oOziipXPpAl';
const GIT_BRANCH = Deno.env.get('VERCEL_GIT_BRANCH') ?? '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const TEAM_EMAIL = Deno.env.get('JEERE_TEAM_EMAIL') ?? 'annklyy@gmail.com';
const SITE = (Deno.env.get('JEERE_SITE') ?? 'https://jehre.com').replace(/\/$/, '');

/* ------------------------------------------------------------------ prices (FCFA, XOF has no decimals) */
// Studio (studio/plans.js): month = billed monthly; year = the price per month billed yearly
const STUDIO: Record<string, { name: string; month: number; year: number }> = {
  solo: { name: 'Studio Solo', month: 7900, year: 5400 },
  pro: { name: 'Studio Pro', month: 24900, year: 16900 },
  agence: { name: 'Studio Agence', month: 79900, year: 54900 }
};
// Boutique plans (creer/data.js PLANS): per month, and per week where offered
// The grid of 24 Nov 2026: per month only (no more weekly), Essentiel for 20 orders (30 until 23 Dec 2026) up to Entreprise unlimited
const BOUTIQUE: Record<string, { name: string; month: number; week: number | null }> = {
  essentiel: { name: 'Jehre Essentiel', month: 3500, week: null },
  croissance: { name: 'Jehre Croissance', month: 7500, week: null },
  pro: { name: 'Jehre Pro', month: 15000, week: null },
  business: { name: 'Jehre Business', month: 30000, week: null },
  entreprise: { name: 'Jehre Entreprise', month: 60000, week: null }
};
const FX = 600, MARGIN = 0.40, FIXED = 2000;
const domainFcfa = (usd: number) => Math.ceil((usd * FX * (1 + MARGIN) + FIXED) / 500) * 500;
const DAY = 86400000;
// The designer models, paid once (FCFA). The same prices as on the cards of the home page and of the editor.
// The installation by the team (her texts, photos, products and settings put in place, 2 rounds of changes): an option, paid once
// 100 000 F for up to 10 products and 2 rounds of changes; 5 000 F per product beyond (decided 24 Nov 2026). Never
// sold without the form filled AND signed by her (public.install_requests): the price is computed here from it.
const INSTALL_BASE = 100000, INSTALL_PRODUCTS = 10, INSTALL_EXTRA = 5000;
const installFor = (n: number) => INSTALL_BASE + Math.max(0, Math.round(Number(n) || 0) - INSTALL_PRODUCTS) * INSTALL_EXTRA;
const MODELS: Record<string, { name: string; price: number; installIncluded?: boolean }> = {
  seve: { name: 'SÈVE', price: 90000 }, soyeuse: { name: 'SOYEUSE', price: 50000 }, michou: { name: 'MICHOU', price: 100000 },
  anse: { name: 'ANSE', price: 300000, installIncluded: true }, regard: { name: 'REGARD', price: 50000 }, vernie: { name: 'VERNIE', price: 50000 }, minuit: { name: 'MINUIT', price: 50000 },
  // a booking site (REGARD, VERNIE, MINUIT) sells products with this option, bought for ONE store
  'option-produits': { name: 'Option vente de produits', price: 25000 }
};
const RDV = ['regard', 'vernie', 'minuit'];
// the same option bought LATER, alone, from the Produits page (action shop_option): 35 000 F / 83,99 $ CA (decided 7 Dec
// 2026: taken with the model it stays 25 000 F / 59,99 $ CA, to make it worth deciding at the start)
const SHOP_OPTION_LATER = 35000, CAD_SHOP_OPTION_LATER = 8399;
// Outside the franc CFA zones, everything is charged in Canadian dollars (the currency of Jehre's Stripe account, so no
// conversion on her side), and only in them: Stripe's Adaptive Pricing is off since 24 Dec 2026 (it offered FCFA to a
// buyer in Morocco), and Stripe's page says what it makes in the money she saw.
// Cents. Decided 25 Nov 2026: plans 9 / 19 / 39 / 75 / 149 $ CA; one-time prices in ,99.
const CAD_PLAN: Record<string, number> = { essentiel: 900, croissance: 1900, pro: 3900, business: 7500, entreprise: 14900 };
const CAD_MODEL: Record<string, number> = { seve: 21999, soyeuse: 11999, michou: 23999, anse: 72999, regard: 11999, vernie: 11999, minuit: 11999, 'option-produits': 5999 };
const CAD_INSTALL = 24999, CAD_INSTALL_EXTRA = 1199, USD_CAD = 1.40;
const installCad = (n: number) => CAD_INSTALL + Math.max(0, Math.round(Number(n) || 0) - INSTALL_PRODUCTS) * CAD_INSTALL_EXTRA;
// a domain: the Vercel price in dollars, with the same margin, in Canadian dollars ending in ,99
const domainCad = (usd: number) => Math.ceil(usd * USD_CAD * (1 + MARGIN) + 5) * 100 - 1;
type Cur = 'xof' | 'cad';
const curOf = (v: unknown): Cur => (v === 'cad' ? 'cad' : 'xof');
const modelPrice = (slug: string, cur: Cur) => (cur === 'cad' ? CAD_MODEL[slug] : MODELS[slug].price);
const shopOptionLater = (cur: Cur) => (cur === 'cad' ? CAD_SHOP_OPTION_LATER : SHOP_OPTION_LATER);
// an amount for a person: « 25000 FCFA » or « 59.99 CAD »
const shown = (amount: number, cur: string) => (String(cur).toLowerCase() === 'xof' ? Math.round(amount) + ' FCFA' : (amount / 100).toFixed(2) + ' ' + String(cur).toUpperCase());
const SHOP_OPTION = 'option-produits';
// the option already paid for this store: written for it, or bought with her model before her store existed (her first
// purchase comes a few seconds before her store is made: the row has no store, it is hers). The same rule in `orders`.
const hasShopOption = async (storeId: string, owner: string) => UUID.test(storeId) && (await rows('model_purchases?select=id&model=eq.' + SHOP_OPTION + '&or=(store_id.eq.' + storeId + (UUID.test(owner) ? ',and(store_id.is.null,user_id.eq.' + owner + ')' : '') + ')&limit=1')).length > 0;
// Parrainage (decided 4 Dec 2026; « Ambassadrices », 13 Dec 2026): the friend 10 % off her model, the sponsor 10 % of
// its price in money, available 14 days later
// (the friend's 10 % off stays; the sponsor's share follows her tier: Étoile 10 %, Comète 15 %, Soleil 20 % —
// migration jeere_ambassadeur_paliers)
const REFERRAL_RATE = 0.10, REFERRAL_WAIT_DAYS = 14;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400'
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
type Obj = Record<string, unknown>;
// a secret compared in constant time (no early exit on the first different character): `want` is the real one
function sameSecret(got: string | null, want: string): boolean {
  if (!want) return false;
  const a = new TextEncoder().encode(got ?? ''), b = new TextEncoder().encode(want);
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a[i] ?? 0) ^ b[i];
  return d === 0;
}
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status: number, code: string, message: string, extra: Obj = {}) => json({ ok: false, code, message, ...extra }, status);
const NOT_CONFIGURED = 'Le paiement par carte n’est pas encore activé sur Jehre : réessayez bientôt.';

/* ------------------------------------------------------------------ data */
const admin = (path: string, init: RequestInit = {}) => fetch(SUPABASE_URL + '/rest/v1/' + path, {
  ...init, headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) }
});
async function rows(path: string) { const r = await admin(path); return r.ok ? await r.json() as Obj[] : []; }
/** The sponsor's share of a model sold now, by her tier (10 %, 15 % or 20 %). */
async function sponsorRate(uid: unknown): Promise<number> {
  const r = await admin('rpc/ambassador_rate', { method: 'POST', body: JSON.stringify({ uid: String(uid), kind: 'modele' }) });
  const n = r.ok ? Number(await r.json()) : NaN;
  return n > 0 && n < 1 ? n : REFERRAL_RATE;
}
async function userOf(req: Request): Promise<{ id: string; email: string } | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth) || auth.includes(PUBLISHABLE)) return null;
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && typeof u.id === 'string' ? { id: u.id, email: String(u.email ?? '') } : null;
}
async function profile(id: string) { return (await rows('profiles?select=id,first_name,phone,plan,studio&id=eq.' + id))[0] ?? null; }
async function saveProfile(id: string, patch: Obj) { await admin('profiles?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) }); }

/* ------------------------------------------------------------------ Stripe (v1, form-encoded) */
function form(o: Obj, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? prefix + '[' + k + ']' : k;
    if (Array.isArray(v)) v.forEach((x, i) => { if (isObj(x)) out.push(...form(x, key + '[' + i + ']')); else out.push(encodeURIComponent(key + '[' + i + ']') + '=' + encodeURIComponent(String(x))); });
    else if (isObj(v)) out.push(...form(v, key));
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out;
}
async function stripe(method: string, path: string, body?: Obj): Promise<{ ok: boolean; status: number; data: Obj }> {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + STRIPE_KEY, 'Stripe-Version': '2024-06-20' };
  let url = 'https://api.stripe.com/v1/' + path;
  let payload: string | undefined;
  if (body && method === 'GET') url += '?' + form(body).join('&');
  else if (body) { payload = form(body).join('&'); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  const r = await fetch(url, { method, headers, body: payload });
  let data: Obj = {};
  try { data = await r.json(); } catch { /* empty */ }
  return { ok: r.ok, status: r.status, data };
}
// Stripe's page in the one money she is charged in. In $ CA outside Canada, a line by the button says what it makes in the
// money she saw on Jehre (`seen`, from her page: only for this text) and that her bank may add its fees.
const SEEN: Record<string, [string, number, number]> = { MAD: ['dirhams', 3, 15], EUR: ['euros', 0.3, 2], USD: ['dollars américains', 0.3, 2] };
function conversionNote(cur: Cur, amount: number, seen: unknown, monthly = false): string {
  if (cur !== 'cad' || !isObj(seen)) return '';
  const u = SEEN[str(seen.show, 3)], rate = Number(seen.rate), country = str(seen.country, 2);
  const known = u && rate >= u[1] && rate <= u[2];
  if (!known && (!country || country === 'CA')) return '';
  const cad = (amount / 100).toFixed(2).replace('.', ',').replace(',00', '') + ' $ CA' + (monthly ? ' par mois' : '');
  return (known ? 'Environ ' + Math.round((amount / 100) * rate) + ' ' + u[0] + ' = ' + cad + '. ' : '') + 'Vous payez en dollars canadiens. Votre banque peut ajouter des frais de conversion : le montant prélevé peut être un peu plus élevé.';
}
async function checkout(body: Obj, cur: Cur, note = '') {
  const one = { ...body, adaptive_pricing: { enabled: false } };
  const r = await stripe('POST', 'checkout/sessions', note ? { ...one, custom_text: { submit: { message: note } } } : one);
  // the line must never stop a payment
  if (r.ok || !note || !/custom_text/i.test(JSON.stringify(r.data))) return r;
  return stripe('POST', 'checkout/sessions', one);
}
const stripeError = (d: Obj) => (isObj(d.error) ? str(d.error.message, 300) : '') || 'Stripe a refusé la demande.';

// Her Stripe customer: found by metadata.user_id, else created (one per Jehre account)
async function customerFor(user: { id: string; email: string }, name: string): Promise<string | null> {
  const found = await stripe('GET', 'customers/search', { query: "metadata['user_id']:'" + user.id + "'", limit: 1 });
  const list = found.ok && Array.isArray(found.data.data) ? found.data.data as Obj[] : [];
  if (list[0] && typeof list[0].id === 'string') return list[0].id;
  if (user.email) {
    const byMail = await stripe('GET', 'customers', { email: user.email, limit: 10 });
    const l2 = byMail.ok && Array.isArray(byMail.data.data) ? (byMail.data.data as Obj[]).filter((c) => isObj(c.metadata) && (c.metadata as Obj).user_id === user.id) : [];
    if (l2[0]) return String(l2[0].id);
  }
  const made = await stripe('POST', 'customers', { email: user.email || undefined, name: name || undefined, metadata: { user_id: user.id } });
  return made.ok ? String(made.data.id) : null;
}
// Back to the page she came from, on Jehre only
function backUrl(v: unknown, fallback: string) {
  const u = str(v, 300);
  return /^https:\/\/(jehre\.com|jeere\.kreeative\.xyz|kreeative\.xyz|localhost)(:\d+)?\//.test(u) ? u.replace(/#.*$/, '') : fallback;
}
const withParam = (u: string, p: string) => u + (u.includes('?') ? '&' : '?') + p;

/* ------------------------------------------------------------------ Vercel (domains) */
async function vercel(path: string, init: RequestInit = {}) {
  const sep = path.includes('?') ? '&' : '?';
  const r = await fetch('https://api.vercel.com' + path + sep + 'teamId=' + TEAM_ID, { ...init, headers: { Authorization: 'Bearer ' + VERCEL_TOKEN, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  let body: any = null;
  try { body = await r.json(); } catch { /* empty */ }
  return { ok: r.ok, status: r.status, body };
}
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const PROTECTED = /(^|\.)(jehre\.com|kreeative\.xyz|vercel\.app|vercel\.com|jeere\.shop|supabase\.co)$/;
async function domainQuote(domain: string) {
  const [av, pr] = await Promise.all([
    vercel('/v1/registrar/domains/availability', { method: 'POST', body: JSON.stringify({ domains: [domain] }) }),
    vercel('/v1/registrar/domains/' + encodeURIComponent(domain) + '/price?years=1')
  ]);
  const a = (av.body?.results ?? []).find((x: any) => x.domain === domain);
  const usd = Number(pr.body?.purchasePrice);
  return { available: !!a && a.available === true, usd: isFinite(usd) ? usd : NaN };
}
async function addToProject(name: string, redirect?: string) {
  return vercel('/v10/projects/' + PROJECT_ID + '/domains', { method: 'POST', body: JSON.stringify({ name, ...(redirect ? { redirect, redirectStatusCode: 308 } : {}), ...(GIT_BRANCH ? { gitBranch: GIT_BRANCH } : {}) }) });
}

async function teamMail(subject: string, text: string) {
  if (!RESEND_KEY) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Jehre <commandes@jehre.com>', to: [TEAM_EMAIL], subject, text })
  }).catch(() => null);
}

/* ------------------------------------------------------------------ the webhook */
async function verify(payload: string, header: string): Promise<boolean> {
  if (!WEBHOOK_SECRET || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]).filter((p) => p.length === 2));
  const t = Number(parts.t);
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + payload)));
  const hex = Array.from(mac).map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && s.split('').reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}
const iso = (sec: unknown) => (Number(sec) > 0 ? new Date(Number(sec) * 1000).toISOString() : '');

// The period's end: on the subscription (API ≤ 2025-02), or on its first item (2025-03-31 « basil » and later)
function periodEndOf(sub: Obj): unknown {
  if (sub.current_period_end) return sub.current_period_end;
  const items = isObj(sub.items) && Array.isArray((sub.items as Obj).data) ? (sub.items as Obj).data as Obj[] : [];
  return items[0] && items[0].current_period_end ? items[0].current_period_end : null;
}
// A subscription's state → her entitlements
async function applySubscription(sub: Obj) {
  const md = isObj(sub.metadata) ? sub.metadata : {};
  const userId = str(md.user_id, 40), kind = str(md.kind, 20), plan = str(md.plan, 20), period = str(md.period, 10);
  if (!UUID.test(userId)) return;
  const pr = await profile(userId);
  if (!pr) return;
  const status = String(sub.status ?? '');
  const live = status === 'active' || status === 'trialing' || status === 'past_due';
  if (kind === 'boutique') {
    if (!(plan in BOUTIQUE)) return;
    // one subscription = one store (metadata.store_id); her own store only
    const storeId = str(md.store_id, 40);
    if (!UUID.test(storeId)) return;
    const st = (await rows('stores?select=id,owner,plan,plan_promo&id=eq.' + storeId))[0];
    if (!st || st.owner !== userId) return;
    const patch = (p: Obj) => admin('stores?id=eq.' + storeId, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(p) });
    // paid: the launch offer's end date no longer applies
    // a store taken offline at the end of its free month (« …-coupe ») comes back online with the card
    if (live) await patch({ plan, plan_until: null, plan_promo: st.plan_promo ? String(st.plan_promo).replace(/-(fini|coupe)$/, '') + '-fini' : null, ...(/-coupe$/.test(String(st.plan_promo ?? '')) ? { published: true } : {}) });
    else if (st.plan === plan && !st.plan_promo?.toString().match(/^(lancement|essai)$/)) await patch({ plan: 'gratuit' });
    return;
  }
  if (kind !== 'studio' || !(plan in STUDIO)) return;
  const prev = isObj(pr.studio) ? pr.studio as Obj : {};
  if (prev.lifetime === true) return;
  const studio: Obj = {
    ...prev, version: 1, plan: live ? plan : 'decouverte', period: period === 'an' ? 'an' : 'mois',
    status: live ? 'active' : 'free', startedAt: iso(sub.start_date) || prev.startedAt || '',
    periodEnd: iso(periodEndOf(sub)), cancelAtPeriodEnd: sub.cancel_at_period_end === true, pending: null,
    trialUsed: true, hideBadge: prev.hideBadge !== false, source: 'stripe',
    stripe: { customer: str(sub.customer, 60), subscription: str(sub.id, 60) }, syncedAt: new Date().toISOString()
  };
  await saveProfile(userId, { studio });
}
async function addInvoice(inv: Obj) {
  const lines = isObj(inv.lines) && Array.isArray((inv.lines as Obj).data) ? (inv.lines as Obj).data as Obj[] : [];
  // the subscription's metadata, wherever the webhook's API version puts it (line, subscription_details, parent)
  const parent = isObj(inv.parent) && isObj((inv.parent as Obj).subscription_details) ? (inv.parent as Obj).subscription_details as Obj : null;
  const subDet = isObj(inv.subscription_details) ? inv.subscription_details as Obj : parent;
  const md = lines[0] && isObj(lines[0].metadata) && (lines[0].metadata as Obj).user_id ? lines[0].metadata as Obj : (subDet && isObj(subDet.metadata) ? subDet.metadata as Obj : {});
  const userId = str(md.user_id, 40);
  if (!UUID.test(userId) || md.kind !== 'studio') return;
  const pr = await profile(userId);
  if (!pr) return;
  const prev = isObj(pr.studio) ? pr.studio as Obj : {};
  const list = Array.isArray(prev.invoices) ? (prev.invoices as Obj[]).filter(isObj) : [];
  if (list.some((v) => v.ref === inv.id)) return;
  const plan = str(md.plan, 20);
  const entry = {
    id: str(inv.number, 24) || str(inv.id, 24), date: iso(inv.created) || new Date().toISOString(),
    label: (STUDIO[plan]?.name ?? 'Studio') + (md.period === 'an' ? ' · annuel' : ' · mensuel'), plan, period: md.period === 'an' ? 'an' : 'mois',
    amount: Math.round(Number(inv.amount_paid) || 0), credit: 0, method: 'card', status: 'payée', provider: 'stripe', ref: str(inv.id, 60),
    url: str(inv.hosted_invoice_url, 300)
  };
  await saveProfile(userId, { studio: { ...prev, invoices: [entry, ...list].slice(0, 60) } });
}
// A domain paid by card: bought at Vercel, then added to her store
async function buyDomain(session: Obj) {
  const md = isObj(session.metadata) ? session.metadata : {};
  const domain = str(md.domain, 253);
  const expected = Number(md.usd);
  const cd = isObj(session.customer_details) ? session.customer_details as Obj : {};
  const ad = isObj(cd.address) ? cd.address as Obj : {};
  const full = str(cd.name, 80) || 'Client Jehre';
  const parts = full.split(' ');
  const contact = {
    firstName: parts[0], lastName: parts.slice(1).join(' ') || parts[0], email: str(cd.email, 120) || TEAM_EMAIL,
    phone: (str(cd.phone, 30) || '+10000000000').replace(/[^\d+]/g, '').replace(/^(\+\d{1,3})(\d+)$/, '$1.$2'),
    address1: str(ad.line1, 100) || 'N/A', city: str(ad.city, 60) || 'Abidjan', state: str(ad.state, 60) || str(ad.city, 60) || 'Abidjan',
    zip: str(ad.postal_code, 20) || '00000', country: (str(ad.country, 2) || 'CI').toUpperCase()
  };
  const paidFcfa = Math.round(Number(session.amount_total) || 0), paidCur = str(session.currency, 3) || 'xof';
  const report = (ok: boolean, why: string) => teamMail((ok ? 'Domaine acheté : ' : 'À FAIRE — domaine payé mais pas acheté : ') + domain,
    'Domaine : ' + domain + '\nPayé : ' + shown(paidFcfa, paidCur) + ' (Stripe ' + str(session.id, 80) + ')\nPrix Vercel attendu : ' + expected + ' USD\nTitulaire : ' + full + ' · ' + contact.email + ' · ' + contact.phone + '\n' + why);
  if (!VERCEL_TOKEN || !DOMAIN_RE.test(domain) || PROTECTED.test(domain)) { await report(false, 'Vercel pas configuré ou domaine refusé : achetez-le à la main, puis reliez-le dans Gérer › Domaine.'); return; }
  const quote = await vercel('/v1/registrar/domains/' + encodeURIComponent(domain) + '/price?years=1');
  const price = Number(quote.body?.purchasePrice);
  if (!quote.ok || !isFinite(price) || (isFinite(expected) && price > expected + 0.5)) { await report(false, 'Le prix Vercel a changé (' + price + ' USD) : vérifiez, achetez à la main ou remboursez.'); return; }
  const r = await vercel('/v1/registrar/domains/' + encodeURIComponent(domain) + '/buy', { method: 'POST', body: JSON.stringify({ autoRenew: false, years: 1, expectedPrice: price, contactInformation: contact }) });
  if (!r.ok) { await report(false, 'Vercel a refusé l’achat : ' + String(r.body?.error?.message ?? r.body?.message ?? r.status) + '. Achetez-le à la main ou remboursez.'); return; }
  const storeId = str(md.store_id, 40);
  let attached = '';
  if (UUID.test(storeId)) {
    const a = await addToProject(domain);
    if (a.ok) await addToProject('www.' + domain, domain);
    await admin('stores?id=eq.' + storeId, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ custom_domain: domain, domain_status: a.ok ? 'attached' : 'error' }) });
    attached = a.ok ? 'Relié à la boutique.' : 'Pas encore relié à la boutique : Gérer › Domaine › Vérifier.';
  }
  await report(true, 'Acheté chez Vercel pour ' + price + ' USD. ' + attached);
}

// A model paid by card: written down, and the team is told what to do (the model put on her store, by hand for now;
// with the installation, everything else too)
async function recordModel(session: Obj) {
  const md = isObj(session.metadata) ? session.metadata : {};
  const slug = str(md.model, 20), m = MODELS[slug];
  const cd = isObj(session.customer_details) ? session.customer_details as Obj : {};
  const paid = Math.round(Number(session.amount_total) || 0), cur = curOf(str(session.currency, 3).toLowerCase());
  const userId = str(md.user_id, 40), storeId = str(md.store_id, 40);
  await admin('model_purchases', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({
    session_id: str(session.id, 120), user_id: UUID.test(userId) ? userId : null, store_id: UUID.test(storeId) ? storeId : null, model: slug,
    amount: paid, currency: cur, email: str(cd.email, 120), phone: str(cd.phone, 30), shop_name: str(md.shop_name, 60), sells: str(md.sells, 120), install: md.install === '1'
  }) });
  // parrainage (« Ambassadrices »): her sponsor earns 10 to 20 % (her tier) of the model's listed price, available 14 days later (the
  // time for a refund), then withdrawn in money (public.referral_earnings, migration jeere_ambassadrices)
  const rid0 = str(md.referral, 40);
  if (UUID.test(rid0) && m && slug !== SHOP_OPTION) {
    const due = new Date(Date.now() + REFERRAL_WAIT_DAYS * DAY).toISOString();
    const up = await admin('referrals?id=eq.' + rid0 + '&status=eq.inscrite', { method: 'PATCH', body: JSON.stringify({
      status: 'achete', model: slug, currency: cur, model_price: modelPrice(slug, cur), paid: Math.round(modelPrice(slug, cur) * (1 - REFERRAL_RATE)), session_id: str(session.id, 120),
      bought_at: new Date().toISOString(), credit_due_at: due
    }) });
    const ref = up.ok ? ((await up.json()) as Obj[])[0] : null;
    const rate = ref ? await sponsorRate(ref.referrer) : REFERRAL_RATE;
    const base = modelPrice(slug, cur), gain = Math.round(base * rate);
    if (ref && gain > 0) {
      const fp = await profile(String(ref.friend));
      await admin('referral_earnings', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({
        referrer: ref.referrer, referral_id: ref.id, kind: 'modele', client: str(fp?.first_name, 40) || 'Votre amie', label: m.name,
        base_amount: base, rate, amount: gain, currency: cur, source_ref: str(session.id, 120), available_at: due
      }) });
    }
  }
  // the option alone: recorded above; a short word to the team, nothing else to do (the products open by themselves)
  if (slug === SHOP_OPTION) { await teamMail('Option vente de produits payée', 'Boutique : ' + (str(md.shop_name, 60) || '?') + ' (' + storeId + ')\nPayé : ' + shown(paid, cur) + ' (Stripe ' + str(session.id, 80) + ')'); return; }
  if (md.shop === '1' && RDV.includes(slug)) await admin('model_purchases', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({
    session_id: str(session.id, 110) + ':produits', user_id: UUID.test(userId) ? userId : null, store_id: UUID.test(storeId) ? storeId : null, model: SHOP_OPTION,
    amount: Math.round(Number(md.shop_amount)) > 0 ? Math.round(Number(md.shop_amount)) : modelPrice(SHOP_OPTION, cur), currency: cur, email: str(cd.email, 120), phone: str(cd.phone, 30), shop_name: str(md.shop_name, 60), sells: str(md.sells, 120), install: false
  }) });
  const install = md.install === '1';
  // the signed form: marked paid, and its content goes to the team and back to her
  const rid = str(md.install_request, 40);
  let form: Obj | null = null;
  if (UUID.test(rid)) {
    await admin('install_requests?id=eq.' + rid + '&paid_at=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ paid_at: new Date().toISOString(), session_id: str(session.id, 120) }) });
    form = (await rows('install_requests?select=*&id=eq.' + rid))[0] ?? null;
  }
  const formText = form ? '\n\nFORMULAIRE SIGNÉ (' + str(form.id, 40) + ')\nBoutique : ' + str(form.shop_name, 80) + '\nElle vend : ' + str(form.sells, 300) + '\nProduits : ' + Number(form.products_count) +
    '\nPhotos prêtes : ' + (form.photos_ready ? 'oui' : 'pas encore') + '\nLogo : ' + (form.has_logo ? 'oui' : 'non') + '\nLiens : ' + (str(form.links, 500) || '-') + '\nWhatsApp : ' + str(form.whatsapp, 30) + '\nE-mail : ' + str(form.email, 160) +
    '\nSouhaits : ' + (str(form.wishes, 1500) || '-') + '\nPrix installation : ' + shown(Number(form.install_price) || 0, str(form.currency, 3) || 'xof') + '\nSigné par : ' + str(form.legal_name, 120) + ' le ' + str(form.signed_at, 40) + '\n\nCE QU’ELLE A SIGNÉ :\n' + String(form.terms_text ?? '') : '';
  const sigAttach = form && typeof form.signature_png === 'string' && form.signature_png.startsWith('data:image/png;base64,') ? [{ filename: 'signature.png', content: form.signature_png.slice('data:image/png;base64,'.length) }] : [];
  await teamMail('À FAIRE — modèle acheté' + (install ? ' AVEC INSTALLATION : ' : ' (sans installation) : ') + (m ? m.name : slug),
    'Modèle : ' + (m ? m.name : slug) + '\nPayé : ' + shown(paid, cur) + ' (Stripe ' + str(session.id, 80) + ')\nCliente : ' + (str(cd.name, 80) || '?') + ' · ' + str(cd.email, 120) + ' · ' + str(cd.phone, 30) +
    '\nBoutique : ' + (str(md.shop_name, 60) || '?') + (storeId ? ' (' + storeId + ')' : ' (pas encore créée)') + '\nElle vend : ' + (str(md.sells, 120) || '?') +
    '\n\nÀ faire : ' + (install
      ? 'INSTALLATION COMPLÈTE. Lui demander son logo, ses photos, ses textes et ses prix, tout mettre en place, puis lui écrire. 2 séries de corrections incluses.'
      : 'mettre sa boutique sur ce modèle avec son nom et son logo, puis lui écrire. Elle ajoute elle-même ses produits, ses prix et ses photos.') + formText);
  const to = str(cd.email, 120);
  if (RESEND_KEY && to) await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Jehre <bonjour@jehre.com>', to: [to], reply_to: 'contact@jehre.com', subject: 'Votre modèle ' + (m ? m.name : '') + ' est payé',
      text: 'Bonjour,\n\nMerci ! Votre paiement de ' + shown(paid, cur) + ' pour le modèle ' + (m ? m.name : slug) + ' est bien reçu.\n\n' + (install
        ? 'Vous avez choisi l’installation par notre équipe : répondez à cet e-mail avec votre logo, vos photos, vos textes et vos prix. Nous mettons tout en place et nous vous écrivons dès que votre boutique est prête. 2 séries de corrections sont incluses.' + (form ? '\n\nVoici une copie du formulaire que vous avez signé (votre signature est jointe) :' + formText.replace(/^\n\nFORMULAIRE SIGNÉ \([^)]*\)/, '') : '')
        : 'Notre équipe met votre boutique sur ce modèle, avec votre nom et votre logo (envoyez-le en réponse à cet e-mail), et vous écrit dès que c’est fait. Vous ajoutez ensuite vos produits, vos prix et vos photos dans votre tableau de bord : ' + SITE + '/admin/') +
        '\n\nUne question ? Répondez à cet e-mail.\n\nL’équipe Jehre', ...(sigAttach.length ? { attachments: sigAttach } : {}) })
  }).catch(() => null);
}

/* ------------------------------------------------------------------ parrainage (« Ambassadrices »): her gains, 14 days later
 * Every hour (cron « jehre-parrainages »): each friend's purchase older than 14 days makes her sponsor's gain (10 % of
 * the model's price) « disponible », to withdraw in money from /admin/parrainage/. Not when the payment was refunded,
 * nor when the sponsor's own card paid it. A custom site's gain (15 %, written by the team in Atlas) becomes available
 * the same way. The team is told of every new withdrawal request (it pays by hand, then marks it paid in Atlas). */
const REFERRAL_MAIL = false;   // the e-mail to the sponsor: switched on once Kelly has seen its preview
async function authUser(id: string): Promise<{ id: string; email: string } | null> {
  const r = await fetch(SUPABASE_URL + '/auth/v1/admin/users/' + id, { headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && typeof u.id === 'string' ? { id: u.id, email: String(u.email ?? '') } : null;
}
function referralMailHtml(name: string, friend: string, amount: string): string {
  const e = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@import url(\'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap\');body,td,p,a,b,span{font-family:Poppins,Arial,Helvetica,sans-serif!important}</style></head>' +
    '<body style="margin:0;padding:0;background:#FFFFFF;color:#141414;font-family:Poppins,Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0 0 24px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr><td style="line-height:0;font-size:0"><img src="https://jehre.com/img/brand/email-header.png" width="560" height="150" alt="Jehre" style="display:block;width:100%;height:auto;border:0"></td></tr>' +
    '<tr><td style="padding:12px 20px 0;font-size:15px;line-height:1.6;color:#333333">' +
    '<p style="margin:0 0 14px">Bonjour ' + e(name || '') + ',</p>' +
    '<p style="margin:0 0 14px"><b style="font-weight:600;color:#141414">' + e(friend) + '</b> a acheté son site avec votre lien. Merci !</p>' +
    '<p style="margin:0 0 14px">Vos <b style="font-weight:600;color:#141414">' + e(amount) + '</b> sont disponibles : retirez-les par PayPal.</p>' +
    '<p style="margin:0 0 18px"><a href="https://jehre.com/admin/parrainage/" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#141414;color:#FFFFFF;text-decoration:none;font-weight:600">Voir mes gains</a></p>' +
    '<p style="margin:18px 0 0">Kelly<br><span style="font-size:13px;color:#8A8A8A">Fondatrice de Jehre · jehre.com</span></p>' +
    '</td></tr></table></td></tr></table></body></html>';
}
// her Stripe customer, only when she already has one (never made here)
async function existingCustomer(userId: string): Promise<string | null> {
  const found = await stripe('GET', 'customers/search', { query: "metadata['user_id']:'" + userId + "'", limit: 1 });
  const list = found.ok && Array.isArray(found.data.data) ? found.data.data as Obj[] : [];
  return list[0] && typeof list[0].id === 'string' ? list[0].id : null;
}
const METHOD_NAME: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money', paypal: 'PayPal', interac: 'Interac' };
async function creditReferrals(): Promise<{ credited: number; cancelled: number; sites: number; payouts: number }> {
  const out = { credited: 0, cancelled: 0, sites: 0, payouts: 0 };
  const now = new Date().toISOString();
  const due = await rows('referrals?select=*&status=eq.achete&credit_due_at=lte.' + encodeURIComponent(now) + '&order=credit_due_at.asc&limit=40');
  for (const r of due) {
    const id = String(r.id), model = str(r.model, 20);
    const sponsor = await authUser(String(r.referrer));
    if (!sponsor || !MODELS[model]) continue;
    // a refund, or the sponsor's own card: no gain
    let cancel = '';
    const sid = str(r.session_id, 120);
    if (sid.startsWith('cs_')) {
      const ses = await stripe('GET', 'checkout/sessions/' + sid, { expand: ['payment_intent.latest_charge'] });
      if (!ses.ok) continue;      // Stripe unreachable: the next run tries again
      const pi = isObj(ses.data.payment_intent) ? ses.data.payment_intent as Obj : null;
      const ch = pi && isObj(pi.latest_charge) ? pi.latest_charge as Obj : null;
      if (ch && (ch.refunded === true || Number(ch.amount_refunded) > 0)) cancel = 'Paiement remboursé';
      const pmd = ch && isObj(ch.payment_method_details) ? ch.payment_method_details as Obj : null;
      const fp = pmd && isObj(pmd.card) ? str((pmd.card as Obj).fingerprint, 60) : '';
      const customer = !cancel && fp ? await existingCustomer(sponsor.id) : null;
      if (customer) {
        const pms = await stripe('GET', 'customers/' + customer + '/payment_methods', { type: 'card', limit: 30 });
        const cards = pms.ok && Array.isArray(pms.data.data) ? pms.data.data as Obj[] : [];
        if (cards.some((c) => isObj(c.card) && (c.card as Obj).fingerprint === fp)) cancel = 'Même carte que la marraine';
      }
    }
    const earn = (await rows('referral_earnings?select=*&kind=eq.modele&referral_id=eq.' + id + '&limit=1'))[0];
    if (cancel) {
      await admin('referrals?id=eq.' + id + '&status=eq.achete', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'annulee', cancel_reason: cancel }) });
      if (earn) await admin('referral_earnings?id=eq.' + earn.id + '&status=eq.en_attente', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'annule', cancel_reason: cancel }) });
      out.cancelled++;
      continue;
    }
    // her gain, in the currency the friend paid in: 10 to 20 % (her tier) of the model's listed price
    const cur: Cur = curOf(str(r.currency, 3).toLowerCase());
    const rate = earn ? Number(earn.rate) : await sponsorRate(r.referrer);
    const amount = earn ? Number(earn.amount) : Math.round((modelPrice(model, cur) || 0) * rate);
    if (!(amount > 0)) continue;
    // taken first (one hourly run cannot count it twice)
    const take = await admin('referrals?id=eq.' + id + '&status=eq.achete', { method: 'PATCH', body: JSON.stringify({ status: 'credite', credited_at: now, credit_amount: amount, credit_currency: cur, credit_note: 'gain en argent' }) });
    const taken = take.ok ? await take.json() as Obj[] : [];
    if (!taken.length) continue;
    const friendProfile = await profile(String(r.friend));
    const friend = str(friendProfile?.first_name, 40) || 'Votre amie';
    if (earn) await admin('referral_earnings?id=eq.' + earn.id + '&status=eq.en_attente', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'disponible' }) });
    else await admin('referral_earnings', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({
      referrer: r.referrer, referral_id: id, kind: 'modele', client: friend, label: MODELS[model].name, base_amount: modelPrice(model, cur), rate,
      amount, currency: cur, source_ref: sid || ('referral:' + id), status: 'disponible', available_at: now }) });
    out.credited++;
    await teamMail('Parrainage : gain disponible', 'Marraine : ' + sponsor.email + '\nAmie : ' + friend + ' (' + MODELS[model].name + ')\nGain : ' + shown(amount, cur));
    if (REFERRAL_MAIL && RESEND_KEY && sponsor.email) {
      const sp = await profile(sponsor.id);
      await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'Kelly de Jehre <bonjour@jehre.com>', to: [sponsor.email], reply_to: 'contact@jehre.com', subject: 'Ton amie a acheté son site : tes gains sont disponibles 🎁',
          html: referralMailHtml(str(sp?.first_name, 40), friend, shown(amount, cur).replace(' FCFA', ' F')) })
      }).catch(() => null);
    }
  }
  // a custom site's gain (written in Atlas): available on its date
  const sites = await admin('referral_earnings?kind=eq.site&status=eq.en_attente&available_at=lte.' + encodeURIComponent(now), { method: 'PATCH', body: JSON.stringify({ status: 'disponible' }) });
  out.sites = sites.ok ? ((await sites.json()) as Obj[]).length : 0;
  // the new withdrawal requests: the team is told (once)
  const asked = await rows('referral_payouts?select=*&status=eq.demande&notified_at=is.null&order=requested_at.asc&limit=40');
  for (const p of asked) {
    const who = await authUser(String(p.referrer));
    const mark = await admin('referral_payouts?id=eq.' + p.id + '&notified_at=is.null', { method: 'PATCH', body: JSON.stringify({ notified_at: now }) });
    if (!(mark.ok && ((await mark.json()) as Obj[]).length)) continue;
    await teamMail('À PAYER — retrait d’une ambassadrice : ' + shown(Number(p.amount), curOf(str(p.currency, 3))),
      'Ambassadrice : ' + (who?.email ?? String(p.referrer)) + '\nMontant : ' + shown(Number(p.amount), curOf(str(p.currency, 3))) + '\nPar : ' + (METHOD_NAME[str(p.method, 10)] ?? str(p.method, 10)) + ' · ' + str(p.account, 120) +
      '\n\nFaites le virement, puis marquez-le « Payé » dans Atlas › Parrainage.');
    out.payouts++;
  }
  return out;
}

/* a model (or the products option) refunded in full or disputed: no longer served (public.store_model reads
   revoked_at), and the ambassador's gain on it is cancelled while it is not paid out. The Stripe webhook must send
   charge.refunded and charge.dispute.created (Stripe › Developers › Webhooks › the billing endpoint). */
async function revokeBy(paymentIntent: string, reason: 'rembourse' | 'litige') {
  const ss = await stripe('GET', 'checkout/sessions?limit=5&payment_intent=' + encodeURIComponent(paymentIntent));
  if (!ss.ok) return false;
  const list = Array.isArray(ss.data.data) ? ss.data.data as Obj[] : [];
  const at = new Date().toISOString();
  for (const cs of list) {
    const sid = str(cs.id, 120);
    if (!sid) continue;
    await admin('model_purchases?session_id=eq.' + encodeURIComponent(sid) + '&revoked_at=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ revoked_at: at, revoked_reason: reason }) });
    await admin('referral_earnings?source_ref=eq.' + encodeURIComponent(sid) + '&status=in.(en_attente,disponible)', { method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'annule', cancel_reason: reason === 'litige' ? 'Paiement contesté auprès de la banque' : 'Achat remboursé' }) });
  }
  return true;
}

async function webhook(req: Request) {
  const payload = await req.text();
  if (!(await verify(payload, req.headers.get('Stripe-Signature') ?? ''))) return json({ ok: false, code: 'signature' }, 400);
  let ev: Obj = {};
  try { ev = JSON.parse(payload); } catch { return json({ ok: false }, 400); }
  if (ev.account) return json({ ok: true }); // a connected store's event: the `payments` function's
  const type = String(ev.type ?? '');
  const obj = isObj(ev.data) && isObj((ev.data as Obj).object) ? (ev.data as Obj).object as Obj : {};
  if (type.startsWith('customer.subscription.')) {
    // Stripe may deliver events late or out of order (an old « updated, active » after « deleted »): the
    // subscription is read again from Stripe and its state of NOW is applied, never the event's old copy.
    // Stripe unreachable: 503, Stripe sends the event again later.
    const id = str(obj.id, 60);
    if (!/^sub_[A-Za-z0-9]+$/.test(id)) return json({ ok: true });
    const now = await stripe('GET', 'subscriptions/' + id);
    if (!now.ok) return now.status === 404 ? json({ ok: true, ignored: 'subscription' }) : json({ ok: false, code: 'stripe' }, 503);
    await applySubscription(now.data);
    return json({ ok: true });
  }
  if (type === 'invoice.paid') { await addInvoice(obj); return json({ ok: true }); }
  // a refund (in full) or a dispute takes back what the payment gave; Stripe unreachable: 503, the event comes again
  if ((type === 'charge.refunded' && obj.refunded === true) || type === 'charge.dispute.created') {
    const pi = str(obj.payment_intent, 80);
    if (/^pi_[A-Za-z0-9]+$/.test(pi) && !(await revokeBy(pi, type === 'charge.refunded' ? 'rembourse' : 'litige'))) return json({ ok: false, code: 'stripe' }, 503);
    return json({ ok: true });
  }
  if (type === 'checkout.session.completed' && isObj(obj.metadata) && (obj.metadata as Obj).kind === 'domain' && obj.payment_status === 'paid') {
    await buyDomain(obj);
    return json({ ok: true });
  }
  if (type === 'checkout.session.completed' && isObj(obj.metadata) && (obj.metadata as Obj).kind === 'model' && (obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required')) {
    await recordModel(obj);
    return json({ ok: true });
  }
  return json({ ok: true });
}

/* ------------------------------------------------------------------ the handler */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);
  if (!SECRET) return json({ ok: false, code: 'config', message: 'Clé serveur absente.' }, 500);
  if (req.headers.get('Stripe-Signature')) return webhook(req);
  let b: Obj = {};
  try { const x = await req.json(); if (isObj(x)) b = x; } catch { /* empty */ }
  const action = String(b.action ?? '');

  // the public pages of jehre.com read their prices here (zone.js): a price changed above shows there by itself
  if (action === 'prices') return json({ ok: true, configured: !!STRIPE_KEY, studio: STUDIO, boutique: BOUTIQUE, cad: { boutique: CAD_PLAN, models: CAD_MODEL, install: CAD_INSTALL, installExtra: CAD_INSTALL_EXTRA, shopOptionLater: CAD_SHOP_OPTION_LATER }, xof: { models: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, m.price])), install: { base: INSTALL_BASE, products: INSTALL_PRODUCTS, extra: INSTALL_EXTRA }, shopOptionLater: SHOP_OPTION_LATER }, domains: { fx: FX, margin: MARGIN, fixed: FIXED } });
  if (!STRIPE_KEY) return fail(503, 'not_configured', NOT_CONFIGURED);
  // the hourly run (cron « jehre-parrainages »): the sponsors' gains that are due, and the new withdrawals
  if (action === 'referrals') {
    const cfg = (await rows('jeere_cron?select=secret&id=eq.1'))[0];
    const want = cfg && typeof cfg.secret === 'string' ? cfg.secret : '';
    if (!sameSecret(req.headers.get('x-jeere-cron'), want)) return fail(403, 'forbidden', 'Non.');
    return json({ ok: true, ...(await creditReferrals()) });
  }
  const user = await userOf(req);
  if (!user) return fail(401, 'login', 'Connectez-vous à votre compte Jehre pour payer.');
  const pr = await profile(user.id);
  const name = str(pr?.first_name, 40);

  // Back from Stripe (or any visit): her subscriptions read straight from Stripe and applied, so a plan never
  // waits on the webhook. Per kind, the live one wins; else the most recent (ended → back to the free plan).
  if (action === 'sync') {
    const customer = await customerFor(user, name);
    if (!customer) return json({ ok: true, applied: 0 });
    const subs = await stripe('GET', 'subscriptions', { customer, status: 'all', limit: 30 });
    const list = (subs.ok && Array.isArray(subs.data.data) ? subs.data.data as Obj[] : []).filter((x) => isObj(x.metadata) && (x.metadata as Obj).user_id === user.id);
    const liveSt = (x: Obj) => ['active', 'trialing', 'past_due'].includes(String(x.status));
    let applied = 0;
    // the Studio: one per account; the boutique plans: one per store
    const byDate = (a: Obj, c: Obj) => Number(c.created) - Number(a.created);
    const studio = list.filter((x) => (x.metadata as Obj).kind === 'studio').sort(byDate);
    const pickS = studio.find(liveSt) ?? studio[0];
    if (pickS) { await applySubscription(pickS); applied++; }
    const shops = list.filter((x) => (x.metadata as Obj).kind === 'boutique').sort(byDate);
    for (const sid of [...new Set(shops.map((x) => String((x.metadata as Obj).store_id ?? '')))].filter((x) => UUID.test(x))) {
      const mine = shops.filter((x) => (x.metadata as Obj).store_id === sid);
      const pick = mine.find(liveSt) ?? mine[0];
      if (pick) { await applySubscription(pick); applied++; }
    }
    const after = await profile(user.id);
    const myStores = await rows('stores?select=id,plan,plan_until,plan_promo&owner=eq.' + user.id);
    return json({ ok: true, applied, plan: after?.plan ?? null, studio: after?.studio ?? null, stores: myStores });
  }

  if (action === 'subscribe') {
    const kind = b.kind === 'boutique' ? 'boutique' : 'studio';
    const plan = str(b.plan, 20);
    // a boutique plan is bought for ONE store of hers
    const storeId = str(b.storeId, 40);
    let storeName = '';
    // the free month (after a model): her card now, nothing charged before its end (Stripe trial up to plan_until)
    let trialEnd = 0;
    if (kind === 'boutique') {
      const st = UUID.test(storeId) ? (await rows('stores?select=id,owner,slug,fiche,plan_until,plan_promo&id=eq.' + storeId))[0] : null;
      if (!st || st.owner !== user.id) return fail(400, 'store', 'Choisissez la boutique à abonner : un abonnement vaut pour une boutique.');
      storeName = str(isObj(st.fiche) && isObj((st.fiche as Obj).store) ? ((st.fiche as Obj).store as Obj).name : '', 40) || String(st.slug);
      const until = Date.parse(String(st.plan_until ?? ''));
      // Stripe wants a trial end at least 48 hours ahead; closer than that, the plan simply starts now
      if ((st.plan_promo === 'essai' || st.plan_promo === 'lancement') && until - Date.now() > 49 * 3600e3) trialEnd = Math.floor(until / 1000);
    }
    let amount = 0, interval = 'month', label = '', period = '';
    if (kind === 'studio') {
      const p = STUDIO[plan];
      if (!p) return fail(400, 'plan', 'Choisissez une formule Studio payante.');
      period = b.period === 'an' ? 'an' : 'mois';
      amount = period === 'an' ? p.year * 12 : p.month;
      interval = period === 'an' ? 'year' : 'month';
      label = p.name + (period === 'an' ? ' · annuel' : ' · mensuel');
    } else {
      const p = BOUTIQUE[plan];
      if (!p) return fail(400, 'plan', 'Choisissez une formule boutique payante.');
      period = b.period === 'semaine' && p.week && curOf(b.currency) === 'xof' ? 'semaine' : 'mois';
      amount = curOf(b.currency) === 'cad' && CAD_PLAN[plan] ? CAD_PLAN[plan] : period === 'semaine' ? p.week as number : p.month;
      interval = period === 'semaine' ? 'week' : 'month';
      label = p.name + ' · ' + storeName + (period === 'semaine' ? ' · à la semaine' : ' · au mois');
    }
    const customer = await customerFor(user, name);
    if (!customer) return fail(502, 'stripe', 'Stripe n’a pas pu créer votre fiche client. Réessayez.');
    // one live subscription per kind: a change of plan goes through the portal
    const subs = await stripe('GET', 'subscriptions', { customer, status: 'all', limit: 20 });
    const same = (subs.ok && Array.isArray(subs.data.data) ? subs.data.data as Obj[] : []).find((s) => ['active', 'trialing', 'past_due'].includes(String(s.status)) && isObj(s.metadata) && (s.metadata as Obj).kind === kind && (kind !== 'boutique' || (s.metadata as Obj).store_id === storeId));
    const back = backUrl(b.returnUrl, SITE + (kind === 'studio' ? '/abonnements/' : '/admin/'));
    if (same) {
      const portal = await stripe('POST', 'billing_portal/sessions', { customer, return_url: back });
      return portal.ok ? json({ ok: true, url: portal.data.url, portal: true, message: kind === 'boutique' ? 'Cette boutique a déjà un abonnement : changez de formule depuis votre espace de paiement.' : 'Vous avez déjà un abonnement : changez de formule depuis votre espace de paiement.' }) : fail(409, 'exists', 'Vous avez déjà un abonnement ' + (kind === 'studio' ? 'Studio' : 'boutique') + '.');
    }
    const cur: Cur = kind === 'boutique' && curOf(b.currency) === 'cad' && CAD_PLAN[plan] ? 'cad' : 'xof';
    const meta: Obj = { user_id: user.id, kind, plan, period, currency: cur, ...(kind === 'boutique' ? { store_id: storeId } : {}) };
    const session = await checkout({
      mode: 'subscription', customer, locale: 'fr', client_reference_id: user.id,
      line_items: [{ quantity: 1, price_data: { currency: cur, unit_amount: amount, recurring: { interval }, product_data: { name: label } } }],
      subscription_data: { metadata: meta, description: label, ...(trialEnd ? { trial_end: trialEnd } : {}) },
      ...(trialEnd ? { payment_method_collection: 'always' } : {}),
      metadata: meta, allow_promotion_codes: true,
      success_url: withParam(back, 'abonnement=ok'), cancel_url: withParam(back, 'abonnement=annule')
    }, cur, conversionNote(cur, amount, b.seen, true));
    if (!session.ok) return fail(502, 'stripe', stripeError(session.data));
    return json({ ok: true, url: session.data.url, amount, currency: cur, label, trial: !!trialEnd });
  }

  if (action === 'portal') {
    const customer = await customerFor(user, name);
    if (!customer) return fail(502, 'stripe', 'Stripe n’a pas pu trouver votre fiche client.');
    const portal = await stripe('POST', 'billing_portal/sessions', { customer, return_url: backUrl(b.returnUrl, SITE + '/abonnements/') });
    if (!portal.ok) return fail(502, 'stripe', stripeError(portal.data) + ' (Stripe › Paramètres › Portail client : activez-le une fois.)');
    return json({ ok: true, url: portal.data.url });
  }

  // a designer model, paid once: { action: 'model', model, storeId?, shopName?, sells?, returnUrl }
  if (action === 'model') {
    const slug = str(b.model, 20).toLowerCase(), m = MODELS[slug];
    if (!m || slug === SHOP_OPTION) return fail(400, 'model', 'Ce modèle n’existe pas.');
    let storeId = str(b.storeId, 40);
    if (storeId) {
      const st = (await rows('stores?select=id,owner&id=eq.' + (UUID.test(storeId) ? storeId : '00000000-0000-0000-0000-000000000000')))[0];
      if (!st || st.owner !== user.id) storeId = '';
    }
    // the option, never paid twice for the same store
    const shopOpt = b.shop === true && RDV.includes(slug) && !(storeId && await hasShopOption(storeId, user.id));
    const customer = await customerFor(user, name);
    const back = backUrl(b.returnUrl, SITE + '/admin/');
    const install = m.installIncluded === true || b.install === true;
    // the installation is sold only with her signed form: its number of products sets the price
    let req: Obj | null = null;
    if (install && !m.installIncluded) {
      const rid = str(b.installRequestId, 40);
      req = UUID.test(rid) ? ((await rows('install_requests?select=id,user_id,model,products_count,paid_at&id=eq.' + rid))[0] ?? null) : null;
      if (!req || req.user_id !== user.id || req.model !== slug || req.paid_at) return fail(400, 'install_form', 'Pour l’installation par notre équipe, remplissez et signez d’abord le formulaire : tableau de bord › Modèles › « Jehre installe tout pour moi ».');
    }
    const cur = curOf(b.currency);
    const installAmount = req ? (cur === 'cad' ? installCad(Number(req.products_count)) : installFor(Number(req.products_count))) : 0;
    // parrainage: her sponsor's 10 % off this model, once, within her 30 days (the option and the installation keep their price)
    const ref = (await rows('referrals?select=id,expires_at&status=eq.inscrite&friend=eq.' + user.id))[0];
    const referral = ref && Date.parse(String(ref.expires_at)) > Date.now() ? String(ref.id) : '';
    const modelAmount = referral ? Math.round(modelPrice(slug, cur) * (1 - REFERRAL_RATE)) : modelPrice(slug, cur);
    const items: Obj[] = [{ quantity: 1, price_data: { currency: cur, unit_amount: modelAmount, product_data: { name: 'Modèle ' + m.name + ' · boutique Jehre' + (referral ? ' · −10 % parrainage' : ''), description: m.installIncluded ? 'Payé une seule fois. Installation par notre équipe incluse.' : 'Payé une seule fois.' } } }];
    if (shopOpt) items.push({ quantity: 1, price_data: { currency: cur, unit_amount: modelPrice(SHOP_OPTION, cur), product_data: { name: 'Option vente de produits', description: 'Panier et paiement des produits sur votre site de réservation. Payée une seule fois.' } } });
    if (req) items.push({ quantity: 1, price_data: { currency: cur, unit_amount: installAmount, product_data: { name: 'Installation par l’équipe Jehre · ' + Number(req.products_count) + ' produit' + (Number(req.products_count) > 1 ? 's' : ''), description: 'Selon le formulaire signé : jusqu’à 10 produits et 2 séries de corrections, 5 000 F par produit en plus.' } } });
    const session = await checkout({
      mode: 'payment', locale: 'fr', client_reference_id: user.id, ...(customer ? { customer } : { customer_email: user.email || undefined }),
      line_items: items,
      phone_number_collection: { enabled: true }, allow_promotion_codes: !referral,
      metadata: { kind: 'model', user_id: user.id, model: slug, store_id: storeId, shop_name: str(b.shopName, 60), sells: str(b.sells, 120), install: install ? '1' : '0', install_request: req ? String(req.id) : '', shop: shopOpt ? '1' : '0', shop_amount: shopOpt ? String(modelPrice(SHOP_OPTION, cur)) : '', currency: cur, referral },
      payment_intent_data: { description: 'Modèle ' + m.name, metadata: { kind: 'model', model: slug } },
      success_url: withParam(back, 'modele=ok&nom=' + slug), cancel_url: withParam(back, 'modele=annule')
    }, cur, conversionNote(cur, modelAmount + installAmount + (shopOpt ? modelPrice(SHOP_OPTION, cur) : 0), b.seen));
    if (!session.ok) return fail(502, 'stripe', stripeError(session.data));
    return json({ ok: true, url: session.data.url, price: modelAmount + installAmount + (shopOpt ? modelPrice(SHOP_OPTION, cur) : 0), currency: cur, model: slug, install, referral: !!referral });
  }

  // the option alone, later, for one booking site of hers: { action: 'shop_option', storeId, returnUrl }
  if (action === 'shop_option') {
    const storeId = str(b.storeId, 40);
    const st = UUID.test(storeId) ? (await rows('stores?select=id,owner,slug,fiche&id=eq.' + storeId))[0] : null;
    if (!st || st.owner !== user.id) return fail(400, 'store', 'Cette boutique n’est pas à vous.');
    // her store's model; none written on it yet: the last model she bought (as her dashboard shows it)
    let fm = isObj(st.fiche) && isObj((st.fiche as Obj).store) ? str(((st.fiche as Obj).store as Obj).model, 20) : '';
    if (!MODELS[fm] || fm === SHOP_OPTION) fm = str((await rows('model_purchases?select=model&user_id=eq.' + user.id + '&model=neq.' + SHOP_OPTION + '&order=created_at.desc&limit=1'))[0]?.model, 20);
    if (!RDV.includes(fm)) return fail(400, 'model', 'Cette option est pour les sites de réservation.');
    if (await hasShopOption(storeId, user.id)) return fail(409, 'exists', 'Cette boutique vend déjà des produits.');
    const customer = await customerFor(user, name);
    const back = backUrl(b.returnUrl, SITE + '/admin/produits/');
    const cur = curOf(b.currency);
    const session = await checkout({
      mode: 'payment', locale: 'fr', client_reference_id: user.id, ...(customer ? { customer } : { customer_email: user.email || undefined }),
      line_items: [{ quantity: 1, price_data: { currency: cur, unit_amount: shopOptionLater(cur), product_data: { name: 'Option vente de produits', description: 'Panier et paiement des produits sur votre site de réservation. Payée une seule fois.' } } }],
      phone_number_collection: { enabled: true },
      metadata: { kind: 'model', user_id: user.id, model: SHOP_OPTION, store_id: storeId, shop_name: str(isObj(st.fiche) && isObj((st.fiche as Obj).store) ? ((st.fiche as Obj).store as Obj).name : '', 60), install: '0', currency: cur },
      payment_intent_data: { description: 'Option vente de produits', metadata: { kind: 'model', model: SHOP_OPTION } },
      success_url: withParam(back, 'option=ok'), cancel_url: withParam(back, 'option=annule')
    }, cur, conversionNote(cur, shopOptionLater(cur), b.seen));
    if (!session.ok) return fail(502, 'stripe', stripeError(session.data));
    return json({ ok: true, url: session.data.url, price: shopOptionLater(cur), currency: cur });
  }

  if (action === 'domain') {
    if (!VERCEL_TOKEN) return fail(503, 'not_configured', 'L’achat de domaine n’est pas encore activé.');
    const domain = str(b.domain, 253).toLowerCase().replace(/^www\./, '');
    if (!DOMAIN_RE.test(domain) || PROTECTED.test(domain) || domain.split('.').length !== 2) return fail(400, 'format', 'Un nom de domaine sans www, par exemple awabeaute.com.');
    let storeId = str(b.storeId, 40);
    if (storeId) {
      const st = (await rows('stores?select=id,owner&id=eq.' + (UUID.test(storeId) ? storeId : '00000000-0000-0000-0000-000000000000')))[0];
      if (!st || st.owner !== user.id) storeId = '';
    }
    const q = await domainQuote(domain);
    if (!q.available) return fail(409, 'taken', domain + ' n’est plus disponible. Essayez une autre extension.');
    if (!isFinite(q.usd) || q.usd <= 0 || q.usd > 300) return fail(502, 'price', 'Pas de prix pour ce domaine pour l’instant. Réessayez plus tard.');
    const cur = curOf(b.currency);
    const price = cur === 'cad' ? domainCad(q.usd) : domainFcfa(q.usd);
    const customer = await customerFor(user, name);
    const back = backUrl(b.returnUrl, SITE + '/admin/');
    const session = await checkout({
      mode: 'payment', locale: 'fr', client_reference_id: user.id, ...(customer ? { customer } : { customer_email: user.email || undefined }),
      line_items: [{ quantity: 1, price_data: { currency: cur, unit_amount: price, product_data: { name: 'Nom de domaine ' + domain + ' (1 an)' } } }],
      billing_address_collection: 'required', phone_number_collection: { enabled: true },
      ...(customer ? { customer_update: { address: 'auto', name: 'auto' } } : {}),
      metadata: { kind: 'domain', user_id: user.id, domain, usd: String(q.usd), store_id: storeId, currency: cur },
      payment_intent_data: { description: 'Domaine ' + domain + ' · 1 an', metadata: { kind: 'domain', domain } },
      success_url: withParam(back, 'domaine=ok&nom=' + encodeURIComponent(domain)), cancel_url: withParam(back, 'domaine=annule')
    }, cur, conversionNote(cur, price, b.seen));
    if (!session.ok) return fail(502, 'stripe', stripeError(session.data));
    return json({ ok: true, url: session.data.url, price, currency: cur, domain });
  }

  return fail(400, 'action', 'Action inconnue.');
});
