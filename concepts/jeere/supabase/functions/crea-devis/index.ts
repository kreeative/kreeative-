// Jehre — Edge Function `crea-devis` (Jehre Créa): a creative's quote seen, signed and paid by her client, by the
// quote's own link (/devis/<token>/, no account), and her actions on it.
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/crea-devis
//   anyone (her client, by the token):
//     { action: 'view', token }                         → { quote, profile, payments } (a sent quote becomes « vu »)
//     { action: 'sign', token, name, signature }        → the quote signed (a data:image/png of the drawn signature)
//     { action: 'refuse', token }                       → the quote refused
//     { action: 'pay', token, kind, method, proof }     → a transfer to check (kind 'acompte' | 'solde'; proof: the
//                                                         capture, data:image/jpeg|png|webp;base64,…)
//   her (Authorization: Bearer <her session>):
//     { action: 'send', quoteId }                       → a draft becomes « envoyé » (its link is ready)
//     { action: 'ask_balance', quoteId }                → the balance asked (her client pays it from the same link)
//     { action: 'proof', paymentId }                    → { url } of the capture, signed for 10 minutes
//     { action: 'record', quoteId, kind, method }       → a payment she received herself (espèces, virement)
//
// Amounts always come from the quote (computed by the base, migration jeere_crea): never from the browser. The
// captures live in the PRIVATE bucket « payment-proofs », under crea/<quote>/. Deployed with verify_jwt = false (the
// publishable key is not a JWT): the session is checked here.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; }
})() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

type Obj = Record<string, unknown>;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const H = () => ({ apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json' });
const rest = (path: string, init: RequestInit = {}) => fetch(SUPABASE_URL + '/rest/v1/' + path, { ...init, headers: { ...H(), Prefer: 'return=representation', ...(init.headers ?? {}) } });
async function rows(path: string): Promise<Obj[]> { const r = await rest(path); return r.ok ? await r.json() : []; }
async function patchQuote(id: string, patch: Obj, guard = ''): Promise<Obj | null> {
  const r = await rest('crea_quotes?id=eq.' + id + guard, { method: 'PATCH', body: JSON.stringify(patch) });
  if (!r.ok) return null;
  const j = await r.json() as Obj[];
  return j[0] ?? null;
}
const today = () => new Date().toISOString().slice(0, 10);

// what her client may see of the quote, and of her
const PUBLIC_QUOTE = ['id', 'number', 'client', 'title', 'lines', 'discount', 'currency', 'deposit_percent', 'delay', 'revisions', 'terms', 'valid_until', 'layout', 'subtotal', 'total', 'deposit', 'status', 'sent_at', 'signed_at', 'signer_name', 'signature', 'deposit_paid_at', 'balance_asked_at', 'balance_paid_at', 'refused_at', 'created_at'];
const pick = (o: Obj, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
async function byToken(token: unknown): Promise<Obj | null> {
  const t = str(token, 64);
  if (!/^[0-9a-f]{32}$/.test(t)) return null;
  const q = (await rows('crea_quotes?select=*&token=eq.' + t))[0];
  return q && q.status !== 'brouillon' ? q : null;
}
const expired = (q: Obj) => typeof q.valid_until === 'string' && q.valid_until < today() && ['envoye', 'vu'].includes(String(q.status));
async function profileOf(owner: unknown): Promise<Obj> {
  const p = (await rows('crea_profiles?select=name,job,logo,email,phone,address,pay,terms,currency&user_id=eq.' + owner))[0];
  return p ?? { name: '', job: '', logo: '', email: '', phone: '', address: '', pay: {}, terms: '' };
}
async function publicView(q: Obj) {
  const [profile, pays] = await Promise.all([profileOf(q.owner), rows('crea_payments?select=kind,method,amount,currency,status,created_at&quote_id=eq.' + q.id + '&order=created_at.asc')]);
  return { quote: { ...pick(q, PUBLIC_QUOTE), status: expired(q) ? 'expire' : q.status }, profile, payments: pays };
}

/* ---------------------------------------------------------------- images: a signature, a capture */
function image(v: unknown, maxBytes: number): { bytes: Uint8Array; type: string; ext: string } | null {
  if (typeof v !== 'string' || v.length > maxBytes * 1.4 + 100) return null;
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) return null;
  let bin = '';
  try { bin = atob(m[1]); } catch { return null; }
  if (bin.length < 200 || bin.length > maxBytes) return null;
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : bin.slice(0, 8) === '\x89PNG\r\n\x1a\n' ? 'image/png'
    : bin.slice(0, 4) === 'RIFF' && bin.slice(8, 12) === 'WEBP' ? 'image/webp' : '';
  return type ? { bytes, type, ext: type === 'image/jpeg' ? 'jpg' : type.slice(6) } : null;
}
const PROOFS = 'payment-proofs';
async function saveProof(quoteId: string, img: { bytes: Uint8Array; type: string; ext: string }): Promise<string> {
  const path = 'crea/' + quoteId + '/' + crypto.randomUUID() + '.' + img.ext;
  const r = await fetch(SUPABASE_URL + '/storage/v1/object/' + PROOFS + '/' + path, { method: 'POST', headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': img.type, 'x-upsert': 'false' }, body: img.bytes.buffer as ArrayBuffer });
  return r.ok ? path : '';
}

/* ---------------------------------------------------------------- her session */
async function userOf(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/.test(auth) || auth.includes(PUBLISHABLE)) return null;
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null) as Obj | null;
  return u && typeof u.id === 'string' ? u.id : null;
}
async function mine(id: unknown, owner: string): Promise<Obj | null> {
  const qid = str(id, 40);
  if (!/^[0-9a-f-]{36}$/i.test(qid)) return null;
  return (await rows('crea_quotes?select=*&id=eq.' + qid + '&owner=eq.' + owner))[0] ?? null;
}

const PAY_KEYS: Record<string, string[]> = { wave: ['wave', 'wavePhone'], orange: ['orange'], mtn: ['mtn'], moov: ['moov'] };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);
  if (!SECRET) return json({ ok: false, code: 'config', message: 'Clé serveur absente.' }, 500);
  const b = await req.json().catch(() => ({})) as Obj;
  const action = String(b.action ?? '');

  /* ------------------------------------------------ her client, by the link */
  if (['view', 'sign', 'refuse', 'pay'].includes(action)) {
    const q = await byToken(b.token);
    if (!q) return json({ ok: false, code: 'not_found', message: 'Ce devis est introuvable.' }, 404);

    if (action === 'view') {
      if (q.status === 'envoye' && !expired(q)) {
        const up = await patchQuote(String(q.id), { status: 'vu', viewed_at: new Date().toISOString() }, '&status=eq.envoye');
        if (up) Object.assign(q, up);
      }
      return json({ ok: true, ...(await publicView(q)) });
    }

    if (action === 'sign') {
      if (expired(q)) return json({ ok: false, code: 'expired', message: 'Ce devis a expiré. Demandez-en un nouveau.' }, 409);
      if (!['envoye', 'vu'].includes(String(q.status))) return json({ ok: false, code: 'state', message: 'Ce devis est déjà signé.' }, 409);
      const name = str(b.name, 80);
      if (name.length < 2) return json({ ok: false, code: 'name', message: 'Écrivez votre nom.' }, 400);
      const sig = image(b.signature, 300_000);
      if (!sig || sig.type !== 'image/png') return json({ ok: false, code: 'signature', message: 'Signez dans le cadre.' }, 400);
      const at = new Date().toISOString();
      const copy = { ...pick(q, PUBLIC_QUOTE), signer_name: name, signed_at: at };
      const up = await patchQuote(String(q.id), { status: 'signe', signer_name: name, signature: String(b.signature), signed_at: at, signed_copy: copy }, '&status=in.(envoye,vu)');
      if (!up) return json({ ok: false, code: 'server', message: 'La signature n’a pas pu être enregistrée. Réessayez.' }, 500);
      return json({ ok: true, ...(await publicView(up)) });
    }

    if (action === 'refuse') {
      if (!['envoye', 'vu'].includes(String(q.status))) return json({ ok: false, code: 'state', message: 'Ce devis ne peut plus être refusé.' }, 409);
      const up = await patchQuote(String(q.id), { status: 'refuse', refused_at: new Date().toISOString() }, '&status=in.(envoye,vu)');
      return up ? json({ ok: true, ...(await publicView(up)) }) : json({ ok: false, code: 'server' }, 500);
    }

    // pay: the deposit once signed, the balance once asked; by a transfer to one of her numbers, its capture joined
    const kind = b.kind === 'solde' ? 'solde' : b.kind === 'acompte' ? 'acompte' : '';
    const method = str(b.method, 10);
    if (!kind) return json({ ok: false, code: 'kind' }, 400);
    const profile = await profileOf(q.owner);
    const pay = isObj(profile.pay) ? profile.pay as Obj : {};
    if (!PAY_KEYS[method] || !PAY_KEYS[method].some((k) => str(pay[k], 300))) return json({ ok: false, code: 'method', message: 'Ce moyen de paiement n’est pas proposé.' }, 400);
    const pays = await rows('crea_payments?select=kind,status&quote_id=eq.' + q.id);
    const busy = (k: string) => pays.some((p) => p.kind === k && (p.status === 'a_verifier' || p.status === 'paye'));
    let amount = 0;
    if (kind === 'acompte') {
      if (!q.signed_at) return json({ ok: false, code: 'state', message: 'Signez d’abord le devis.' }, 409);
      if (Number(q.deposit) <= 0 || q.deposit_paid_at || busy('acompte')) return json({ ok: false, code: 'state', message: 'L’acompte est déjà envoyé.' }, 409);
      amount = Number(q.deposit);
    } else {
      if (!q.balance_asked_at || q.balance_paid_at || busy('solde')) return json({ ok: false, code: 'state', message: 'Le solde n’est pas encore demandé.' }, 409);
      amount = Number(q.total) - (q.deposit_paid_at ? Number(q.deposit) : 0);
    }
    if (amount <= 0) return json({ ok: false, code: 'state', message: 'Rien à payer.' }, 409);
    const img = image(b.proof, 5_000_000);
    if (!img) return json({ ok: false, code: 'proof', message: 'Ajoutez la capture de votre transfert.' }, 400);
    const path = await saveProof(String(q.id), img);
    if (!path) return json({ ok: false, code: 'server', message: 'La capture n’a pas pu être envoyée. Réessayez.' }, 500);
    const ins = await rest('crea_payments', { method: 'POST', body: JSON.stringify({ quote_id: q.id, owner: q.owner, kind, method, amount, currency: q.currency, proof: path }) });
    if (!ins.ok) return json({ ok: false, code: 'server', message: 'Le paiement n’a pas pu être enregistré. Réessayez.' }, 500);
    return json({ ok: true, ...(await publicView(q)) });
  }

  /* ------------------------------------------------ her, logged in */
  const owner = await userOf(req);
  if (!owner) return json({ ok: false, code: 'login', message: 'Connectez-vous.' }, 401);

  if (action === 'send') {
    const q = await mine(b.quoteId, owner);
    if (!q) return json({ ok: false, code: 'not_found', message: 'Devis introuvable.' }, 404);
    if (['signe', 'acompte', 'solde'].includes(String(q.status))) return json({ ok: true, quote: q });
    if (!Array.isArray(q.lines) || !q.lines.length || Number(q.total) <= 0) return json({ ok: false, code: 'empty', message: 'Ajoutez au moins une prestation avec son prix.' }, 400);
    const patch: Obj = { sent_at: new Date().toISOString() };
    if (q.status === 'brouillon' || q.status === 'refuse' || q.status === 'expire') patch.status = 'envoye';
    if (typeof q.valid_until === 'string' && q.valid_until < today()) patch.valid_until = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const up = await patchQuote(String(q.id), patch);
    return up ? json({ ok: true, quote: up }) : json({ ok: false, code: 'server', message: 'Le devis n’a pas pu être envoyé.' }, 500);
  }

  if (action === 'ask_balance') {
    const q = await mine(b.quoteId, owner);
    if (!q) return json({ ok: false, code: 'not_found', message: 'Devis introuvable.' }, 404);
    const ready = q.signed_at && (q.deposit_paid_at || Number(q.deposit) === 0) && !q.balance_paid_at;
    if (!ready) return json({ ok: false, code: 'state', message: 'Le solde se demande une fois le devis signé et l’acompte reçu.' }, 409);
    const up = await patchQuote(String(q.id), { balance_asked_at: new Date().toISOString() });
    return up ? json({ ok: true, quote: up }) : json({ ok: false, code: 'server' }, 500);
  }

  if (action === 'proof') {
    const pid = str(b.paymentId, 40);
    const p = /^[0-9a-f-]{36}$/i.test(pid) ? (await rows('crea_payments?select=proof&id=eq.' + pid + '&owner=eq.' + owner))[0] : undefined;
    const path = p && typeof p.proof === 'string' ? p.proof : '';
    if (!/^crea\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(path)) return json({ ok: false, code: 'not_found', message: 'La capture est introuvable.' }, 404);
    const r = await fetch(SUPABASE_URL + '/storage/v1/object/sign/' + PROOFS + '/' + path, { method: 'POST', headers: H(), body: JSON.stringify({ expiresIn: 600 }) });
    const j = r.ok ? await r.json().catch(() => ({})) as Obj : {};
    const u = typeof j.signedURL === 'string' ? j.signedURL : typeof j.signedUrl === 'string' ? j.signedUrl : '';
    return u ? json({ ok: true, url: /^https:\/\//.test(u) ? u : SUPABASE_URL + '/storage/v1' + u }) : json({ ok: false, code: 'server' }, 500);
  }

  if (action === 'record') {
    const q = await mine(b.quoteId, owner);
    if (!q) return json({ ok: false, code: 'not_found', message: 'Devis introuvable.' }, 404);
    const kind = b.kind === 'solde' ? 'solde' : 'acompte';
    const method = b.method === 'virement' ? 'virement' : 'especes';
    if (!q.signed_at) return json({ ok: false, code: 'state', message: 'Le devis n’est pas encore signé.' }, 409);
    const at = new Date().toISOString();
    let amount = 0, patch: Obj = {};
    if (kind === 'acompte') {
      if (q.deposit_paid_at || Number(q.deposit) <= 0) return json({ ok: false, code: 'state', message: 'L’acompte est déjà enregistré.' }, 409);
      amount = Number(q.deposit); patch = { deposit_paid_at: at, status: 'acompte' };
    } else {
      if (q.balance_paid_at) return json({ ok: false, code: 'state', message: 'Le solde est déjà enregistré.' }, 409);
      amount = Number(q.total) - (q.deposit_paid_at ? Number(q.deposit) : 0); patch = { balance_paid_at: at, status: 'solde' };
    }
    if (amount <= 0) return json({ ok: false, code: 'state', message: 'Rien à enregistrer.' }, 409);
    const ins = await rest('crea_payments', { method: 'POST', body: JSON.stringify({ quote_id: q.id, owner, kind, method, amount, currency: q.currency, status: 'paye', verified_at: at }) });
    if (!ins.ok) return json({ ok: false, code: 'server', message: 'Le paiement n’a pas pu être enregistré.' }, 500);
    const up = await patchQuote(String(q.id), patch);
    return up ? json({ ok: true, quote: up }) : json({ ok: false, code: 'server' }, 500);
  }

  return json({ ok: false, code: 'action' }, 400);
});
