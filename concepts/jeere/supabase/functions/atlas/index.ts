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
//   { action: 'store', storeId }                    → support+ · a store's sheet: owner, plan, domain, orders, visits, versions
//   { action: 'store_set', storeId, published?, name?, city?, whatsapp?, returns? } → admin+
//   { action: 'store_restore', storeId, versionId } / { action: 'store_option', storeId } → admin+
//   { action: 'installed', purchaseId, done }       → admin+ · the installation by the team is done (or not)
//   { action: 'interac', userId, model, amount, storeId? } → admin+ · a model paid by Interac (in $ CA): written like a card
//                                                     purchase (the model opens, and the first month comes with it)
//   { action: 'referrals' }                         → support+ · every referral (sponsor → friend), its step and credit
//   { action: 'referral_add', referrerEmail, friendEmail } → admin+ · a referral by hand (her 30 days from her account)
//   { action: 'referral_bought', id, model, currency } → admin+ · her model paid outside the card: the credit in 14 days
//   { action: 'referral_note', id, note } / { action: 'referral_cancel', id, reason } → admin+
//   (« Ambassadrices », migration jeere_ambassadrices) the referrals answer also carries the gains and the withdrawals,
//   and (migration jeere_ambassadeur_quiz) each ambassador's answers to the welcome's quiz;
//   { action: 'gain_site', referrerEmail, client, paid, currency } → admin+ · a custom site she brought: 15 to 25 % (her
//                                                     tier) of what the client paid, available 14 days later
//   { action: 'gain_cancel', id, reason }           → admin+ · a gain not yet withdrawn
//   { action: 'payout_paid', id, reference } / { action: 'payout_cancel', id, reason } → admin+ · a withdrawal paid by
//                                                     hand (Wave, Orange Money, MTN, Moov, PayPal, Interac), or refused
//   { action: 'reset', email }                      → support+ · the « choose a new password » e-mail
//   { action: 'mirror', userId }                    → support+ · a one-time sign-in to see her dashboard as she does
//                                                     (canEdit: admin+, still off until switched on in the mirror tab)
//   { action: 'admins' } / { action: 'admin_set', email, role | null } → list (all) / change (fondatrice)
//   { action: 'log' }                               → the last 300 actions
//   { action: 'fiches' }                            → how many free guides were asked for (total, last 7 days)
//   { action: 'live' }                              → who is on jehre.com now, today, this week
//   { action: 'mail_box', box | q, page? }          → support+ · a folder of the mail of @jehre.com (or a search in all),
//                                                     its counts; each received mail says if a reply went back
//   { action: 'mail_get', id, dir? } / { action: 'mail_thread', peer } → support+ · one e-mail / the conversation with someone
//   { action: 'mail_move', id, box }                → support+ · a received mail to another folder (kept by every sort)
//   { action: 'mail_send', from, to, subject, text, html, inReplyTo?, files? } → support+ · from bonjour@ or contact@jehre.com
//     files: [{ name, data }] (data in base64), at most 5 files and 15 Mo in all, joined to the e-mail
//   { action: 'mail_unread' }                        → support+ · what is new (copied from Resend first), for the badge of the tab
//   { action: 'mail_peer', peer }                    → support+ · a conversation's status, who follows it, the notes of the
//                                                     team, and who the person is at Jehre (account, shops, purchases)
//   { action: 'mail_peer_set', peer, status?, assignee?, note? } → support+ · à traiter / en attente / résolu, a teammate
//                                                     (or nobody), a note only the team reads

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
// an address safe to put in a filter of the REST API (no quote, comma or bracket: a sender's address is written by her)
const ADDR = /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
// a custom site brought by an ambassadrice: her share of what the client paid, by her tier (Étoile 15 %, Comète 20 %,
// Soleil 25 % — migration jeere_ambassadeur_paliers); 15 % when the tier cannot be read
const SITE_RATE = 0.15;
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
/* ------------------------------------------------------------------ Courriels: the folders, like Gmail
   Received (dir 'in'): principale (clients, prospects) · notifications (services, our own copies) · promotions
   (pitches, partnerships, SEO) · indesirables (scams, and mail to an address of @jehre.com nobody uses).
   Sent (dir 'out'): envoyes (written by a person from bonjour@ or contact@) · automatiques (codes, reminders, orders…).
   The copies Resend forwards to Gmail (« … (via Jehre) ») and the mail of other domains are not kept. */
const BOXES = ['principale', 'notifications', 'promotions', 'indesirables', 'envoyes', 'automatiques'];
const IN_BOXES = BOXES.slice(0, 4);
interface MailRow { id: string; dir: 'in' | 'out'; at: string; from_addr: string; from_name: string; to_addr: string[]; subject: string; box: string; box_set: boolean; peer: string }
const addrOf = (v: string) => { const m = /<([^<>]+)>/.exec(v); return (m ? m[1]! : v).trim().replace(/^"|"$/g, '').toLowerCase(); };
const nameOf = (v: string) => { const m = /^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(v); return m ? (m[1] ?? '').trim() : ''; };
const JEHRE = /@jehre\.com$/;
const MINE = /^(bonjour|contact|commandes|kelly|hello|equipe|support|admin|factures|partenariats|presse|team|info)@jehre\.com$/;
const SPAM = /(disputed transaction|earning statement|\bups\b|release (your )?package|settle \$|mailbox storage|password activit|avoid suspension|verify your (account|mailbox)|account (has been )?(suspended|locked)|unusual sign-?in|crypto|bitcoin|lottery|inheritance|invoice overdue)/i;
const NOTIF = /(^(no-?reply|noreply|notifications?|notify|alerts?|mailer-daemon|postmaster|bounces?|updates?|news(letter)?)[^@]*@)|@([a-z0-9-]+\.)*(vercel|google|googlemail|github|supabase|stripe|resend|tiktok|facebookmail|meta|instagram|apple|canva|shopify|godaddy|cloudflare|linkedin|calendly|interac|notion|figma|higgsfield|amazonses)\.[a-z.]+$/i;
const PROMO = /(partenariat|partnership|partner|collab|\bseo\b|search engines?|référencement|referencement|opportunit|invites? you|webinar|newsletter|pilot|testeurs?|marketing|growth|backlinks?|guest post|sponsor|social media|ranking|google ads|business proposal|verification help|improvement ideas)/i;
const AUTO = /^(votre code|bienvenue sur jehre|votre fiche|finalisez votre inscription|black friday|rappel\b|nouveau rendez-vous|nouveau message|nouvelle commande|votre commande|votre rendez-vous|votre demande de rendez-vous|rendez-vous confirmé|votre modèle|votre boutique|paiement (non )?reçu|ton amie|à faire|\[test\]|your sign-in link|your order|welcome to|a little something)|vous invite sur «/i;
function sortIn(from: string, to: string[], subject: string): string | null {
  const mine = to.filter((a) => JEHRE.test(a));
  if (!mine.length) return null;
  const f = addrOf(from);
  if (SPAM.test(subject) || !mine.some((a) => MINE.test(a))) return 'indesirables';
  if (JEHRE.test(f) || NOTIF.test(f)) return 'notifications';
  if (!/^\s*(re|tr|fwd?)\s*:/i.test(subject) && PROMO.test(subject)) return 'promotions';
  return 'principale';
}
function sortOut(from: string, subject: string): string | null {
  const f = addrOf(from);
  if (!JEHRE.test(f) || /\(via jehre\)/i.test(from)) return null;
  return !/^(bonjour|contact)@jehre\.com$/.test(f) || AUTO.test(subject.trim()) ? 'automatiques' : 'envoyes';
}
/** Resend writes « 2026-12-11 10:41:01.296+00 »: an ISO date for Date.parse and Postgres */
const iso = (v: string) => { const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(\.\d+)?(.*)$/.exec(v.trim()); if (!m) return v; const z = (m[4] || 'Z').replace(/^\+00(:?00)?$/, 'Z'); return `${m[1]}T${m[2]}${(m[3] ?? '').slice(0, 4)}${z}`; };
function toRow(dir: 'in' | 'out', m: Obj): MailRow | null {
  const from = str(m.from, 300), subject = str(m.subject, 300), id = str(m.id, 80);
  const to = (Array.isArray(m.to) ? m.to : [m.to]).map((x) => addrOf(str(x, 200))).filter(Boolean);
  if (!/^[\w-]+$/.test(id)) return null;
  const box = dir === 'in' ? sortIn(from, to, subject) : sortOut(from, subject);
  if (!box) return null;
  return { id, dir, at: iso(str(m.created_at, 40)), from_addr: addrOf(from), from_name: nameOf(from), to_addr: to, subject, box, box_set: false, peer: dir === 'in' ? addrOf(from) : (to[0] ?? '') };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function mailPage(dir: 'in' | 'out', after: string): Promise<{ data: Obj[]; more: boolean } | null> {
  const r = await resend(RESEND_READ, (dir === 'in' ? '/emails/receiving' : '/emails') + '?limit=100' + (after ? '&after=' + encodeURIComponent(after) : ''));
  if (!r.ok) return null;
  const j = await r.json() as { data?: Obj[]; has_more?: boolean };
  return { data: j.data ?? [], more: j.has_more === true };
}
async function mailSave(dir: 'in' | 'out', data: Obj[]) {
  const list = data.map((m) => toRow(dir, m)).filter((m): m is MailRow => !!m);
  if (!list.length) return;
  // a folder chosen by hand stays
  const kept = new Set((await rows<{ id: string }>('atlas_mail?select=id&box_set=is.true&id=in.(' + list.map((m) => m.id).join(',') + ')')).map((x) => x.id));
  const save = list.filter((m) => !kept.has(m.id));
  if (save.length) await svc('/rest/v1/atlas_mail', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(save) });
  // she wrote again after « en attente » or « résolu »: the conversation is « à traiter » again
  if (dir !== 'in') return;
  const last = new Map<string, string>();
  for (const m of save) if (m.box === 'principale' && ADDR.test(m.peer) && (last.get(m.peer) ?? '') < m.at) last.set(m.peer, m.at);
  for (const [peer, at] of last) await svc('/rest/v1/atlas_mail_conv?peer=eq.' + encodeURIComponent(peer) + '&status=neq.a_traiter&updated_at=lt.' + encodeURIComponent(at), { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'a_traiter', updated_at: new Date().toISOString(), updated_by: 'nouveau courriel' }) });
}
/** Copies what is new from Resend (the newest pages until a mail already kept), then a few older pages until the
 *  first one ever. Resend allows about 2 calls a second: they are spaced. At most once every 20 seconds. */
async function mailSync() {
  const state = await rows<{ dir: string; oldest: string | null; done: boolean; synced_at: string | null }>('atlas_mail_sync?select=*');
  for (const dir of ['in', 'out'] as const) {
    const s = state.find((x) => x.dir === dir);
    if (s?.synced_at && Date.now() - Date.parse(s.synced_at) < 20000) continue;
    await svc('/rest/v1/atlas_mail_sync', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ dir, oldest: s?.oldest ?? null, done: s?.done ?? false, synced_at: new Date().toISOString() }) });
    let oldest = s?.oldest ?? null, done = s?.done ?? false;
    const top = (await rows<{ at: string }>('atlas_mail?select=at&dir=eq.' + dir + '&order=at.desc&limit=1'))[0];
    const since = top ? Date.parse(top.at) : 0;
    let after = '';
    for (let n = 0; n < 5; n++) {
      if (n) await sleep(550);
      const p = await mailPage(dir, after);
      if (!p) break;
      await mailSave(dir, p.data);
      if (!p.data.length || !p.more) { if (!s) done = true; break; }
      after = str(p.data[p.data.length - 1]!.id, 80);
      if (since && p.data.some((m) => Date.parse(iso(str(m.created_at, 40))) <= since)) break;
      if (!s && n === 4) oldest = after;
    }
    if (!s && !oldest && !done) oldest = after || null;
    for (let n = 0; n < 3 && !done && oldest; n++) {
      await sleep(550);
      const p = await mailPage(dir, oldest);
      if (!p) break;
      await mailSave(dir, p.data);
      if (!p.data.length || !p.more) { done = true; break; }
      oldest = str(p.data[p.data.length - 1]!.id, 80);
    }
    await svc('/rest/v1/atlas_mail_sync', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ dir, oldest, done, synced_at: new Date().toISOString() }) });
  }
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

  /* ------------------------------------------------------------- courriels, comme Gmail
     Resend keeps the mail; public.atlas_mail keeps its envelope and its folder, so the folders, their counts, the
     search and the conversations answer at once. Each call first copies what is new (at most every 20 s). */
  if (['mail_box', 'mail_get', 'mail_thread', 'mail_move', 'mail_send', 'mail_unread', 'mail_peer', 'mail_peer_set'].includes(action)) {
    if (!need('support')) return no();
  }

  // the previous screen of Atlas (until every open tab has the new one): the received mail, 50 at a time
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

  if (action === 'mail_box') {
    await mailSync();
    const box = str(b.box, 20), q = str(b.q, 80).replace(/[^\p{L}\p{N}@.\-_ ]/gu, ' ').trim(), page = Math.max(0, Math.min(40, Number(b.page) || 0));
    if (!q && !BOXES.includes(box)) return json({ ok: false, message: 'Dossier inconnu.' }, 400);
    const like = '*' + q.replace(/\s+/g, '*') + '*';
    let filter = q ? 'or=(subject.ilike.' + encodeURIComponent(like) + ',from_addr.ilike.' + encodeURIComponent(like) + ',from_name.ilike.' + encodeURIComponent(like) + ',peer.ilike.' + encodeURIComponent(like) + ')'
      : 'box=eq.' + box;
    // « À traiter », « En attente », « Résolues », « À moi »: the conversations of Principale (no row yet = à traiter)
    const st = str(b.status, 20);
    if (!q && box === 'principale' && ['a_traiter', 'en_attente', 'resolu', 'moi'].includes(st)) {
      const pl = (l: { peer: string }[]) => l.map((x) => '"' + x.peer.replace(/"/g, '') + '"').join(',');
      if (st === 'a_traiter') {
        const away = await rows<{ peer: string }>('atlas_mail_conv?select=peer&status=neq.a_traiter');
        filter += '&dir=eq.in' + (away.length ? '&peer=not.in.(' + encodeURIComponent(pl(away)) + ')' : '');
      } else {
        const l = await rows<{ peer: string }>('atlas_mail_conv?select=peer&' + (st === 'moi' ? 'assignee=eq.' + encodeURIComponent(email) : 'status=eq.' + st));
        if (!l.length) return json({ ok: true, more: false, counts: [], mails: [] });
        filter += '&peer=in.(' + encodeURIComponent(pl(l)) + ')';
      }
    }
    const list = await rows<MailRow>('atlas_mail?select=*&' + filter + '&order=at.desc&limit=51&offset=' + page * 50);
    const more = list.length > 50; list.length = Math.min(list.length, 50);
    const ins = list.filter((m) => m.dir === 'in');
    const read = ins.length ? new Set((await rows<{ id: string }>('atlas_mail_read?select=id&id=in.(' + ins.map((m) => m.id).join(',') + ')')).map((x) => x.id)) : new Set<string>();
    // « Répondu »: a mail written by a person went back to her after she wrote
    const peers = [...new Set(ins.map((m) => m.peer).filter((p) => ADDR.test(p) && !p.includes("'")))];
    const last = new Map<string, number>();
    if (peers.length) (await rows<{ peer: string; at: string }>('atlas_mail?select=peer,at&dir=eq.out&box=eq.envoyes&peer=in.(' + peers.map((p) => '"' + p + '"').join(',') + ')'))
      .forEach((o) => { const t = Date.parse(o.at); if (t > (last.get(o.peer) ?? 0)) last.set(o.peer, t); });
    const counts = await svc('/rest/v1/rpc/atlas_mail_counts', { method: 'POST', body: '{}' });
    const allPeers = [...new Set(list.map((m) => m.peer).filter((p) => ADDR.test(p) && !p.includes('"')))];
    const conv = new Map((allPeers.length ? await rows<{ peer: string; status: string; assignee: string | null }>('atlas_mail_conv?select=peer,status,assignee&peer=in.(' + encodeURIComponent(allPeers.map((p) => '"' + p + '"').join(',')) + ')') : []).map((c) => [c.peer, c]));
    return json({ ok: true, more, counts: counts.ok ? await counts.json() : [], mails: list.map((m) => ({
      id: m.id, dir: m.dir, box: m.box, at: m.at, from: m.from_name || m.from_addr, fromAddr: m.from_addr, to: m.to_addr, subject: m.subject, peer: m.peer,
      read: m.dir === 'out' || read.has(m.id), replied: m.dir === 'in' && (last.get(m.peer) ?? 0) > Date.parse(m.at),
      status: conv.get(m.peer)?.status ?? 'a_traiter', assignee: conv.get(m.peer)?.assignee ?? '',
    })) });
  }

  // the badge of the tab: copies what is new, then counts what nobody has opened yet
  if (action === 'mail_unread') {
    await mailSync();
    const counts = await svc('/rest/v1/rpc/atlas_mail_counts', { method: 'POST', body: '{}' });
    const list = counts.ok ? await counts.json() as { box: string; unread: number }[] : [];
    return json({ ok: true, unread: Number(list.find((c) => c.box === 'principale')?.unread ?? 0), counts: list });
  }

  // beside a conversation: its status, who follows it, the notes of the team, and who she is at Jehre
  if (action === 'mail_peer' || action === 'mail_peer_set') {
    const peer = str(b.peer, 200).toLowerCase();
    if (!ADDR.test(peer) || JEHRE.test(peer)) return json({ ok: false, message: 'Adresse inconnue.' }, 400);
    const team = (await rows<{ email: string; role: Role }>('jehre_admins?select=email,role&order=email')).filter((t) => t.role !== 'lecture').map((t) => String(t.email).toLowerCase());
    if (action === 'mail_peer_set') {
      const cur = (await rows<{ status: string; assignee: string | null }>('atlas_mail_conv?select=status,assignee&peer=eq.' + encodeURIComponent(peer)))[0];
      const next = { status: cur?.status ?? 'a_traiter', assignee: cur?.assignee ?? null };
      const done: Obj = {};
      if (b.status !== undefined) {
        const s2 = str(b.status, 20);
        if (!['a_traiter', 'en_attente', 'resolu'].includes(s2)) return json({ ok: false, message: 'Statut inconnu.' }, 400);
        next.status = s2; done.statut = s2;
      }
      if (b.assignee !== undefined) {
        const a = str(b.assignee, 200).toLowerCase();
        if (a && !team.includes(a)) return json({ ok: false, message: 'Cette personne n’est pas dans l’équipe.' }, 400);
        next.assignee = a || null; done.suivi = a || 'personne';
      }
      if (b.status !== undefined || b.assignee !== undefined) {
        const r = await svc('/rest/v1/atlas_mail_conv', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ peer, ...next, updated_at: new Date().toISOString(), updated_by: email }) });
        if (!r.ok) return json({ ok: false, message: 'Le changement n’a pas été enregistré.' }, 500);
      }
      const note = typeof b.note === 'string' ? b.note.trim().slice(0, 2000) : '';
      if (note) {
        const r = await svc('/rest/v1/atlas_mail_notes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ peer, by: email, text: note }) });
        if (!r.ok) return json({ ok: false, message: 'La note n’a pas été enregistrée.' }, 500);
        done.note = note.slice(0, 120);
      }
      if (!Object.keys(done).length) return json({ ok: false, message: 'Rien à changer.' }, 400);
      await log(email, 'conversation', peer, done);
    }
    const [conv, notes] = await Promise.all([
      rows<{ status: string; assignee: string | null; updated_at: string; updated_by: string | null }>('atlas_mail_conv?select=status,assignee,updated_at,updated_by&peer=eq.' + encodeURIComponent(peer)),
      rows<{ id: number; by: string; text: string; at: string }>('atlas_mail_notes?select=id,by,text,at&peer=eq.' + encodeURIComponent(peer) + '&order=at.asc&limit=100'),
    ]);
    // who she is at Jehre: her account (same e-mail), her shops, what she bought
    const u = (await users()).find((x) => String(x.email ?? '').toLowerCase() === peer);
    let client: Obj | null = null;
    if (u) {
      const uid = String(u.id);
      const [prof, shops, buys] = await Promise.all([
        rows<{ first_name: string | null; phone: string | null }>('profiles?select=first_name,phone&id=eq.' + uid),
        rows<Obj>('stores?select=id,slug,fiche,published,plan,custom_domain,created_at&owner=eq.' + uid + '&order=created_at.asc'),
        rows<Obj>('model_purchases?select=model,amount,currency,created_at&user_id=eq.' + uid + '&order=created_at.desc&limit=10'),
      ]);
      const meta = isObj(u.user_metadata) ? u.user_metadata : {};
      client = {
        id: uid, name: str(prof[0]?.first_name ?? meta.first_name, 60), phone: str(prof[0]?.phone ?? '', 40), createdAt: u.created_at, lastSignIn: u.last_sign_in_at ?? null,
        stores: shops.map((s) => { const f = isObj(s.fiche) ? s.fiche : {}; const so = isObj(f.store) ? f.store : {}; return { id: s.id, slug: s.slug, name: str(so.name, 80) || String(s.slug), published: s.published === true, plan: str(s.plan, 20), domain: s.custom_domain ?? null }; }),
        purchases: buys.map((p) => ({ model: str(p.model, 40), amount: Number(p.amount) || 0, currency: str(p.currency, 4), at: p.created_at })),
      };
    }
    const c = conv[0];
    return json({ ok: true, team, conv: { status: c?.status ?? 'a_traiter', assignee: c?.assignee ?? '', updatedAt: c?.updated_at ?? null, updatedBy: c?.updated_by ?? '' }, notes, client });
  }

  if (action === 'mail_get') {
    const id = str(b.id, 80);
    if (!/^[\w-]+$/.test(id)) return json({ ok: false, message: 'Courriel introuvable.' }, 400);
    const out = b.dir === 'out';
    const r = await resend(RESEND_READ, (out ? '/emails/' : '/emails/receiving/') + id);
    if (!r.ok) return json({ ok: false, message: 'Ce courriel n’a pas pu être ouvert.' }, 502);
    const m = await r.json() as Obj;
    let files: { name: string; url: string; size: number }[] = [];
    const a = await resend(RESEND_READ, (out ? '/emails/' : '/emails/receiving/') + id + '/attachments');
    if (a.ok) files = (((await a.json()) as { data?: Obj[] }).data ?? []).map((x) => ({ name: str(x.filename, 200) || 'pièce jointe', url: str(x.download_url, 2000), size: Number(x.size) || 0 })).filter((x) => /^https:\/\//i.test(x.url));
    if (!out) await svc('/rest/v1/atlas_mail_read', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ id, by: email }) });
    const hd = isObj(m.headers) ? m.headers as Obj : {};
    const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => str(x, 200)).filter(Boolean);
    const row = (await rows<{ box: string }>('atlas_mail?select=box&id=eq.' + id))[0];
    return json({ ok: true, mail: {
      id, dir: out ? 'out' : 'in', box: row?.box ?? '', from: str(m.from, 300), to: list(m.to), cc: list(m.cc), replyTo: list(m.reply_to), subject: str(m.subject, 300), at: str(m.created_at, 40),
      text: typeof m.text === 'string' ? m.text.slice(0, 200000) : '', html: typeof m.html === 'string' ? m.html.slice(0, 500000) : '',
      messageId: str(m.message_id, 300) || str(hd['message-id'], 300), status: out ? str(m.last_event, 40) : '', files,
    } });
  }

  // the conversation with one person: what she wrote and what was written to her by hand, oldest first
  if (action === 'mail_thread') {
    const peer = str(b.peer, 200).toLowerCase();
    if (!ADDR.test(peer)) return json({ ok: true, mails: [] });
    const list = (await rows<MailRow>('atlas_mail?select=*&peer=eq.' + encodeURIComponent(peer) + '&box=neq.automatiques&order=at.desc&limit=40')).reverse();
    return json({ ok: true, mails: list.map((m) => ({ id: m.id, dir: m.dir, box: m.box, at: m.at, from: m.from_name || m.from_addr, fromAddr: m.from_addr, to: m.to_addr, subject: m.subject, peer: m.peer })) });
  }

  if (action === 'mail_move') {
    const id = str(b.id, 80), box = str(b.box, 20);
    if (!/^[\w-]+$/.test(id) || !IN_BOXES.includes(box)) return json({ ok: false, message: 'Dossier inconnu.' }, 400);
    const r = await svc('/rest/v1/atlas_mail?id=eq.' + id + '&dir=eq.in', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ box, box_set: true }) });
    if (!r.ok) return json({ ok: false, message: 'Le courriel n’a pas pu être déplacé.' }, 500);
    return json({ ok: true });
  }

  if (action === 'mail_send') {
    const from = SENDERS[str(b.from, 20)];
    const to = str(b.to, 200).replace(/^.*<([^<>]+)>\s*$/, '$1').trim().toLowerCase();
    const subject = str(b.subject, 300).replace(/[\r\n\t]+/g, ' '), text = typeof b.text === 'string' ? b.text.slice(0, 50000) : '', html = typeof b.html === 'string' ? b.html.slice(0, 200000) : '';
    if (!from) return json({ ok: false, message: 'Choisissez bonjour@ ou contact@jehre.com.' }, 400);
    if (!MAIL_RE.test(to)) return json({ ok: false, message: 'L’adresse du destinataire n’est pas valide.' }, 400);
    if (!subject || !text.trim()) return json({ ok: false, message: 'Un objet et un message.' }, 400);
    // the message answered, as « <id@host> » only: nothing else may slip into the headers
    // the attached files: a plain name, the content in base64, 15 Mo in all
    const files: { filename: string; content: string }[] = [];
    let bytes = 0;
    for (const f of (Array.isArray(b.files) ? b.files : []).slice(0, 5) as Obj[]) {
      const filename = str(f?.name, 200).replace(/[\\/\r\n\t"<>:|?*]+/g, ' ').trim();
      const content = typeof f?.data === 'string' ? f.data.replace(/^data:[^,]*,/, '') : '';
      if (!filename || !content || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return json({ ok: false, message: 'Une pièce jointe n’a pas pu être lue.' }, 400);
      bytes += Math.floor(content.length * 3 / 4);
      files.push({ filename, content });
    }
    if (bytes > 15 * 1024 * 1024) return json({ ok: false, message: 'Les pièces jointes dépassent 15 Mo.' }, 400);
    const ref0 = str(b.inReplyTo, 300).replace(/^<|>$/g, ''), ref = /^[^<>\s]+$/.test(ref0) ? '<' + ref0 + '>' : '';
    const r = await resend(RESEND_SEND, '/emails', { method: 'POST', body: JSON.stringify({
      from, to: [to], subject, text, ...(html ? { html } : {}), reply_to: [from.replace(/^.*<|>$/g, '')],
      ...(ref ? { headers: { 'In-Reply-To': ref, References: ref } } : {}),
      ...(files.length ? { attachments: files } : {}),
    }) });
    if (!r.ok) return json({ ok: false, message: 'Le courriel n’est pas parti. Réessayez.' }, 502);
    const sent = await r.json().catch(() => ({})) as Obj;
    // at once in « Envoyés », and the conversation shows it
    if (typeof sent.id === 'string') await svc('/rest/v1/atlas_mail', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{
      id: sent.id, dir: 'out', at: new Date().toISOString(), from_addr: from.replace(/^.*<|>$/g, ''), from_name: from.replace(/\s*<.*$/, ''), to_addr: [to], subject, box: 'envoyes', peer: to }]) });
    // a reply: the conversation waits for her answer now (her next mail puts it back « à traiter »)
    if (ref) await svc('/rest/v1/atlas_mail_conv', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ peer: to, status: 'en_attente', updated_at: new Date().toISOString(), updated_by: email }) });
    await log(email, 'courriel envoyé', to, { de: from.replace(/^.*<|>$/g, ''), objet: subject, ...(files.length ? { 'pièces jointes': files.map((f) => f.filename).join(', ') } : {}) });
    return json({ ok: true });
  }

  /* ------------------------------------------------------------- la fiche d'une boutique
     store: everything the team needs to help her (support+). store_set: online / offline, her name, WhatsApp, city and
     returns policy (admin+). store_restore: a version published before comes back (admin+; it becomes a new version).
     store_option: the « vente de produits » option given for free (admin+; written like a purchase, amount 0). */
  if (action === 'store' || action === 'store_set' || action === 'store_restore' || action === 'store_option') {
    if (!need(action === 'store' ? 'support' : 'admin')) return no();
    const id = str(b.storeId, 40);
    if (!UUID.test(id)) return json({ ok: false, message: 'Boutique introuvable.' }, 400);
    const st = (await rows<Obj>('stores?select=id,owner,slug,fiche,published,published_at,plan,plan_until,plan_promo,custom_domain,domain_status,domain_checked_at,created_at,updated_at,contact_email,project_status&id=eq.' + id))[0];
    if (!st) return json({ ok: false, message: 'Boutique introuvable.' }, 404);
    const fiche = isObj(st.fiche) ? st.fiche : {};
    const sto = isObj(fiche.store) ? fiche.store : {};
    const slug = String(st.slug);

    if (action === 'store_set') {
      const patch: Obj = {};
      const changed: Obj = {};
      if (typeof b.published === 'boolean' && b.published !== st.published) {
        patch.published = b.published;
        if (b.published) patch.published_at = new Date().toISOString();
        changed['en ligne'] = b.published ? 'oui' : 'non';
      }
      const next: Obj = { ...sto };
      const text = (k: string, max: number, label: string) => {
        if (typeof b[k] !== 'string') return;
        const v = String(b[k]).replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
        if (v === String(sto[k] ?? '')) return;
        if (v) next[k] = v; else delete next[k];
        changed[label] = k === 'returns' ? (v ? v.length + ' caractères' : 'retirée') : v || '(vide)';
      };
      text('name', 80, 'nom'); text('city', 60, 'ville'); text('whatsapp', 30, 'WhatsApp'); text('returns', 8000, 'politique de retours');
      if (typeof b.name === 'string' && !String(b.name).trim()) return json({ ok: false, message: 'La boutique a besoin d’un nom.' }, 400);
      if (typeof b.whatsapp === 'string' && b.whatsapp.trim() && !/^\+?[0-9 ()-]{6,30}$/.test(b.whatsapp.trim())) return json({ ok: false, message: 'Le numéro WhatsApp : des chiffres, avec l’indicatif (par exemple +221 78 000 00 00).' }, 400);
      if (Object.keys(changed).some((k) => k !== 'en ligne')) patch.fiche = { ...fiche, store: next };
      if (!Object.keys(patch).length) return json({ ok: true, same: true });
      const r = await svc('/rest/v1/stores?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!r.ok) return json({ ok: false, message: 'La boutique n’a pas pu être modifiée. Réessayez.' }, 500);
      await log(email, 'boutique modifiée', slug, changed);
      return json({ ok: true });
    }

    if (action === 'store_restore') {
      const vid = Number(b.versionId);
      if (!Number.isInteger(vid) || vid <= 0) return json({ ok: false, message: 'Version introuvable.' }, 400);
      const v = (await rows<{ fiche: Obj; published_at: string }>('store_versions?select=fiche,published_at&id=eq.' + vid + '&store_id=eq.' + id))[0];
      if (!v || !isObj(v.fiche)) return json({ ok: false, message: 'Version introuvable.' }, 404);
      const r = await svc('/rest/v1/stores?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ fiche: v.fiche }) });
      if (!r.ok) return json({ ok: false, message: 'La version n’a pas pu être remise. Réessayez.' }, 500);
      await log(email, 'version remise', slug, { 'publiée le': v.published_at });
      return json({ ok: true });
    }

    if (action === 'store_option') {
      const has = await rows('model_purchases?select=id&model=eq.option-produits&store_id=eq.' + id);
      if (has.length) return json({ ok: false, message: 'Cette boutique a déjà l’option vente de produits.' }, 409);
      const ou = await svc('/auth/v1/admin/users/' + String(st.owner));
      const owner = ou.ok ? await ou.json() as { email?: string } : {};
      const r = await svc('/rest/v1/model_purchases', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        session_id: 'offert:' + crypto.randomUUID(), user_id: st.owner, store_id: id, model: 'option-produits', amount: 0, currency: 'xof',
        email: str(owner.email, 120), shop_name: str(sto.name || slug, 60), install: false,
      }) });
      if (!r.ok) return json({ ok: false, message: 'L’option n’a pas pu être ouverte. Réessayez.' }, 500);
      await log(email, 'option vente de produits offerte', slug);
      return json({ ok: true });
    }

    // action === 'store'
    const since = (d: number) => encodeURIComponent(new Date(Date.now() - d * 864e5).toISOString());
    const count = async (path: string) => { const r = await svc('/rest/v1/' + path, { method: 'HEAD', headers: { Prefer: 'count=exact', Range: '0-0' } }); return Number((r.headers.get('content-range') ?? '').split('/')[1]) || 0; };
    const [ou, prof, orders, nOrders, v7, v30, carts, versions, installs, buys] = await Promise.all([
      svc('/auth/v1/admin/users/' + String(st.owner)),
      rows<{ first_name: string | null; phone: string | null }>('profiles?select=first_name,phone&id=eq.' + String(st.owner)),
      rows<Obj>('orders?select=number,status,total,currency,payment_status,created_at,customer->>name&store_id=eq.' + id + '&order=created_at.desc&limit=5'),
      count('orders?select=id&store_id=eq.' + id),
      count('store_visits?select=id&store_id=eq.' + id + '&at=gte.' + since(7)),
      count('store_visits?select=id&store_id=eq.' + id + '&at=gte.' + since(30)),
      count('abandoned_carts?select=id&store_id=eq.' + id + '&recovered_at=is.null&order_id=is.null'),
      rows<{ id: number; published_at: string }>('store_versions?select=id,published_at&store_id=eq.' + id + '&order=published_at.desc&limit=10'),
      rows<Obj>('install_requests?select=created_at,model,paid_at,products_count,photos_ready,has_logo,wishes,links&store_id=eq.' + id + '&order=created_at.desc&limit=1'),
      rows<Obj>('model_purchases?select=model,amount,currency,created_at,session_id,install,installed_at&store_id=eq.' + id + '&order=created_at.desc'),
    ]);
    const owner = ou.ok ? await ou.json() as Obj : {};
    const products = Array.isArray(fiche.products) ? fiche.products.length : 0;
    return json({
      ok: true,
      store: {
        id, slug, name: str(sto.name, 80) || slug, city: str(sto.city, 60), whatsapp: str(sto.whatsapp, 30), model: str(sto.model, 30), currency: str(sto.currency, 6),
        returns: typeof sto.returns === 'string' ? sto.returns : '', published: !!st.published, publishedAt: st.published_at, createdAt: st.created_at, updatedAt: st.updated_at,
        plan: st.plan || 'gratuit', planUntil: st.plan_until, planPromo: st.plan_promo, domain: st.custom_domain, domainStatus: st.domain_status, domainCheckedAt: st.domain_checked_at,
        contactEmail: st.contact_email, project: st.project_status, products,
      },
      owner: { id: st.owner, email: str(owner.email, 200), firstName: str(prof[0]?.first_name, 60), phone: str(prof[0]?.phone, 30), lastSignIn: owner.last_sign_in_at ?? null },
      orders: { total: nOrders, last: orders },
      visits: { week: v7, month: v30 }, carts, versions,
      install: installs[0] ?? null,
      purchases: buys.map((p) => ({ model: p.model, amount: p.amount, currency: p.currency, at: p.created_at, offered: String(p.session_id ?? '').startsWith('offert:'), interac: String(p.session_id ?? '').startsWith('interac:'), install: p.install, installedAt: p.installed_at })),
    });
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
    // a mirror is a REAL session of the seller (her money, her Stripe account): admins only, never the support
    if (!need('admin')) return no();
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
    if (!need('support')) return no();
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
    const [gains, pays, codes, quiz, tiers] = await Promise.all([
      rows('referral_earnings?select=*&order=created_at.desc&limit=2000'),
      rows('referral_payouts?select=*&order=requested_at.desc&limit=1000'),
      rows<{ user_id: string; created_at: string }>('referral_codes?select=user_id,created_at&limit=20000'),
      // the welcome's quiz (migration jeere_ambassadeur_quiz): what they do, their age, their country, how they heard of Jehre
      rows<Record<string, unknown>>('ambassador_profiles?select=user_id,name,occupation,occupation_other,age,country,heard,heard_other,quiz_at&quiz_at=not.is.null&order=quiz_at.desc&limit=20000').catch(() => []),
      // each ambassador's tier (migration jeere_ambassadeur_paliers): Étoile, Comète or Soleil, and this quarter's sales
      svc('/rest/v1/rpc/ambassador_tiers', { method: 'POST', body: '{}' }).then(async (r) => (r.ok ? await r.json() as Obj[] : [])).catch(() => [] as Obj[]),
    ]);
    // the ambassadors: everyone who has a link (made the first time their space opens); active = at least one friend
    const active = new Set(refs.map((r) => String(r.referrer)));
    const weekAgo = now - 7 * 864e5;
    const who = (id: unknown) => ({ id, email: mail.get(String(id)) ?? '', name: shop.get(String(id)) || first.get(String(id)) || '' });
    return json({ ok: true,
      tiers: tiers.map((t) => ({ id: t.id, tier: t.tier, sales: t.sales, value: t.value })),
      quiz: quiz.map((a) => ({ id: a.user_id, email: mail.get(String(a.user_id)) ?? '', name: String(a.name ?? '') || first.get(String(a.user_id)) || '',
        occupation: a.occupation, occupationOther: a.occupation_other, age: a.age, country: a.country, heard: a.heard, heardOther: a.heard_other, at: a.quiz_at })),
      ambassadors: { total: codes.length, active: codes.filter((c) => active.has(String(c.user_id))).length, week: codes.filter((c) => Date.parse(String(c.created_at)) >= weekAgo).length },
      earnings: gains.map((g) => ({ id: g.id, referrer: who(g.referrer), kind: g.kind, client: g.client, label: g.label, baseAmount: g.base_amount, rate: g.rate, amount: g.amount,
        currency: g.currency, status: g.status, availableAt: g.available_at, createdAt: g.created_at, cancelReason: g.cancel_reason, note: g.note, createdBy: g.created_by })),
      payouts: pays.map((p) => ({ id: p.id, referrer: who(p.referrer), amount: p.amount, currency: p.currency, method: p.method, account: p.account, status: p.status,
        requestedAt: p.requested_at, paidAt: p.paid_at, paidBy: p.paid_by, reference: p.reference, cancelReason: p.cancel_reason })),
      referrals: refs.map((r) => ({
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
      if (r0.status === 'credite') return json({ ok: false, message: 'Le gain est déjà disponible : annulez-le dans « Gains » s’il n’est pas retiré.' }, 400);
      patch = { status: 'annulee', cancel_reason: str(b.reason, 300) || 'Annulé dans Atlas' };
    }
    const r = await svc('/rest/v1/referrals?id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
    if (!r.ok) return json({ ok: false, message: 'La modification n’a pas pu être enregistrée.' }, 500);
    // cancelled before it was available: her gain goes too
    if (action === 'referral_cancel') await svc('/rest/v1/referral_earnings?referral_id=eq.' + id + '&status=eq.en_attente', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'annule', cancel_reason: patch.cancel_reason }) });
    await log(email, action === 'referral_bought' ? 'parrainage : modèle payé hors carte' : action === 'referral_note' ? 'parrainage : note' : 'parrainage annulé', id, patch);
    return json({ ok: true });
  }

  /* ---------------------------------------------------------------- « Ambassadrices »: gains and withdrawals */
  if (action === 'gain_site') {
    if (!need('admin')) return no();
    const a = str(b.referrerEmail, 160).toLowerCase(), client = str(b.client, 80), currency = b.currency === 'cad' ? 'cad' : 'xof';
    // what the client paid: francs, or dollars with cents
    const paid = currency === 'cad' ? Math.round(Number(b.paid) * 100) : Math.round(Number(b.paid));
    if (!MAIL_RE.test(a)) return json({ ok: false, message: 'L’adresse e-mail de l’ambassadrice.' }, 400);
    if (!client) return json({ ok: false, message: 'Le nom de la cliente ou de sa marque.' }, 400);
    if (!(paid > 0 && paid <= (currency === 'cad' ? 10000000 : 50000000))) return json({ ok: false, message: currency === 'cad' ? 'Ce que la cliente a payé, en dollars canadiens.' : 'Ce que la cliente a payé, en francs CFA.' }, 400);
    const ra = (await users()).find((u) => String(u.email ?? '').toLowerCase() === a);
    if (!ra) return json({ ok: false, message: 'Aucun compte Jehre à cette adresse : elle crée d’abord son compte.' }, 404);
    const tr = await svc('/rest/v1/rpc/ambassador_rate', { method: 'POST', body: JSON.stringify({ uid: ra.id, kind: 'site' }) });
    const tn = tr.ok ? Number(await tr.json()) : NaN, rate = tn > 0 && tn < 1 ? tn : SITE_RATE;
    const amount = Math.round(paid * rate);
    const r = await svc('/rest/v1/referral_earnings', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
      referrer: ra.id, kind: 'site', client, label: 'Site sur mesure', base_amount: paid, rate, amount, currency,
      source_ref: 'atlas:' + crypto.randomUUID(), available_at: new Date(Date.now() + 14 * 864e5).toISOString(), note: str(b.note, 300) || null, created_by: email,
    }) });
    if (!r.ok) return json({ ok: false, message: 'Le gain n’a pas pu être ajouté.' }, 500);
    await log(email, 'ambassadrice : site sur mesure', a, { cliente: client, payé: paid, monnaie: currency, gain: amount, taux: rate });
    return json({ ok: true, amount, currency, rate });
  }

  if (action === 'gain_cancel' || action === 'payout_paid' || action === 'payout_cancel') {
    if (!need('admin')) return no();
    const id = str(b.id, 40);
    if (!UUID.test(id)) return json({ ok: false, message: 'Introuvable.' }, 400);
    if (action === 'gain_cancel') {
      const g = (await rows('referral_earnings?select=*&id=eq.' + id))[0];
      if (!g) return json({ ok: false, message: 'Gain introuvable.' }, 404);
      if (g.status === 'annule') return json({ ok: false, message: 'Ce gain est déjà annulé.' }, 400);
      // a gain already withdrawn stays: the money is paid
      if (g.status === 'disponible') {
        const left = await svc('/rest/v1/rpc/referral_left', { method: 'POST', body: JSON.stringify({ uid: g.referrer, cur: g.currency }) });
        const n = left.ok ? Number(await left.json()) : 0;
        if (n < Number(g.amount)) return json({ ok: false, message: 'Ce gain a déjà été retiré : il ne s’annule plus.' }, 400);
      }
      const r = await svc('/rest/v1/referral_earnings?id=eq.' + id + '&status=neq.annule', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'annule', cancel_reason: str(b.reason, 300) || 'Annulé dans Atlas' }) });
      if (!r.ok) return json({ ok: false, message: 'Le gain n’a pas pu être annulé.' }, 500);
      await log(email, 'ambassadrice : gain annulé', id, { raison: str(b.reason, 300) });
      return json({ ok: true });
    }
    const p = (await rows('referral_payouts?select=*&id=eq.' + id))[0];
    if (!p) return json({ ok: false, message: 'Retrait introuvable.' }, 404);
    if (p.status !== 'demande') return json({ ok: false, message: 'Ce retrait est déjà traité.' }, 400);
    const patch = action === 'payout_paid'
      ? { status: 'paye', paid_at: new Date().toISOString(), paid_by: email, reference: str(b.reference, 120) || null }
      : { status: 'annule', cancel_reason: str(b.reason, 300) || 'Refusé dans Atlas' };
    const r = await svc('/rest/v1/referral_payouts?id=eq.' + id + '&status=eq.demande', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
    if (!r.ok) return json({ ok: false, message: 'Le retrait n’a pas pu être noté.' }, 500);
    await log(email, action === 'payout_paid' ? 'ambassadrice : retrait payé' : 'ambassadrice : retrait refusé', id, patch);
    return json({ ok: true });
  }

  // the free guide asked for on jehre.com (the form of fiche.js, table fiche_leads)
  if (action === 'fiches') {
    const f = await rows<{ created_at: string }>('fiche_leads?select=created_at&limit=50000');
    const wk = Date.now() - 7 * 864e5;
    return json({ ok: true, total: f.length, week: f.filter((x) => Date.parse(x.created_at) >= wk).length });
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
