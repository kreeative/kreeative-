// Atlas — Jehre's admin space (jehre.com/atlas/). One door for everything it reads and does, checked on every call:
//   1. a Jehre session (the caller's own token);
//   2. an e-mail listed in public.jehre_admins, with its role;
//   3. a code received by e-mail less than 12 hours ago (the token says how she signed in: amr « otp »).
// Roles: fondatrice (everything, the admins too) · admin (accounts, plans, stores, suspensions) · support (see, send a
// password link) · lecture (see). Every change is written in public.atlas_log. The tables are reached with the service
// key only (they have no policy): nothing here is open to a browser.
//
//   { action: 'me' }                                → { role, email }
//   { action: 'accounts' }                          → every account (team: a member of Atlas, kept out of the figures), its
//                                                     stores (promo: still in its free month), its purchases, suspended or not
//   { action: 'suspend', userId, on }               → admin+ · the account cannot sign in; its stores go offline (back with it)
//   { action: 'plan', storeId, plan, endOffer? }    → admin+ · nothing charged by Stripe; endOffer ends the free month too
//   { action: 'installed', purchaseId, done }       → admin+ · the installation by the team is done (or not)
//   { action: 'interac', userId, model, amount, storeId? } → admin+ · a model paid by Interac (in $ CA): written like a card
//                                                     purchase (the model opens, and the first month comes with it)
//   { action: 'referrals' }                         → support+ · every referral (sponsor → friend), its step and credit
//   { action: 'referral_add', referrerEmail, friendEmail } → admin+ · a referral by hand (her 30 days from her account)
//   { action: 'referral_bought', id, model, currency } → admin+ · her model paid outside the card: the credit in 14 days
//   { action: 'referral_note', id, note } / { action: 'referral_cancel', id, reason } → admin+
//   { action: 'reset', email }                      → support+ · the « choose a new password » e-mail
//   { action: 'mirror', userId }                    → support+ · a one-time sign-in to see her dashboard as she does
//                                                     (canEdit: admin+, still off until switched on in the mirror tab)
//   { action: 'admins' } / { action: 'admin_set', email, role | null } → list (all) / change (fondatrice)
//   { action: 'log' }                               → the last 300 actions
//   { action: 'live' }                              → who is on jehre.com now, today, this week
//   { action: 'mail_list', after? } / { action: 'mail_get', id } → support+ · the mail received on @jehre.com (Resend)
//   { action: 'mail_send', from, to, subject, text, html, inReplyTo? } → support+ · from bonjour@ or contact@jehre.com
//   { action: 'templates' }                         → the designers' templates waiting for review (then the last reviewed):
//                                                     designer, price, demo, test, captures and .zip (signed links, 1 hour)
//   { action: 'template_review', id, ok, reason? }  → admin+ · « Valider » (ok) / « Refuser » (a sentence, required)
//   { action: 'payouts' }                           → the designers' payout requests (open first), with their balance
//   { action: 'payout_paid', id, reference? }       → admin+ · the transfer is done by hand: « Payé »
//   { action: 'payout_cancel', id, reason }         → admin+ · refused (a sentence): the amount is available again

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const CODE_HOURS = 12;
const ROLES = ['fondatrice', 'admin', 'support', 'lecture'] as const;
type Role = typeof ROLES[number];
const RANK: Record<Role, number> = { fondatrice: 4, admin: 3, support: 2, lecture: 1 };
const PLANS = ['gratuit', 'essentiel', 'croissance', 'pro', 'business', 'entreprise'];
// the mail of @jehre.com: received by Resend (read with a full-access key), sent with the sending key
const RESEND_SEND = Deno.env.get('RESEND_API_KEY') ?? '';
const RESEND_READ = Deno.env.get('RESEND_FULL_KEY') || RESEND_SEND;
const resend = (key: string, path: string, init: RequestInit = {}) => fetch('https://api.resend.com' + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
const SENDERS: Record<string, string> = { bonjour: 'Jehre <bonjour@jehre.com>', contact: 'Jehre <contact@jehre.com>' };
const MAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const MODELS = ['seve', 'soyeuse', 'michou', 'anse', 'regard', 'vernie', 'minuit', 'option-produits'];

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const UUID = /^[0-9a-f-]{36}$/i;

const svc = (path: string, init: RequestInit = {}) => fetch(URL_ + path, { ...init, headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
async function rows<T = Obj>(path: string): Promise<T[]> { const r = await svc('/rest/v1/' + path); return r.ok ? (await r.json()) as T[] : []; }
async function log(actor: string, action: string, target: string, detail: Obj = {}) {
  await svc('/rest/v1/atlas_log', { method: 'POST', body: JSON.stringify({ actor, action, target, detail }) });
}
/** Every account (the admin API lists them 1000 at a time). */
async function users(): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let page = 1; page < 50; page++) {
    const r = await svc(`/auth/v1/admin/users?page=${page}&per_page=1000`);
    if (!r.ok) break;
    const j = await r.json() as { users?: Obj[] };
    const list = j.users ?? [];
    out.push(...list);
    if (list.length < 1000) break;
  }
  return out;
}
const jwtPart = (t: string): Obj => { try { return JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ ok: false, code: 'login', message: 'Connectez-vous.' }, 401);
  // 1. who is calling (the auth server checks the token)
  const ur = await fetch(URL_ + '/auth/v1/user', { headers: { apikey: ANON || SERVICE, Authorization: 'Bearer ' + token } });
  if (!ur.ok) return json({ ok: false, code: 'login', message: 'Connectez-vous.' }, 401);
  const me = await ur.json() as { id: string; email?: string };
  const email = String(me.email ?? '').toLowerCase();
  // 2. an admin, with a role
  const adm = (await rows<{ role: Role }>('jehre_admins?select=role&email=eq.' + encodeURIComponent(email)))[0];
  if (!adm) return json({ ok: false, code: 'denied', message: 'Cet espace est réservé à l’équipe Jehre.' }, 403);
  const role = adm.role;
  // 3. a code received by e-mail less than 12 hours ago
  const amr = (jwtPart(token).amr as { method?: string; timestamp?: number }[] | undefined) ?? [];
  const otp = amr.filter((a) => a.method === 'otp' || a.method === 'magiclink').map((a) => Number(a.timestamp) || 0);
  if (!otp.length || Date.now() / 1000 - Math.max(...otp) > CODE_HOURS * 3600) return json({ ok: false, code: 'code', message: 'Confirmez avec le code reçu par e-mail.', email }, 403);

  let b: Obj = {};
  try { b = await req.json(); } catch { /* empty */ }
  const action = str(b.action, 40);
  const need = (r: Role) => RANK[role] >= RANK[r];
  const no = () => json({ ok: false, code: 'role', message: 'Votre rôle ne permet pas cette action.' }, 403);

  if (action === 'me') return json({ ok: true, role, email });

  if (action === 'accounts') {
    const [us, stores, buys, susp, profs, team] = await Promise.all([
      users(),
      rows('stores?select=id,owner,slug,published,plan,plan_until,plan_promo,created_at,custom_domain,fiche->store->>name&order=created_at.desc&limit=5000'),
      rows('model_purchases?select=id,user_id,store_id,model,amount,currency,session_id,created_at,install,installed_at,shop_name&order=created_at.desc&limit=5000'),
      rows<{ user_id: string }>('atlas_suspended?select=user_id'),
      rows<{ id: string; first_name: string | null; phone: string | null; source: string | null }>('profiles?select=id,first_name,phone,source&limit=10000'),
      rows<{ email: string }>('jehre_admins?select=email'),
    ]);
    const crew = new Set(team.map((t) => String(t.email).toLowerCase()));
    // a store is « offered » only while its free month runs: billing writes « essai-fini » / « lancement-fini » once she
    // pays, and « …-coupe » when the month ended without a card
    const now = Date.now();
    const inOffer = (s: Obj) => /^(lancement|essai)$/.test(String(s.plan_promo ?? '')) && (!s.plan_until || Date.parse(String(s.plan_until)) > now);
    const prof = new Map(profs.map((p) => [p.id, p]));
    const off = new Set(susp.map((s) => s.user_id));
    const accounts = us.map((u) => {
      const meta = isObj(u.user_metadata) ? u.user_metadata : {};
      return {
        id: u.id, email: u.email, team: crew.has(String(u.email ?? '').toLowerCase()), firstName: str(prof.get(String(u.id))?.first_name ?? meta.first_name, 60), phone: prof.get(String(u.id))?.phone ?? '', source: prof.get(String(u.id))?.source ?? '', createdAt: u.created_at, lastSignIn: u.last_sign_in_at, verified: !!u.email_confirmed_at,
        suspended: off.has(String(u.id)) || (typeof u.banned_until === 'string' && Date.parse(u.banned_until) > Date.now()),
        stores: stores.filter((s) => s.owner === u.id).map((s) => ({ id: s.id, slug: s.slug, createdAt: s.created_at, name: s.name || s.slug, published: !!s.published, plan: s.plan || 'gratuit', promo: inOffer(s), until: inOffer(s) ? s.plan_until : null, domain: s.custom_domain })),
        purchases: buys.filter((p) => p.user_id === u.id).map((p) => ({ id: p.id, storeId: p.store_id ?? null, shop: str(p.shop_name, 60), model: p.model, amount: p.amount, currency: p.currency || 'xof', method: String(p.session_id ?? '').startsWith('interac:') ? 'interac' : 'carte', at: p.created_at, install: !!p.install, installedAt: p.installed_at ?? null })),
      };
    });
    return json({ ok: true, accounts });
  }

  if (action === 'suspend') {
    if (!need('admin')) return no();
    const id = str(b.userId, 40), on = b.on === true;
    if (!UUID.test(id) || id === me.id) return json({ ok: false, message: 'Ce compte ne peut pas être suspendu ici.' }, 400);
    const ur2 = await svc('/auth/v1/admin/users/' + id);
    if (!ur2.ok) return json({ ok: false, message: 'Compte introuvable.' }, 404);
    const target = await ur2.json() as { email?: string };
    const tAdmin = (await rows<{ role: Role }>('jehre_admins?select=role&email=eq.' + encodeURIComponent(String(target.email ?? '').toLowerCase())))[0];
    if (tAdmin && RANK[tAdmin.role] >= RANK[role]) return no();
    if (on) {
      const live = await rows<{ id: string }>('stores?select=id&published=is.true&owner=eq.' + id);
      const r = await svc('/auth/v1/admin/users/' + id, { method: 'PUT', body: JSON.stringify({ ban_duration: '876000h' }) });
      if (!r.ok) return json({ ok: false, message: 'Le compte n’a pas pu être suspendu.' }, 500);
      if (live.length) await svc('/rest/v1/stores?owner=eq.' + id + '&published=is.true', { method: 'PATCH', body: JSON.stringify({ published: false }) });
      await svc('/rest/v1/atlas_suspended', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: id, stores: live.map((s) => s.id), by: email }) });
      await log(email, 'suspendre', String(target.email ?? id), { stores: live.length });
    } else {
      const s = (await rows<{ stores: string[] }>('atlas_suspended?select=stores&user_id=eq.' + id))[0];
      const r = await svc('/auth/v1/admin/users/' + id, { method: 'PUT', body: JSON.stringify({ ban_duration: 'none' }) });
      if (!r.ok) return json({ ok: false, message: 'Le compte n’a pas pu être réactivé.' }, 500);
      if (s && s.stores.length) await svc('/rest/v1/stores?id=in.(' + s.stores.filter((x) => UUID.test(x)).join(',') + ')', { method: 'PATCH', body: JSON.stringify({ published: true }) });
      await svc('/rest/v1/atlas_suspended?user_id=eq.' + id, { method: 'DELETE' });
      await log(email, 'réactiver', String(target.email ?? id), { stores: s?.stores.length ?? 0 });
    }
    return json({ ok: true });
  }

  if (action === 'interac') {
    if (!need('admin')) return no();
    const id = str(b.userId, 40), model = str(b.model, 20).toLowerCase();
    const cents = Math.round(Number(b.amount) * 100);
    if (!UUID.test(id)) return json({ ok: false, message: 'Compte introuvable.' }, 400);
    if (!MODELS.includes(model)) return json({ ok: false, message: 'Choisissez un modèle.' }, 400);
    if (!(cents >= 100 && cents <= 500000)) return json({ ok: false, message: 'Le montant reçu, en dollars canadiens (par exemple 59,99).' }, 400);
    const ur2 = await svc('/auth/v1/admin/users/' + id);
    if (!ur2.ok) return json({ ok: false, message: 'Compte introuvable.' }, 404);
    const target = await ur2.json() as { email?: string };
    const mine = await rows<{ id: string; slug: string; name: string }>('stores?select=id,slug,fiche->store->>name&owner=eq.' + id + '&order=created_at.asc');
    const want = str(b.storeId, 40);
    const st = mine.find((x) => x.id === want) ?? mine[0] ?? null;
    if (model === 'option-produits' && !st) return json({ ok: false, message: 'L’option se prend pour une boutique : ce compte n’en a pas.' }, 400);
    const r = await svc('/rest/v1/model_purchases', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      session_id: 'interac:' + crypto.randomUUID(), user_id: id, store_id: st ? st.id : null, model, amount: cents, currency: 'cad',
      email: str(target.email, 120), shop_name: st ? str(st.name || st.slug, 60) : '', install: model === 'anse'
    }) });
    if (!r.ok) return json({ ok: false, message: 'Le paiement n’a pas pu être enregistré. Réessayez.' }, 500);
    await log(email, 'paiement Interac', String(target.email ?? id), { modèle: model, montant: (cents / 100).toFixed(2) + ' $ CA', boutique: st ? st.slug : '' });
    // parrainage: her model bought within her 30 days → her sponsor's credit in 14 days
    if (model !== 'option-produits') await svc('/rest/v1/referrals?friend=eq.' + id + '&status=eq.inscrite&expires_at=gt.' + encodeURIComponent(new Date().toISOString()), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      status: 'achete', model, currency: 'cad', paid: cents, session_id: 'atlas:interac', bought_at: new Date().toISOString(), credit_due_at: new Date(Date.now() + 14 * 864e5).toISOString() }) });
    return json({ ok: true });
  }

  if (action === 'mail_list') {
    if (!need('support')) return no();
    const after = str(b.after, 80);
    const r = await resend(RESEND_READ, '/emails/receiving?limit=50' + (after ? '&after=' + encodeURIComponent(after) : ''));
    if (!r.ok) return json({ ok: false, message: 'Les courriels n’ont pas pu être lus. Réessayez dans un instant.' }, 502);
    const j = await r.json() as { data?: Obj[]; has_more?: boolean };
    const list = (j.data ?? []).map((m) => ({ id: str(m.id, 80), from: str(m.from, 300), to: (Array.isArray(m.to) ? m.to : [m.to]).map((x) => str(x, 200)).filter(Boolean), subject: str(m.subject, 300), at: str(m.created_at, 40) }));
    const ids = list.map((m) => m.id).filter((x) => /^[\w-]+$/.test(x));
    const read = ids.length ? new Set((await rows<{ id: string }>('atlas_mail_read?select=id&id=in.(' + ids.join(',') + ')')).map((x) => x.id)) : new Set<string>();
    return json({ ok: true, mails: list.map((m) => ({ ...m, read: read.has(m.id) })), more: j.has_more === true });
  }

  if (action === 'mail_get') {
    if (!need('support')) return no();
    const id = str(b.id, 80);
    if (!/^[\w-]+$/.test(id)) return json({ ok: false, message: 'Courriel introuvable.' }, 400);
    const r = await resend(RESEND_READ, '/emails/receiving/' + id);
    if (!r.ok) return json({ ok: false, message: 'Ce courriel n’a pas pu être ouvert.' }, 502);
    const m = await r.json() as Obj;
    const a = await resend(RESEND_READ, '/emails/receiving/' + id + '/attachments');
    const files = a.ok ? (((await a.json()) as { data?: Obj[] }).data ?? []).map((x) => ({ name: str(x.filename, 200) || 'pièce jointe', url: str(x.download_url, 2000), size: Number(x.size) || 0 })).filter((x) => x.url) : [];
    await svc('/rest/v1/atlas_mail_read', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ id, by: email }) });
    const hd = isObj(m.headers) ? m.headers as Obj : {};
    return json({ ok: true, mail: {
      id, from: str(m.from, 300), to: (Array.isArray(m.to) ? m.to : [m.to]).map((x) => str(x, 200)).filter(Boolean), cc: (Array.isArray(m.cc) ? m.cc : []).map((x) => str(x, 200)).filter(Boolean),
      replyTo: (Array.isArray(m.reply_to) ? m.reply_to : [m.reply_to]).map((x) => str(x, 200)).filter(Boolean), subject: str(m.subject, 300), at: str(m.created_at, 40),
      text: typeof m.text === 'string' ? m.text.slice(0, 200000) : '', html: typeof m.html === 'string' ? m.html.slice(0, 500000) : '',
      messageId: str(m.message_id, 300) || str(hd['message-id'], 300), files,
    } });
  }

  if (action === 'mail_send') {
    if (!need('support')) return no();
    const from = SENDERS[str(b.from, 20)];
    const to = str(b.to, 200).replace(/^.*<([^<>]+)>\s*$/, '$1').trim().toLowerCase();
    const subject = str(b.subject, 300), text = typeof b.text === 'string' ? b.text.slice(0, 50000) : '', html = typeof b.html === 'string' ? b.html.slice(0, 200000) : '';
    if (!from) return json({ ok: false, message: 'Choisissez bonjour@ ou contact@jehre.com.' }, 400);
    if (!MAIL_RE.test(to)) return json({ ok: false, message: 'L’adresse du destinataire n’est pas valide.' }, 400);
    if (!subject || !text.trim()) return json({ ok: false, message: 'Un objet et un message.' }, 400);
    const ref = str(b.inReplyTo, 300);
    const r = await resend(RESEND_SEND, '/emails', { method: 'POST', body: JSON.stringify({
      from, to: [to], subject, text, ...(html ? { html } : {}), reply_to: [from.replace(/^.*<|>$/g, '')],
      ...(ref ? { headers: { 'In-Reply-To': ref, References: ref } } : {}),
    }) });
    if (!r.ok) return json({ ok: false, message: 'Le courriel n’est pas parti. Réessayez.' }, 502);
    await log(email, 'courriel envoyé', to, { de: from.replace(/^.*<|>$/g, ''), objet: subject });
    return json({ ok: true });
  }

  if (action === 'plan') {
    if (!need('admin')) return no();
    const id = str(b.storeId, 40), plan = str(b.plan, 20);
    if (!UUID.test(id) || !PLANS.includes(plan)) return json({ ok: false, message: 'Formule inconnue.' }, 400);
    const st = (await rows<{ slug: string; plan: string; plan_promo: string | null }>('stores?select=slug,plan,plan_promo&id=eq.' + id))[0];
    if (!st) return json({ ok: false, message: 'Boutique introuvable.' }, 404);
    // ending the free month: the same mark billing writes when she pays (« essai-fini »), so nothing takes it back
    const end = b.endOffer === true && /^(lancement|essai)$/.test(String(st.plan_promo ?? ''));
    const r = await svc('/rest/v1/stores?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ plan, ...(end ? { plan_promo: st.plan_promo + '-fini', plan_until: null } : {}) }) });
    if (!r.ok) return json({ ok: false, message: 'La formule n’a pas pu être changée.' }, 500);
    await log(email, 'formule', st.slug, { avant: st.plan, après: plan, ...(end ? { 'mois offert': 'terminé' } : {}) });
    return json({ ok: true });
  }

  if (action === 'installed') {
    if (!need('admin')) return no();
    const id = str(b.purchaseId, 40), done = b.done !== false;
    if (!UUID.test(id)) return json({ ok: false, message: 'Achat introuvable.' }, 400);
    const p = (await rows<{ model: string; email: string | null; shop_name: string | null; install: boolean }>('model_purchases?select=model,email,shop_name,install&id=eq.' + id))[0];
    if (!p || !p.install) return json({ ok: false, message: 'Cet achat n’a pas d’installation.' }, 404);
    const r = await svc('/rest/v1/model_purchases?id=eq.' + id, { method: 'PATCH', body: JSON.stringify({ installed_at: done ? new Date().toISOString() : null }) });
    if (!r.ok) return json({ ok: false, message: 'L’installation n’a pas pu être notée. Réessayez.' }, 500);
    await log(email, done ? 'installation faite' : 'installation à refaire', String(p.email ?? ''), { modèle: p.model, boutique: str(p.shop_name, 60) });
    return json({ ok: true });
  }

  if (action === 'reset') {
    if (!need('support')) return no();
    const to = str(b.email, 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ ok: false, message: 'Adresse invalide.' }, 400);
    const r = await fetch(URL_ + '/auth/v1/recover?redirect_to=' + encodeURIComponent('https://jehre.com/compte/'), { method: 'POST', headers: { apikey: ANON || SERVICE, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: to }) });
    if (!r.ok) return json({ ok: false, message: 'Le lien n’a pas pu être envoyé. Réessayez dans une minute.' }, 500);
    await log(email, 'lien mot de passe', to);
    return json({ ok: true });
  }

  // The mirror: her dashboard exactly as she sees it, opened in a tab of its own (app-react/src/lib/mirror.ts). The answer
  // is a one-time sign-in for her account (a magic link's token, never e-mailed); the tab keeps that session apart from
  // the admin's own and lets nothing be written unless `canEdit` (admin+) and the admin switched editing on there.
  // An account of the Atlas team is never mirrored: its session would open Atlas with that member's role.
  if (action === 'mirror') {
    if (!need('support')) return no();
    const uid = str(b.userId, 40);
    if (!UUID.test(uid)) return json({ ok: false, message: 'Compte inconnu.' }, 400);
    const ur2 = await svc('/auth/v1/admin/users/' + uid);
    if (!ur2.ok) return json({ ok: false, message: 'Compte introuvable.' }, 404);
    const target = await ur2.json() as Obj;
    const to = String(target.email ?? '').toLowerCase();
    if (!to) return json({ ok: false, message: 'Ce compte n’a pas d’adresse e-mail : il ne peut pas être ouvert ici.' }, 409);
    if (to === email) return json({ ok: false, message: 'C’est votre propre compte.' }, 400);
    if ((await rows('jehre_admins?select=email&email=eq.' + encodeURIComponent(to))).length) return json({ ok: false, message: 'Un compte de l’équipe Atlas ne s’ouvre pas en miroir.' }, 403);
    if (target.banned_until && Date.parse(String(target.banned_until)) > Date.now()) return json({ ok: false, message: 'Ce compte est suspendu : réactivez-le pour l’ouvrir.' }, 409);
    const gl = await svc('/auth/v1/admin/generate_link', { method: 'POST', body: JSON.stringify({ type: 'magiclink', email: to }) });
    const g = gl.ok ? await gl.json() as Obj : null;
    const tokenHash = String((g && (g.hashed_token ?? (isObj(g.properties) ? g.properties.hashed_token : ''))) || '');
    if (!tokenHash) return json({ ok: false, message: 'Le compte n’a pas pu s’ouvrir. Réessayez.' }, 500);
    const canEdit = need('admin');
    await log(email, 'miroir', to, { userId: uid, canEdit });
    const meta = isObj(target.user_metadata) ? target.user_metadata : {};
    return json({ ok: true, tokenHash, email: to, name: str(meta.first_name, 40), canEdit });
  }

  if (action === 'admins') return json({ ok: true, admins: await rows('jehre_admins?select=email,role,added_by,added_at&order=added_at.asc') });

  if (action === 'admin_set') {
    if (!need('fondatrice')) return no();
    const who = str(b.email, 200).toLowerCase(), r0 = b.role === null ? null : str(b.role, 20) as Role;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(who)) return json({ ok: false, message: 'Adresse invalide.' }, 400);
    if (r0 !== null && !ROLES.includes(r0)) return json({ ok: false, message: 'Rôle inconnu.' }, 400);
    if (who === email) return json({ ok: false, message: 'Vous ne pouvez pas changer votre propre rôle.' }, 400);
    if (r0 === 'fondatrice') return json({ ok: false, message: 'Il n’y a qu’une fondatrice.' }, 400);
    if ((await rows<{ role: Role }>('jehre_admins?select=role&email=eq.' + encodeURIComponent(who)))[0]?.role === 'fondatrice') return json({ ok: false, message: 'Le rôle de la fondatrice ne se change pas.' }, 400);
    if (r0 === null) {
      await svc('/rest/v1/jehre_admins?email=eq.' + encodeURIComponent(who), { method: 'DELETE' });
      await log(email, 'retirer un administrateur', who);
    } else {
      await svc('/rest/v1/jehre_admins', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ email: who, role: r0, added_by: email }) });
      await log(email, 'administrateur', who, { role: r0 });
    }
    return json({ ok: true });
  }

  /* ---------------------------------------------------------------- parrainage */
  if (action === 'referrals') {
    const [refs, us, profs, stores] = await Promise.all([
      rows('referrals?select=*&order=created_at.desc&limit=2000'),
      users(),
      rows<{ id: string; first_name: string | null }>('profiles?select=id,first_name&limit=10000'),
      rows<{ owner: string; name: string | null; slug: string }>('stores?select=owner,slug,fiche->store->>name&order=created_at.asc&limit=5000'),
    ]);
    const mail = new Map(us.map((u) => [String(u.id), String(u.email ?? '')]));
    const first = new Map(profs.map((p) => [p.id, p.first_name ?? '']));
    const shop = new Map<string, string>();
    stores.forEach((s2) => { if (!shop.has(s2.owner)) shop.set(s2.owner, s2.name || s2.slug); });
    const now = Date.now();
    return json({ ok: true, referrals: refs.map((r) => ({
      id: r.id, source: r.source, createdAt: r.created_at, expiresAt: r.expires_at,
      status: r.status === 'inscrite' && Date.parse(String(r.expires_at)) <= now ? 'expiree' : r.status,
      referrer: { id: r.referrer, email: mail.get(String(r.referrer)) ?? '', name: shop.get(String(r.referrer)) || first.get(String(r.referrer)) || '' },
      friend: { id: r.friend, email: mail.get(String(r.friend)) ?? '', firstName: first.get(String(r.friend)) || '' },
      model: r.model, currency: r.currency, paid: r.paid, boughtAt: r.bought_at, creditDueAt: r.credit_due_at, creditAmount: r.credit_amount,
      creditCurrency: r.credit_currency, creditedAt: r.credited_at, creditNote: r.credit_note, cancelReason: r.cancel_reason,
    })) });
  }

  if (action === 'referral_add') {
    if (!need('admin')) return no();
    const a = str(b.referrerEmail, 160).toLowerCase(), f = str(b.friendEmail, 160).toLowerCase();
    if (!MAIL_RE.test(a) || !MAIL_RE.test(f)) return json({ ok: false, message: 'Deux adresses e-mail : la marraine et son amie.' }, 400);
    if (a === f) return json({ ok: false, message: 'La marraine et son amie sont la même personne.' }, 400);
    const us = await users();
    const ra = us.find((u) => String(u.email ?? '').toLowerCase() === a), rf = us.find((u) => String(u.email ?? '').toLowerCase() === f);
    if (!ra) return json({ ok: false, message: 'Aucun compte Jehre à l’adresse de la marraine.' }, 404);
    if (!rf) return json({ ok: false, message: 'Aucun compte Jehre à l’adresse de son amie.' }, 404);
    if ((await rows('referrals?select=id&friend=eq.' + rf.id)).length) return json({ ok: false, message: 'Cette amie a déjà une marraine.' }, 400);
    const bought = (await rows<{ id: string }>('model_purchases?select=id&amount=gt.0&model=neq.option-produits&user_id=eq.' + rf.id)).length > 0;
    const made = Date.parse(String(rf.created_at)) || Date.now();
    const r = await svc('/rest/v1/referrals', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      referrer: ra.id, friend: rf.id, source: 'atlas', expires_at: new Date(made + 30 * 864e5).toISOString(),
    }) });
    if (!r.ok) return json({ ok: false, message: 'Le parrainage n’a pas pu être ajouté.' }, 500);
    await log(email, 'parrainage ajouté', f, { marraine: a });
    return json({ ok: true, alreadyBought: bought });
  }

  if (action === 'referral_bought' || action === 'referral_note' || action === 'referral_cancel') {
    if (!need('admin')) return no();
    const id = str(b.id, 40);
    if (!UUID.test(id)) return json({ ok: false, message: 'Parrainage introuvable.' }, 400);
    const r0 = (await rows('referrals?select=*&id=eq.' + id))[0];
    if (!r0) return json({ ok: false, message: 'Parrainage introuvable.' }, 404);
    let patch: Obj;
    if (action === 'referral_bought') {
      const model = str(b.model, 20).toLowerCase(), currency = b.currency === 'cad' ? 'cad' : 'xof';
      if (!MODELS.includes(model) || model === 'option-produits') return json({ ok: false, message: 'Choisissez le modèle acheté.' }, 400);
      if (r0.status !== 'inscrite') return json({ ok: false, message: 'Ce parrainage n’attend plus d’achat.' }, 400);
      patch = { status: 'achete', model, currency, session_id: 'atlas:hors-carte', bought_at: new Date().toISOString(), credit_due_at: new Date(Date.now() + 14 * 864e5).toISOString() };
    } else if (action === 'referral_note') {
      patch = { credit_note: str(b.note, 300) || null };
    } else {
      if (r0.status === 'credite') return json({ ok: false, message: 'Le crédit est déjà ajouté : il ne s’annule pas ici.' }, 400);
      patch = { status: 'annulee', cancel_reason: str(b.reason, 300) || 'Annulé dans Atlas' };
    }
    const r = await svc('/rest/v1/referrals?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
    if (!r.ok) return json({ ok: false, message: 'La modification n’a pas pu être enregistrée.' }, 500);
    await log(email, action === 'referral_bought' ? 'parrainage : modèle payé hors carte' : action === 'referral_note' ? 'parrainage : note' : 'parrainage annulé', id, patch);
    return json({ ok: true });
  }

  /* ---------------------------------------------------------------- les templates des designers (la galerie) */
  // Nothing of a template is public before it is validated: its files are in a private bucket, read here with the
  // service key (links signed for one hour). The rules of a template (price, owner, status) are held by the database
  // (migration 20261212100000_jeere_designers.sql); only this function may validate or refuse.
  if (action === 'templates') {
    const [waiting, reviewed] = await Promise.all([
      rows('designer_templates?select=*&status=eq.en_attente&order=submitted_at.asc&limit=200'),
      rows('designer_templates?select=*&status=in.(valide,refuse)&order=reviewed_at.desc&limit=60'),
    ]);
    const all = [...waiting, ...reviewed];
    const ids = Array.from(new Set(all.map((t) => String(t.designer_id)))).filter((x) => UUID.test(x));
    const people = ids.length ? await rows<Obj>('designers?select=id,public_name,country,portfolio,bio&id=in.(' + ids.join(',') + ')') : [];
    const mail = new Map<string, string>();
    await Promise.all(ids.map(async (id) => { const r = await svc('/auth/v1/admin/users/' + id); if (r.ok) mail.set(id, String(((await r.json()) as Obj).email ?? '')); }));
    const paths = all.flatMap((t) => [...(Array.isArray(t.shots) ? t.shots as string[] : []), ...(t.files_path ? [String(t.files_path)] : [])]);
    const signed = new Map<string, string>();
    if (paths.length) {
      const r = await svc('/storage/v1/object/sign/designer-files', { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths }) });
      if (r.ok) for (const x of (await r.json()) as { path?: string; signedURL?: string }[]) if (x.path && x.signedURL) signed.set(x.path, URL_ + '/storage/v1' + x.signedURL);
    }
    const who = new Map(people.map((d) => [String(d.id), d]));
    return json({ ok: true, templates: all.map((t) => {
      const d = who.get(String(t.designer_id)) ?? {};
      return {
        id: t.id, name: t.name, trade: t.trade, kind: t.kind, price: t.price, demoUrl: t.demo_url, pages: t.pages ?? [], status: t.status,
        refusalReason: t.refusal_reason, test: t.test_result ?? null, testedAt: t.tested_at, submittedAt: t.submitted_at, reviewedAt: t.reviewed_at, reviewedBy: t.reviewed_by,
        shots: (Array.isArray(t.shots) ? t.shots as string[] : []).map((p) => signed.get(p)).filter(Boolean), files: t.files_path ? signed.get(String(t.files_path)) ?? null : null,
        designer: { id: t.designer_id, name: str(d.public_name, 60), country: str(d.country, 60), portfolio: str(d.portfolio, 300), bio: str(d.bio, 280), email: mail.get(String(t.designer_id)) ?? '' },
      };
    }) });
  }

  if (action === 'template_review') {
    if (!need('admin')) return no();
    const id = str(b.id, 40), ok = b.ok === true, reason = str(b.reason, 300);
    if (!UUID.test(id)) return json({ ok: false, message: 'Template introuvable.' }, 400);
    if (!ok && reason.length < 3) return json({ ok: false, message: 'Écrivez en une phrase pourquoi il est refusé.' }, 400);
    const t = (await rows<{ name: string; status: string }>('designer_templates?select=name,status&id=eq.' + id))[0];
    if (!t) return json({ ok: false, message: 'Template introuvable.' }, 404);
    if (t.status !== 'en_attente') return json({ ok: false, message: 'Ce template n’attend plus de validation.' }, 409);
    // only a template still waiting changes (two admins at once: the second one is told)
    const r = await svc('/rest/v1/designer_templates?id=eq.' + id + '&status=eq.en_attente', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
      status: ok ? 'valide' : 'refuse', refusal_reason: ok ? null : reason, reviewed_at: new Date().toISOString(), reviewed_by: email }) });
    if (!r.ok) return json({ ok: false, message: 'La décision n’a pas pu être enregistrée. Réessayez.' }, 500);
    if (!((await r.json()) as Obj[]).length) return json({ ok: false, message: 'Ce template n’attend plus de validation.' }, 409);
    await log(email, ok ? 'template validé' : 'template refusé', t.name, ok ? {} : { motif: reason });
    return json({ ok: true });
  }

  /* ---------------------------------------------------------------- the designers' payouts (paid by hand) */
  if (action === 'payouts') {
    const list = await rows<Obj>('designer_payouts?select=*&order=requested_at.desc&limit=300');
    const ids = Array.from(new Set(list.map((p) => String(p.designer_id)))).filter((x) => UUID.test(x));
    const people = ids.length ? await rows<Obj>('designers?select=id,public_name,handle&id=in.(' + ids.join(',') + ')') : [];
    const mail = new Map<string, string>();
    await Promise.all(ids.map(async (id) => { const r = await svc('/auth/v1/admin/users/' + id); if (r.ok) mail.set(id, String(((await r.json()) as Obj).email ?? '')); }));
    const who = new Map(people.map((d) => [String(d.id), d]));
    const open = list.filter((p) => p.status === 'demande'), done = list.filter((p) => p.status !== 'demande');
    return json({ ok: true, payouts: [...open, ...done].map((p) => ({
      id: p.id, amount: p.amount, method: p.method, account: p.account, status: p.status, requestedAt: p.requested_at, paidAt: p.paid_at, paidBy: p.paid_by, reference: p.reference, cancelReason: p.cancel_reason,
      designer: { id: p.designer_id, name: str(who.get(String(p.designer_id))?.public_name, 60), handle: str(who.get(String(p.designer_id))?.handle, 40), email: mail.get(String(p.designer_id)) ?? '' },
    })) });
  }

  if (action === 'payout_paid' || action === 'payout_cancel') {
    if (!need('admin')) return no();
    const id = str(b.id, 40), paid = action === 'payout_paid', reason = str(b.reason, 300);
    if (!UUID.test(id)) return json({ ok: false, message: 'Demande introuvable.' }, 400);
    if (!paid && reason.length < 3) return json({ ok: false, message: 'Écrivez en une phrase pourquoi elle est refusée.' }, 400);
    const p0 = (await rows<{ amount: number; status: string; designer_id: string }>('designer_payouts?select=amount,status,designer_id&id=eq.' + id))[0];
    if (!p0) return json({ ok: false, message: 'Demande introuvable.' }, 404);
    if (p0.status !== 'demande') return json({ ok: false, message: 'Cette demande est déjà traitée.' }, 409);
    const patch = paid ? { status: 'paye', paid_at: new Date().toISOString(), paid_by: email, reference: str(b.reference, 120) || null } : { status: 'annule', cancel_reason: reason };
    const r = await svc('/rest/v1/designer_payouts?id=eq.' + id + '&status=eq.demande', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(patch) });
    if (!r.ok) return json({ ok: false, message: 'La demande n’a pas pu être mise à jour. Réessayez.' }, 500);
    if (!((await r.json()) as Obj[]).length) return json({ ok: false, message: 'Cette demande est déjà traitée.' }, 409);
    await log(email, paid ? 'retrait payé' : 'retrait refusé', p0.designer_id, { montant: p0.amount + ' F', ...(paid ? {} : { motif: reason }) });
    return json({ ok: true });
  }

  if (action === 'log') return json({ ok: true, log: await rows('atlas_log?select=at,actor,action,target,detail&order=at.desc&limit=300') });

  if (action === 'live') {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const v = await rows<{ visitor: string; lat: number | null; lon: number | null; city: string | null; country: string | null; at: string; path: string | null }>(
      'store_visits?select=visitor,lat,lon,city,country,at,path&site=eq.jehre-com&at=gte.' + encodeURIComponent(since) + '&order=at.desc&limit=20000');
    const t = Date.now(), within = (ms: number) => new Set(v.filter((x) => t - Date.parse(x.at) < ms).map((x) => x.visitor)).size;
    const seen = new Set<string>(), points: Obj[] = [];
    for (const x of v) { if (seen.has(x.visitor)) continue; seen.add(x.visitor); points.push({ lat: x.lat, lon: x.lon, city: x.city, country: x.country, at: x.at, path: x.path, live: t - Date.parse(x.at) < 5 * 60000 }); if (points.length >= 300) break; }
    const day: Record<string, Set<string>> = {};
    v.filter((x) => t - Date.parse(x.at) < 864e5 && x.country).forEach((x) => { (day[x.country!] ??= new Set()).add(x.visitor); });
    const countries = Object.entries(day).map(([country, set]) => ({ country, n: set.size })).sort((p, q) => q.n - p.n).slice(0, 12);
    return json({ ok: true, now: within(5 * 60000), today: within(864e5), week: seen.size, points, countries });
  }

  return json({ ok: false, message: 'Action inconnue.' }, 400);
});
