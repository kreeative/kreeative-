// Jehre — Edge Function `orders` (Supabase project « Jehre », ref aezchxfvzfoqlvzchqyk).
//
// Places the orders of Jehre stores and sends their e-mails (like Shopify's notifications), with the
// templates each store edits in its dashboard (stores.notifications).
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/orders
//   headers: apikey: <publishable key>[, Authorization: Bearer <session> for the store's managers]
//   body: { action: 'place', slug, cart: { <productId>: qty }, customer: { name, phone, email, commune, address },
//           payment, note, source }                         → { ok, number, total, ... }       anyone (a buyer)
//           [proof: 'data:image/jpeg;base64,…' — required for a transfer to her number, see needsProof]
//         { action: 'proof', orderId }                      → { url } of the buyer's capture, for 10 minutes     managers
//         { action: 'verify', orderId, paid: true|false }   → « Paiement reçu » / « Pas reçu », tells the buyer   managers
//         { action: 'status', orderId, status }             → updates it, sends « expédiée / livrée / annulée »  managers
//                                                             (annulée: the pieces it took go back in stock)
//         { action: 'test', storeId, kind }                 → the template sent to the manager's own address    managers
//         { action: 'render', storeId, kind, template? }    → { subject, html } of a template, for the preview   managers
//         { action: 'defaults' }                            → the default templates                              anyone
//
// Prices, lines and delivery fees are recomputed here from the store's published fiche: what the browser
// sends is only which products and how many. E-mails go through Resend (secret RESEND_API_KEY) from
// « <store name> <commandes@jehre.com> » with the shop's address as reply-to; without the secret the
// order is still recorded and the answer says the e-mails are waiting.
// Deployed with verify_jwt = false (the publishable key is not a JWT): sessions are checked here.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM_ADDRESS = Deno.env.get('ORDERS_FROM') ?? 'commandes@jehre.com';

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
const int = (v: unknown, min: number, max: number, d = 0) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.max(min, Math.min(max, n)) : d; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
// The store's currency (fiche: store.currency). Amounts are saved in the currency's smallest unit, as Stripe counts
// them: whole FCFA, cents of a dollar or a euro (orders.total 2499 in CAD = 24,99 $ CA).
const CURRENCIES: Record<string, { short: string; minor: number }> = { XOF: { short: 'FCFA', minor: 1 }, CAD: { short: '$ CA', minor: 100 }, USD: { short: '$ US', minor: 100 }, EUR: { short: '€', minor: 100 }, MAD: { short: 'DH', minor: 100 } };
const currencyOf = (fiche: unknown) => {
  const st = isObj(fiche) && isObj((fiche as Obj).store) ? (fiche as Obj).store as Obj : {};
  const c = typeof st.currency === 'string' ? st.currency.toUpperCase() : '';
  return c in CURRENCIES ? c : 'XOF';
};
const curInfo = (c: unknown) => CURRENCIES[typeof c === 'string' && c.toUpperCase() in CURRENCIES ? c.toUpperCase() : 'XOF'];
const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// 17500 → « 17 500 FCFA »; 2499 in CAD → « 24,99 $ CA »
const money = (n: number, cur?: unknown) => {
  const c = curInfo(cur);
  const x = Math.round(Number(n) || 0);
  if (c.minor === 1) return group(x) + ' ' + c.short;
  const a = Math.abs(x), whole = Math.floor(a / c.minor), cents = a % c.minor;
  return (x < 0 ? '-' : '') + group(whole) + (cents ? ',' + String(cents).padStart(2, '0') : '') + ' ' + c.short;
};

/* ------------------------------------------------------------------ the default templates */
export const KINDS = ['confirmation', 'nouvelle', 'expediee', 'livree', 'annulee'] as const;
type Kind = typeof KINDS[number];
const DEFAULTS: Record<Kind, { on: boolean; to: 'client' | 'boutique'; label: string; subject: string; body: string }> = {
  confirmation: {
    on: true, to: 'client', label: 'Confirmation de commande (au client)',
    subject: 'Votre commande {{commande.numero}} chez {{boutique.nom}}',
    body: 'Bonjour {{client.prenom}},\n\nMerci pour votre commande ! Nous l’avons bien reçue et nous la préparons.\n\n{{commande.articles}}\n\nLivraison : {{livraison.commune}}\nTotal : {{commande.total}}\nPaiement : {{paiement}}\n\nUne question ? Répondez simplement à cet e-mail.\n\n{{boutique.nom}}'
  },
  nouvelle: {
    on: true, to: 'boutique', label: 'Nouvelle commande (à la boutique)',
    subject: 'Nouvelle commande {{commande.numero}} · {{commande.total}}',
    body: 'Nouvelle commande {{commande.numero}} de {{client.nom}} ({{client.telephone}}).\n\n{{commande.articles}}\n\nLivraison : {{livraison.commune}}, {{livraison.adresse}}\nTotal : {{commande.total}}\nPaiement : {{paiement}}\nNote : {{commande.note}}\n\nRetrouvez-la dans votre tableau de bord Jehre.'
  },
  expediee: {
    on: true, to: 'client', label: 'Commande en route (au client)',
    subject: 'Votre commande {{commande.numero}} est en route',
    body: 'Bonjour {{client.prenom}},\n\nBonne nouvelle : votre commande {{commande.numero}} est partie. Le livreur vous appellera au {{client.telephone}}.\n\n{{boutique.nom}}'
  },
  livree: {
    on: false, to: 'client', label: 'Commande livrée (au client)',
    subject: 'Votre commande {{commande.numero}} est livrée',
    body: 'Bonjour {{client.prenom}},\n\nVotre commande {{commande.numero}} est livrée. Merci de votre confiance, à bientôt !\n\n{{boutique.nom}}'
  },
  annulee: {
    on: true, to: 'client', label: 'Commande annulée (au client)',
    subject: 'Votre commande {{commande.numero}} est annulée',
    body: 'Bonjour {{client.prenom}},\n\nVotre commande {{commande.numero}} a été annulée. Si c’est une erreur, répondez à cet e-mail.\n\n{{boutique.nom}}'
  }
};
function template(store: Obj, kind: Kind) {
  const all = isObj(store.notifications) ? store.notifications : {};
  const t = isObj(all[kind]) ? all[kind] as Obj : {};
  const d = DEFAULTS[kind];
  return {
    on: typeof t.on === 'boolean' ? t.on : d.on,
    subject: str(t.subject, 200) || d.subject,
    body: (typeof t.body === 'string' && t.body.trim() ? t.body.slice(0, 8000) : d.body)
  };
}

/* ------------------------------------------------------------------ rendering */
type Order = { number: number; customer: Obj; lines: { name: string; qty: number; amount: number }[]; subtotal: number; delivery_fee: number; total: number; payment: string; note: string; currency?: string };
function vars(store: Obj, o: Order) {
  const f = isObj(store.fiche) ? store.fiche : {};
  const st = isObj(f.store) ? f.store : {};
  const c = o.customer;
  const name = str(c.name, 80);
  return {
    'boutique.nom': str(st.name, 80) || str(store.slug, 40),
    'boutique.whatsapp': str(st.whatsapp, 30),
    'boutique.lien': 'https://jehre.com/b/' + str(store.slug, 40),
    'client.nom': name, 'client.prenom': name.split(' ')[0] || name,
    'client.telephone': str(c.phone, 30), 'client.email': str(c.email, 120),
    'livraison.commune': str(c.commune, 60) || '—', 'livraison.adresse': str(c.address, 200) || '—',
    'commande.numero': '#' + o.number,
    'commande.total': money(o.total, o.currency), 'commande.sous_total': money(o.subtotal, o.currency), 'commande.livraison': money(o.delivery_fee, o.currency),
    'commande.articles': o.lines.map((l) => '• ' + l.qty + ' × ' + l.name + ' — ' + money(l.amount, o.currency)).join('\n') + (Number((o as Obj).discount) > 0 ? '\n• Réduction' + ((o as Obj).promo_code ? ' ' + String((o as Obj).promo_code) : '') + ' — -' + money(Number((o as Obj).discount), o.currency) : '') + (Number((o as Obj).deposit) > 0 ? '\n\nAcompte à payer maintenant : ' + money(Number((o as Obj).deposit), o.currency) + '\nReste à payer à la livraison : ' + money(o.total - Number((o as Obj).deposit), o.currency) : ''),
    'commande.note': o.note || '—',
    'paiement': (o.payment || 'à la livraison') + ((o as unknown as Obj).payment_proof ? ' (capture du transfert envoyée)' : '')
  } as Record<string, string>;
}
const fill = (t: string, v: Record<string, string>) => t.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (m, k) => (k in v ? v[k] : m));
function accentOf(store: Obj) {
  const f = isObj(store.fiche) ? store.fiche : {};
  const th = isObj(f.theme) ? f.theme : {};
  const a = str((th as Obj).accent, 9) || str(((th as Obj).colors as Obj | undefined)?.accent, 9);
  return /^#[0-9a-f]{6}$/i.test(a) ? a : '#111111';
}
function html(store: Obj, subject: string, body: string) {
  const v = isObj(store.fiche) && isObj((store.fiche as Obj).store) ? (store.fiche as Obj).store as Obj : {};
  const name = esc(str(v.name, 80) || str(store.slug, 40));
  const logo = str(v.logo, 400);
  const accent = accentOf(store);
  const paras = esc(body).split(/\n{2,}/).map((p) => '<p style="margin:0 0 14px 0;">' + p.replace(/\n/g, '<br>') + '</p>').join('');
  const font = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#F4F4F2;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F4F2;"><tr><td align="center" style="padding:28px 14px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:18px;">' +
    '<tr><td style="padding:26px 28px 8px 28px;border-bottom:3px solid ' + accent + ';">' +
    (/^https:\/\//.test(logo) ? '<img src="' + esc(logo) + '" alt="' + name + '" height="40" style="display:block;height:40px;width:auto;border:0;">' : '<div style="font:700 20px/26px ' + font + ';color:#111111;">' + name + '</div>') +
    '</td></tr><tr><td style="padding:22px 28px 6px 28px;font:400 15px/1.55 ' + font + ';color:#111111;">' + paras + '</td></tr>' +
    '<tr><td style="padding:10px 28px 26px 28px;font:400 12px/1.5 ' + font + ';color:#6E6E6E;">' + name + ' · boutique propulsée par Jehre</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function render(store: Obj, kind: Kind, o: Order, override?: Obj) {
  const t = override && isObj(override) ? { ...template(store, kind), subject: str(override.subject, 200) || template(store, kind).subject, body: typeof override.body === 'string' ? override.body.slice(0, 8000) : template(store, kind).body } : template(store, kind);
  const v = vars(store, o);
  const subject = fill(t.subject, v);
  const body = fill(t.body, v);
  return { on: t.on, subject, text: body, html: html(store, subject, body) };
}

/* ------------------------------------------------------------------ data */
const admin = (path: string, init: RequestInit = {}) => fetch(SUPABASE_URL + '/rest/v1/' + path, {
  ...init, headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) }
});
async function rows(path: string) { const r = await admin(path); return r.ok ? await r.json() as Obj[] : []; }

/* ------------------------------------------------------------------ the capture of a mobile money transfer */
// Orange Money, MTN MoMo, Moov Money, and Wave when the store gives a number but no Wave payment link: the buyer pays
// the seller's number herself, then sends the screenshot of her transfer; without it, her request does not leave.
// Only when the store wrote that number (fiche.store.pay): else the seller contacts her, as before.
// The images live in the PRIVATE bucket « payment-proofs »; the seller sees one through a link signed for 10 minutes.
const PROOF_BUCKET = 'payment-proofs';
const PAY_NUMBER: Record<string, string> = { 'Orange Money': 'orange', 'MTN MoMo': 'mtn', 'Moov Money': 'moov', Wave: 'wavePhone' };
function needsProof(fiche: unknown, pay: string): boolean {
  const f = isObj(fiche) ? fiche : {};
  const st = isObj(f.store) ? f.store as Obj : {};
  const p = isObj(st.pay) ? st.pay as Obj : {};
  const key = PAY_NUMBER[pay];
  if (!key) return false;
  if (pay === 'Wave' && /^https:\/\/pay\.wave\.com\/\S{3,200}$/i.test(String(p.wave ?? '').trim())) return false;
  return /^\+?\d{8,15}$/.test(String(p[key] ?? '').replace(/[^\d+]/g, ''));
}
// « data:image/jpeg;base64,… » → the bytes, if they really are a JPEG, PNG or WebP image of 1 KB to 5 MB
function proofImage(v: unknown): { bytes: Uint8Array; type: string; ext: string } | null {
  if (typeof v !== 'string' || v.length > 7000000) return null;
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) return null;
  let bin = '';
  try { bin = atob(m[1]); } catch { return null; }
  if (bin.length < 1000 || bin.length > 5000000) return null;
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : bin.slice(0, 8) === '\x89PNG\r\n\x1a\n' ? 'image/png'
    : bin.slice(0, 4) === 'RIFF' && bin.slice(8, 12) === 'WEBP' ? 'image/webp' : '';
  return type ? { bytes, type, ext: type === 'image/jpeg' ? 'jpg' : type.slice(6) } : null;
}
async function saveProof(storeId: unknown, kind: 'commandes' | 'rdv', img: { bytes: Uint8Array; type: string; ext: string }): Promise<string> {
  const path = String(storeId) + '/' + kind + '/' + crypto.randomUUID() + '.' + img.ext;
  const r = await fetch(SUPABASE_URL + '/storage/v1/object/' + PROOF_BUCKET + '/' + path, { method: 'POST', headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': img.type, 'x-upsert': 'false' }, body: img.bytes.buffer as ArrayBuffer });
  return r.ok ? path : '';
}
async function proofLink(path: unknown): Promise<string> {
  if (typeof path !== 'string' || !/^[0-9a-f-]{36}\/(commandes|rdv)\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(path)) return '';
  const r = await fetch(SUPABASE_URL + '/storage/v1/object/sign/' + PROOF_BUCKET + '/' + path, { method: 'POST', headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });
  if (!r.ok) return '';
  const j = await r.json().catch(() => ({})) as Obj;
  const u = typeof j.signedURL === 'string' ? j.signedURL : typeof j.signedUrl === 'string' ? j.signedUrl : '';
  return u ? (/^https:\/\//.test(u) ? u : SUPABASE_URL + '/storage/v1' + u) : '';
}

/* ------------------------------------------------------------------ e-mail limits (public.jeere_mail_quota) */
// The public forms (orders, bookings) e-mail an address anyone types: at most 5 e-mails a day to one mailbox,
// all stores together (the same count in `bookings`).
// An address the way its mailbox sees it: case, a « +tag » and Gmail's dots do not make another person.
function mailboxOf(email: string) {
  const [l = '', d = ''] = email.trim().toLowerCase().split('@');
  const dom = d === 'googlemail.com' ? 'gmail.com' : d;
  const local = l.split('+')[0];
  return (dom === 'gmail.com' ? local.replace(/\./g, '') : local) + '@' + dom;
}
async function sha256(s: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(h).map((x) => x.toString(16).padStart(2, '0')).join('');
}
// one more e-mail under `key` if fewer than `limit` went out in the last `seconds` (counted and written at once, in
// the database: migration jeere_mail_quota). Without it (not applied yet, or the database down) the e-mail still goes.
async function quota(key: string, limit: number, seconds: number): Promise<boolean> {
  try {
    const r = await admin('rpc/jeere_mail_quota', { method: 'POST', body: JSON.stringify({ p_key: key, p_limit: limit, p_seconds: seconds }) });
    if (!r.ok) { console.warn('jeere_mail_quota: ' + r.status + ' (migration jeere_mail_quota appliquée ?)'); return true; }
    return (await r.json()) !== false;
  } catch { return true; }
}
const recipientOk = async (to: string) => quota('to:' + await sha256(mailboxOf(to)), 5, 86400);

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
async function userOf(req: Request): Promise<{ id: string; email: string } | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth) || auth.includes(PUBLISHABLE)) return null;
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && typeof u.id === 'string' ? { id: u.id, email: String(u.email ?? '') } : null;
}
async function canManage(store: Obj, userId: string) {
  if (store.owner === userId) return true;
  const m = await rows('store_members?select=user_id&store_id=eq.' + store.id + '&user_id=eq.' + userId);
  return m.length > 0;
}
async function ownerEmail(store: Obj) {
  if (typeof store.contact_email === 'string' && store.contact_email) return store.contact_email;
  if (typeof store.owner !== 'string') return '';
  const r = await fetch(SUPABASE_URL + '/auth/v1/admin/users/' + store.owner, { headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET } });
  if (!r.ok) return '';
  const u = await r.json();
  return String(u.email ?? '');
}
async function send(store: Obj, to: string, m: { subject: string; text: string; html: string }, replyTo: string) {
  if (!RESEND_KEY) return { ok: false, reason: 'no_key' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { ok: false, reason: 'no_address' };
  const v = isObj(store.fiche) && isObj((store.fiche as Obj).store) ? (store.fiche as Obj).store as Obj : {};
  const name = (str(v.name, 60) || 'Boutique').replace(/[<>"]/g, '');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: name + ' <' + FROM_ADDRESS + '>', to: [to], subject: m.subject, html: m.html, text: m.text, ...(replyTo ? { reply_to: replyTo } : {}) })
  });
  return { ok: r.ok, reason: r.ok ? '' : 'resend_' + r.status };
}

/* ------------------------------------------------------------------ promo codes (public.store_promos) */
const PICKUP = 'Retrait en boutique';
// a code of this store, still valid for this sub-total: { discount } in the smallest unit, or why not
async function promoFor(storeId: unknown, raw: unknown, subtotal: number, minor: number): Promise<{ ok: true; id: string; code: string; discount: number } | { ok: false; message: string }> {
  const code = str(raw, 24).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 3) return { ok: false, message: 'Ce code n’existe pas.' };
  const p = (await rows('store_promos?select=*&store_id=eq.' + storeId + '&code=eq.' + encodeURIComponent(code)))[0];
  if (!p || p.active !== true) return { ok: false, message: 'Ce code n’existe pas.' };
  if (p.ends_at && Date.parse(String(p.ends_at)) < Date.now()) return { ok: false, message: 'Ce code a expiré.' };
  if (p.max_uses && Number(p.uses) >= Number(p.max_uses)) return { ok: false, message: 'Ce code a déjà été utilisé autant de fois que prévu.' };
  const min = Math.round(Number(p.min_total || 0) * minor);
  if (subtotal < min) return { ok: false, message: 'Ce code demande un panier d’au moins ' + money(min) + '.' };
  const v = Number(p.value) || 0;
  const discount = Math.max(0, Math.min(subtotal, p.kind === 'percent' ? Math.round(subtotal * Math.min(100, v) / 100) : Math.round(v * minor)));
  return { ok: true, id: String(p.id), code, discount };
}

/* ------------------------------------------------------------------ the order, recomputed from the fiche */
function compute(fiche: Obj, cart: Obj, commune: string) {
  const currency = currencyOf(fiche);
  const k = CURRENCIES[currency].minor;
  // a price of the fiche (24.99) → the smallest unit (2499)
  const minor = (v: unknown, max: number) => { const n = Math.round(Number(v) * k); return isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
  const prods = Array.isArray(fiche.products) ? fiche.products as Obj[] : [];
  const lines: { id: string; name: string; qty: number; price: number; amount: number }[] = [];
  Object.keys(cart).slice(0, 60).forEach((id) => {
    // a variant is ordered as « <product>--<variant> » (Produits › Options): its own price and name
    const cut = id.indexOf('--');
    const pid = cut > 0 ? id.slice(0, cut) : id, vid = cut > 0 ? id.slice(cut + 2) : '';
    const p = prods.find((x) => x && x.id === pid);
    if (!p || p.stock === 0 || p.available === false) return;
    const vs = Array.isArray(p.variants) && Array.isArray(p.options) && (p.options as unknown[]).length ? p.variants as Obj[] : [];
    if (vs.length && !vid) return;                                  // a product with options is bought as one of them
    const v = vid ? vs.find((x) => isObj(x) && x.id === vid) : null;
    if (vid && (!v || v.hidden === true || v.available === false)) return;
    const qty = int(cart[id], 1, 20, 1);
    const price = minor(v ? v.price : p.price, 1e9);
    const label = v && Array.isArray(v.values) ? (v.values as unknown[]).map((x) => str(x, 30)).filter(Boolean).join(' · ') : '';
    lines.push({ id, name: (str(p.name, 120) || 'Produit') + (label ? ' — ' + label : ''), qty, price, amount: price * qty });
  });
  let fee = 0, hasZones = false, zoneFound = false;
  const secs = Array.isArray(fiche.sections) ? fiche.sections as Obj[] : [];
  secs.forEach((s) => {
    if (!s || s.type !== 'delivery' || s.enabled === false || !isObj(s.settings) || !Array.isArray((s.settings as Obj).zones)) return;
    const zones = ((s.settings as Obj).zones as Obj[]).filter((x) => x && typeof x.name === 'string' && x.name);
    if (zones.length) hasZones = true;
    const z = zones.find((x) => x.name === commune);
    if (z) { fee = minor(z.fee, 1e7); zoneFound = true; }
  });
  // « Retrait en boutique »: offered by the store (fiche.store.pickup.on), no delivery fee
  const stf = isObj(fiche.store) ? fiche.store as Obj : {};
  const pickupOn = isObj(stf.pickup) && (stf.pickup as Obj).on === true;
  if (pickupOn && commune === PICKUP) { fee = 0; zoneFound = true; }
  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  // a store with delivery zones: the commune must be one of them (no free delivery by typing another name)
  return { lines, subtotal, fee, total: subtotal + fee, currency, minor: k, zoneMissing: hasZones && !zoneFound };
}

/* ------------------------------------------------------------------ the handler */
const STATUSES = ['nouvelle', 'confirmee', 'preparee', 'expediee', 'livree', 'annulee'];
const SAMPLE: Order = { number: 1001, customer: { name: 'Awa Koné', phone: '+225 07 07 12 34 56', email: 'awa@example.com', commune: 'Cocody', address: 'Riviera 2, près de la pharmacie' }, lines: [{ name: 'Beurre de karité brut', qty: 2, amount: 13000 }, { name: 'Savon noir', qty: 1, amount: 3000 }], subtotal: 16000, delivery_fee: 1500, total: 17500, payment: 'Wave', note: '' };

const DEMO_SLUGS = ['seve', 'soyeuse', 'michou', 'anse', 'regard', 'vernie', 'minuit'];   // the designer models' demo stores: shown, never sold from
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);
  if (!SECRET) return json({ ok: false, code: 'config', message: 'Clé serveur absente.' }, 500);
  let b: Obj = {};
  try { const x = await req.json(); if (isObj(x)) b = x; } catch { /* empty */ }
  const action = String(b.action ?? '');

  if (action === 'defaults') return json({ ok: true, kinds: KINDS, defaults: DEFAULTS, variables: Object.keys(vars({ slug: 'boutique', fiche: {} }, SAMPLE)), emails: !!RESEND_KEY });

  if (action === 'place') {
    const slug = str(b.slug, 40).toLowerCase();
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) return json({ ok: false, code: 'slug', message: 'Boutique introuvable.' }, 400);
    if (DEMO_SLUGS.includes(slug)) return json({ ok: false, code: 'demo', message: 'Ceci est une boutique de démonstration : aucune commande n’est passée ici. Créez la vôtre sur jehre.com.' }, 403);
    const st = (await rows('stores?select=id,slug,owner,fiche,notifications,contact_email,published&published=is.true&slug=eq.' + slug))[0];
    if (!st) return json({ ok: false, code: 'store', message: 'Boutique introuvable ou pas encore en ligne.' }, 404);
    const c = isObj(b.customer) ? b.customer : {};
    const customer = { name: str(c.name, 80), phone: str(c.phone, 30), email: str(c.email, 120).toLowerCase(), commune: str(c.commune, 60), address: str(c.address, 200) };
    if (!customer.name || customer.phone.replace(/\D/g, '').length < 8) return json({ ok: false, code: 'customer', message: 'Votre nom et un numéro de téléphone sont nécessaires.' }, 400);
    // required: the confirmation of the order goes there (and the news of the delivery)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email)) return json({ ok: false, code: 'email', message: customer.email ? 'Cette adresse e-mail n’est pas valide.' : 'Écrivez votre adresse e-mail : vous y recevez la confirmation de votre commande.' }, 400);
    const fiche = isObj(st.fiche) ? st.fiche : {};
    const o = compute(fiche, isObj(b.cart) ? b.cart : {}, customer.commune);
    if (!o.lines.length) return json({ ok: false, code: 'empty', message: 'Le panier est vide.' }, 400);
    if (o.zoneMissing) return json({ ok: false, code: 'commune', message: 'Choisissez votre commune de livraison dans la liste.' }, 400);
    // a transfer to her number: the capture comes with the order, or the order does not leave
    const proofImg = needsProof(fiche, str(b.payment, 40)) ? proofImage(b.proof) : null;
    if (needsProof(fiche, str(b.payment, 40)) && !proofImg) return json({ ok: false, code: 'proof', message: 'Ajoutez la capture de votre transfert : sans elle, la commande ne part pas.' }, 400);
    // a little brake on robots: 3 orders per number per store in 10 minutes, 30 per store
    const since = new Date(Date.now() - 10 * 60000).toISOString();
    const recent = await rows('orders?select=customer&store_id=eq.' + st.id + '&created_at=gte.' + encodeURIComponent(since) + '&limit=40');
    const digitsOf = (x: unknown) => String(x ?? '').replace(/\D/g, '').slice(-8);
    if (recent.length >= 30 || recent.filter((r) => isObj(r.customer) && digitsOf((r.customer as Obj).phone) === digitsOf(customer.phone)).length >= 3) {
      return json({ ok: false, code: 'rate', message: 'Trop de commandes en peu de temps. Réessayez dans quelques minutes, ou écrivez à la boutique.' }, 429);
    }
    const numR = await admin('rpc/jeere_next_order_number', { method: 'POST', body: JSON.stringify({ p_store: st.id }) });
    const number = numR.ok ? Number(await numR.json()) : NaN;
    if (!isFinite(number)) return json({ ok: false, code: 'server', message: 'La commande n’a pas pu être enregistrée.' }, 500);
    // the payment and the source are chosen from lists (a free text could read « Payé » to the seller)
    const PAYS = ['Wave', 'Orange Money', 'MTN MoMo', 'Moov Money', 'Paiement à la livraison', 'Carte bancaire'];
    const pay = str(b.payment, 40);
    const RDV = ['regard', 'vernie', 'minuit'];
    const fst = isObj(fiche.store) ? fiche.store as Obj : {};
    // the model her site really shows (the one she BOUGHT: public.store_model), never the fiche's word: a seller could
    // write another model in her fiche to sell without the option
    const sm = await admin('rpc/store_model', { method: 'POST', body: JSON.stringify({ p_slug: slug }) });
    const shown = sm.ok ? str(await sm.json().catch(() => ''), 20) : '';
    if (RDV.includes(shown || str(fst.model, 20))) {
      // the option for this store, or bought with her model before her store existed (no store on the row: hers)
      const own = /^[0-9a-f-]{36}$/i.test(String(st.owner ?? '')) ? ',and(store_id.is.null,user_id.eq.' + st.owner + ')' : '';
      const opt = await rows('model_purchases?select=id&model=eq.option-produits&revoked_at=is.null&or=(store_id.eq.' + st.id + own + ')&limit=1');
      if (!opt.length) return json({ ok: false, code: 'products_off', message: 'Cette boutique ne vend pas encore de produits en ligne. Écrivez-lui sur WhatsApp.' }, 400);
    }
    let promo: { id: string; code: string; discount: number } | null = null;
    if (b.promo) { const pr = await promoFor(st.id, b.promo, o.subtotal, o.minor); if (!pr.ok) return json({ ok: false, code: 'promo', message: pr.message }, 400); promo = pr; }
    const discount = promo ? promo.discount : 0;
    // a deposit (Paiements › Acompte): with mobile money, a part now, the rest on delivery
    const dep = isObj(fst.deposit) ? fst.deposit as Obj : {};
    const pct = dep.on === true ? int(dep.percent, 10, 90, 50) : 0;
    const MOBILE = ['Wave', 'Orange Money', 'MTN MoMo', 'Moov Money'];
    const deposit = pct && MOBILE.includes(pay) ? Math.round((o.total - discount) * pct / 100) : 0;
    const proof = proofImg ? await saveProof(st.id, 'commandes', proofImg) : '';
    if (proofImg && !proof) return json({ ok: false, code: 'server', message: 'La capture n’a pas pu être envoyée. Réessayez.' }, 500);
    const order: Order & Obj = { number, customer, lines: o.lines, subtotal: o.subtotal, delivery_fee: o.fee, total: o.total - discount, payment: PAYS.includes(pay) ? pay : '', note: str(b.note, 1000), currency: o.currency, discount, promo_code: promo ? promo.code : null, deposit, ...(proof ? { payment_proof: proof, payment_status: 'a_verifier' } : {}) };
    // the pieces in stock (Produits › Stock, public.product_stock): taken now, all or nothing, given back if the order
    // is not saved or is cancelled. A product without a stock is not followed (sold without a limit, as before).
    const want = o.lines.map((l) => ({ id: l.id, qty: l.qty }));
    const tk = await admin('rpc/jeere_take_stock', { method: 'POST', body: JSON.stringify({ p_store: st.id, p_lines: want }) });
    const took = tk.ok ? await tk.json() as Obj : { ok: true, taken: [] };
    if (took.ok === false) {
      const s0 = Array.isArray(took.short) ? (took.short as Obj[])[0] : null;
      const l0 = s0 ? o.lines.find((l) => l.id === s0.id) : null;
      const left = Number(s0?.left ?? 0);
      return json({ ok: false, code: 'stock', message: l0 ? (left > 0 ? 'Il ne reste que ' + left + ' « ' + l0.name + ' » en stock.' : '« ' + l0.name + ' » est en rupture de stock.') : 'Un produit est en rupture de stock.' }, 409);
    }
    const taken = Array.isArray(took.taken) ? took.taken as Obj[] : [];
    const giveBack = () => taken.length ? admin('rpc/jeere_give_back_stock', { method: 'POST', body: JSON.stringify({ p_store: st.id, p_lines: taken }) }) : Promise.resolve(null);
    // the code's use is taken in ONE step in the base (never past its limit, even with two orders at the same moment),
    // given back if the order is not saved
    const usePromo = (delta: number) => admin('rpc/jeere_use_promo', { method: 'POST', body: JSON.stringify({ p_id: promo!.id, p_delta: delta }) }).then(async (r) => r.ok && (await r.json()) === true);
    if (promo && !(await usePromo(1))) { await giveBack(); return json({ ok: false, code: 'promo', message: 'Ce code a déjà été utilisé autant de fois que prévu.' }, 409); }
    const ins = await admin('orders', { method: 'POST', body: JSON.stringify({ store_id: st.id, ...order, source: b.source === 'site' ? 'site' : 'boutique', ...(taken.length ? { stock_taken: taken } : {}) }) });
    if (!ins.ok) { await giveBack(); if (promo) await usePromo(-1); return json({ ok: false, code: 'server', message: 'La commande n’a pas pu être enregistrée.' }, 500); }
    const saved = (await ins.json())[0] as Obj;
    // her cart left earlier at the checkout is no longer abandoned
    const dg = customer.phone.replace(/\D/g, '').slice(-8);
    if (dg.length === 8) await admin('abandoned_carts?store_id=eq.' + st.id + '&recovered_at=is.null&phone=like.*' + dg, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ recovered_at: new Date().toISOString(), order_id: saved.id }) });
    // the e-mails: the client (if an address was given) and the shop
    const shop = await ownerEmail(st);
    const sent: Obj[] = [];
    const rc = render(st, 'confirmation', order);
    // the buyer may answer the shop's PUBLIC contact address only, never its private log-in address
    const publicReply = typeof st.contact_email === 'string' ? st.contact_email : '';
    if (rc.on && customer.email) sent.push({ kind: 'confirmation', to: customer.email, at: new Date().toISOString(), ...(await recipientOk(customer.email) ? await send(st, customer.email, rc, publicReply) : { ok: false, reason: 'limit' }) });
    const rn = render(st, 'nouvelle', order);
    if (rn.on && shop) sent.push({ kind: 'nouvelle', to: shop, at: new Date().toISOString(), ...(await send(st, shop, rn, customer.email)) });
    if (sent.length) await admin('orders?id=eq.' + saved.id, { method: 'PATCH', body: JSON.stringify({ emails: sent }) });
    await notify(st.id, 'Nouvelle commande n° ' + number, customer.name + ' · ' + money(o.total, o.currency) + (customer.commune ? ' · ' + customer.commune : '') + (order.payment ? ' · ' + order.payment : '') + (proof ? ' · capture à vérifier' : ''), '/admin/#commandes', 'order-' + st.id + '-' + number);
    const major = (n: number) => n / o.minor;
    return json({ ok: true, number, orderId: saved.id, currency: o.currency, total: major(o.total - discount), discount: major(discount), deposit: major(deposit), depositPercent: deposit ? pct : 0, subtotal: major(o.subtotal), fee: major(o.fee), lines: o.lines.map((l) => ({ ...l, price: major(l.price), amount: major(l.amount) })), emails: sent.map((x) => ({ kind: x.kind, ok: x.ok })), emailsReady: !!RESEND_KEY, proof: !!proof });
  }

  // a promo code typed at the checkout: { slug, code, cart, commune } → the discount, before ordering
  if (action === 'promo' || action === 'draft') {
    const slug = str(b.slug, 40).toLowerCase();
    if (!/^[a-z0-9-]{3,40}$/.test(slug)) return json({ ok: false, message: 'Boutique introuvable.' }, 400);
    if (DEMO_SLUGS.includes(slug)) return json({ ok: true, demo: true });
    const st = (await rows('stores?select=id,slug,fiche&published=is.true&slug=eq.' + slug))[0];
    if (!st) return json({ ok: false, message: 'Boutique introuvable.' }, 404);
    const fiche = isObj(st.fiche) ? st.fiche : {};
    const c0 = isObj(b.customer) ? b.customer : {};
    const o = compute(fiche, isObj(b.cart) ? b.cart : {}, str(b.commune ?? c0.commune, 60));
    if (action === 'promo') {
      if (!o.lines.length) return json({ ok: false, message: 'Le panier est vide.' }, 400);
      const pr = await promoFor(st.id, b.code, o.subtotal, o.minor);
      if (!pr.ok) return json({ ok: false, message: pr.message });
      return json({ ok: true, code: pr.code, discount: pr.discount / o.minor, subtotal: o.subtotal / o.minor, fee: o.fee / o.minor, total: (o.total - pr.discount) / o.minor, currency: o.currency });
    }
    // « draft »: the buyer typed her phone at the checkout; kept so the shop can call her back if she does not order
    const phone = str(c0.phone, 30), digits = phone.replace(/\D/g, '');
    if (digits.length < 8 || !o.lines.length) return json({ ok: true, kept: false });
    const hour = new Date(Date.now() - 3600000).toISOString();
    const recent = await rows('abandoned_carts?select=id,phone&store_id=eq.' + st.id + '&updated_at=gte.' + encodeURIComponent(hour) + '&limit=60');
    const row = { name: str(c0.name, 80), phone, email: str(c0.email, 120).toLowerCase(), cart: o.lines.map((l) => ({ id: l.id, name: l.name, qty: l.qty, amount: l.amount })), total: o.total, currency: o.currency, updated_at: new Date().toISOString() };
    const mine = recent.find((x) => String(x.phone ?? '').replace(/\D/g, '').slice(-8) === digits.slice(-8));
    if (mine) await admin('abandoned_carts?id=eq.' + mine.id + '&recovered_at=is.null', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
    else if (recent.length < 50) await admin('abandoned_carts', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ store_id: st.id, ...row }) });
    return json({ ok: true, kept: true });
  }

  // everything else: the store's managers
  const user = await userOf(req);
  if (!user) return json({ ok: false, code: 'login', message: 'Connectez-vous à votre compte Jehre.' }, 401);

  // the buyer's capture: seen by the seller, then « Paiement reçu » (the order is confirmed) or « Pas reçu »
  if (action === 'proof' || action === 'verify') {
    const oid = str(b.orderId, 40);
    const o = /^[0-9a-f-]{36}$/i.test(oid) ? (await rows('orders?select=*&id=eq.' + oid))[0] : undefined;
    if (!o) return json({ ok: false, code: 'order', message: 'Commande introuvable.' }, 404);
    const st = (await rows('stores?select=id,slug,owner,fiche,notifications,contact_email&id=eq.' + o.store_id))[0];
    if (!st || !(await canManage(st, user.id))) return json({ ok: false, code: 'forbidden', message: 'Cette commande n’est pas à vous.' }, 403);
    if (action === 'proof') {
      const url = await proofLink(o.payment_proof);
      return url ? json({ ok: true, url }) : json({ ok: false, code: 'proof', message: 'La capture est introuvable.' }, 404);
    }
    const paid = b.paid === true, at = new Date().toISOString();
    const patch: Obj = { payment_status: paid ? 'payee' : 'refusee', updated_at: at, ...(paid ? { paid_at: at } : {}), ...(paid && o.status === 'nouvelle' ? { status: 'confirmee' } : {}) };
    const upd = await admin('orders?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify(patch) });
    if (!upd.ok) return json({ ok: false, code: 'server', message: 'Le paiement n’a pas pu être enregistré.' }, 500);
    const sent: Obj[] = Array.isArray(o.emails) ? o.emails as Obj[] : [];
    const c = isObj(o.customer) ? o.customer : {};
    let mailed = false;
    if (typeof c.email === 'string' && c.email && await recipientOk(c.email)) {
      const m = render(st, 'confirmation', { ...(o as unknown as Order), payment_proof: null } as unknown as Order, paid
        ? { subject: 'Paiement reçu pour votre commande {{commande.numero}}', body: 'Bonjour {{client.prenom}},\n\nNous avons bien reçu votre paiement pour la commande {{commande.numero}}. Nous la préparons.\n\n{{boutique.nom}}' }
        : { subject: 'Paiement non reçu pour votre commande {{commande.numero}}', body: 'Bonjour {{client.prenom}},\n\nNous n’avons pas reçu le paiement de votre commande {{commande.numero}}. Vérifiez votre transfert, puis envoyez-nous la bonne capture en répondant à cet e-mail ou sur WhatsApp.\n\n{{boutique.nom}}' });
      const r = await send(st, c.email as string, m, typeof st.contact_email === 'string' ? st.contact_email : '');
      sent.push({ kind: paid ? 'paiement_recu' : 'paiement_refuse', to: c.email, at, ...r });
      mailed = !!r.ok;
      await admin('orders?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ emails: sent }) });
    }
    return json({ ok: true, payment_status: patch.payment_status, status: patch.status ?? o.status, mailed });
  }

  if (action === 'status') {
    const oid = str(b.orderId, 40);
    if (!/^[0-9a-f-]{36}$/i.test(oid)) return json({ ok: false, code: 'order', message: 'Commande introuvable.' }, 404);
    const o = (await rows('orders?select=*&id=eq.' + oid))[0];
    const status = str(b.status, 20);
    if (!o || !STATUSES.includes(status)) return json({ ok: false, code: 'order', message: 'Commande introuvable.' }, 404);
    const st = (await rows('stores?select=id,slug,owner,fiche,notifications,contact_email&id=eq.' + o.store_id))[0];
    if (!st || !(await canManage(st, user.id))) return json({ ok: false, code: 'forbidden', message: 'Cette commande n’est pas à vous.' }, 403);
    const upd = await admin('orders?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ status, updated_at: new Date().toISOString() }) });
    if (!upd.ok) return json({ ok: false, code: 'server' }, 500);
    // cancelled: its pieces go back in stock, once
    if (status === 'annulee' && Array.isArray(o.stock_taken) && (o.stock_taken as Obj[]).length) {
      const back = await admin('orders?id=eq.' + o.id + '&stock_taken=not.is.null', { method: 'PATCH', body: JSON.stringify({ stock_taken: null }) });
      if (back.ok && ((await back.json()) as Obj[]).length) await admin('rpc/jeere_give_back_stock', { method: 'POST', body: JSON.stringify({ p_store: o.store_id, p_lines: o.stock_taken }) });
    }
    const sent: Obj[] = Array.isArray(o.emails) ? o.emails as Obj[] : [];
    const c = isObj(o.customer) ? o.customer : {};
    if ((status === 'expediee' || status === 'livree' || status === 'annulee') && typeof c.email === 'string' && c.email && !sent.some((x) => x.kind === status)) {
      const m = render(st, status as Kind, o as unknown as Order);
      if (m.on) {
        sent.push({ kind: status, to: c.email, at: new Date().toISOString(), ...(await send(st, c.email as string, m, typeof st.contact_email === 'string' ? st.contact_email : '')) });
        await admin('orders?id=eq.' + o.id, { method: 'PATCH', body: JSON.stringify({ emails: sent }) });
      }
    }
    return json({ ok: true, status, emails: sent });
  }

  if (action === 'test' || action === 'render') {
    const sid = str(b.storeId, 40);
    if (!/^[0-9a-f-]{36}$/i.test(sid)) return json({ ok: false, code: 'forbidden', message: 'Boutique introuvable.' }, 403);
    const st = (await rows('stores?select=id,slug,owner,fiche,notifications,contact_email&id=eq.' + sid))[0];
    if (!st || !(await canManage(st, user.id))) return json({ ok: false, code: 'forbidden', message: 'Boutique introuvable.' }, 403);
    const kind = (KINDS as readonly string[]).includes(String(b.kind)) ? b.kind as Kind : 'confirmation';
    const m = render(st, kind, SAMPLE, isObj(b.template) ? b.template : undefined);
    if (action === 'render') return json({ ok: true, subject: m.subject, html: m.html, text: m.text });
    const r = await send(st, user.email, { ...m, subject: '[Test] ' + m.subject }, '');
    return json({ ok: r.ok, to: user.email, reason: r.reason, message: r.ok ? 'E-mail de test envoyé à ' + user.email + '.' : (r.reason === 'no_key' ? 'L’envoi des e-mails n’est pas encore branché (clé Resend).' : 'L’e-mail n’a pas pu partir.') });
  }

  return json({ ok: false, code: 'action' }, 400);
});
