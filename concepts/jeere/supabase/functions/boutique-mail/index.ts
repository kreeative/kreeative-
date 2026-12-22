// Jehre — Edge Function `boutique-mail`: the mailbox of a store that lives on its own site (The Ivory Sukundu:
// @theivorysukundu.com), read and answered from its dashboard in Jehre (admin.jehre.com/admin/courriels/). Never mixed
// with the mail of @jehre.com (function « atlas »): its own tables (migration jeere_boutique_mail), its own addresses.
// Who: the founder only (a Jehre session whose e-mail is in public.site_editors, with the code received by e-mail when
// her double check is on). A partner of the store
// (public.ext_store_access) does not read it: sign-in codes of the store's accounts arrive there.
// Resend keeps the mail; ext_mail keeps its envelope. Secrets: RESEND_API_KEY (sends), RESEND_FULL_KEY (reads).
//
//   { site: 'tishe', action, … }
//   mail_box { box | q, page? }   → a folder (or a search in all) and the counts; copies what is new first
//   mail_thread { peer }          → the conversation with one person, oldest first
//   mail_get { id, dir }          → one e-mail with its content and its files (a received one is then read)
//   mail_move { id, box }         → a received mail to another folder, kept by every sort
//   mail_send { from, to, subject, text, html, inReplyTo?, files? } → from an address of the store
//     files: [{ name, data }] (base64), at most 5 files and 15 Mo in all

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const RESEND_SEND = Deno.env.get('RESEND_API_KEY') ?? '';
const RESEND_READ = Deno.env.get('RESEND_FULL_KEY') || RESEND_SEND;

interface Site { domain: string; name: string; /** the addresses a person writes from */ senders: string[]; /** the addresses in use (mail to any other is « indésirable ») */ used: string[]; /** the address given to services (accounts, alerts) */ services: string[] }
const SITES: Record<string, Site> = {
  tishe: {
    domain: 'theivorysukundu.com', name: 'The Ivory Sukundu',
    senders: ['hello', 'orders', 'management'],
    used: ['hello', 'orders', 'management', 'contact', 'info', 'support', 'kelly', 'press', 'returns'],
    services: ['management'],
  },
};

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const resend = (key: string, path: string, init: RequestInit = {}) => fetch('https://api.resend.com' + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
const svc = (path: string, init: RequestInit = {}) => fetch(URL_ + path, { ...init, headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
async function rows<T = Obj>(path: string): Promise<T[]> { const r = await svc('/rest/v1/' + path); return r.ok ? (await r.json()) as T[] : []; }
const upsert = (table: string, list: unknown[]) => svc('/rest/v1/' + table, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(list) });

/* ------------------------------------------------------------------ the folders */
type Dir = 'in' | 'out';
const BOXES = ['principale', 'notifications', 'promotions', 'indesirables', 'envoyes', 'automatiques'];
const IN_BOXES = BOXES.slice(0, 4);
interface MailRow { id: string; site: string; dir: Dir; at: string; from_addr: string; from_name: string; to_addr: string[]; subject: string; box: string; box_set: boolean; peer: string }
interface KeptRow extends MailRow { read_at: string | null }
const ID = /^[\w-]{1,80}$/;
const MAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
// an address safe to put in a filter of the REST API
const ADDR = /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const addrOf = (v: string) => { const m = /<([^<>]+)>/.exec(v); return (m ? m[1]! : v).trim().replace(/^"|"$/g, '').toLowerCase(); };
const nameOf = (v: string) => { const m = /^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(v); return m ? (m[1] ?? '').trim() : ''; };
const FREE = /@(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|gmx|orange|free|wanadoo|laposte|videotron|bell|rogers)\.[a-z.]+$/;
const SPAM = /(disputed (transaction|payment)|earning statement|\bups\b|release (your )?package|settle \$|mailbox storage|password activit|avoid suspension|verify your (account|mailbox|store)|account (has been |will be )?(suspended|locked|closed)|unusual (sign-?in|spending)|crypto|bitcoin|lottery|inheritance|invoice overdue|stor(e|efront) (deletion|closure|suspension|deactivation))/i;
// the « your shop has new orders » written from a free mailbox: nobody orders that way
const BAIT = /^(new|pending|bulk) orders?\b.*\b(for|from)\b/i;
// a known service's name in a domain that is not its own (shopify.web-reviewteam.com)
const BRANDS = /(shopify|paypal|stripe|vercel|google|pinterest|tiktok|facebook|instagram|klaviyo|squarespace)/;
const OFFICIAL = /(^|\.)(shopify|shopifyemail|paypal|stripe|vercel|google|googlemail|pinterest|pinterestmail|tiktok|tiktokglobalshop|facebook|facebookmail|instagram|klaviyo|klaviyomail|squarespace)\.(com|net|org|ca|fr|co|email|co\.uk)$/;
const NOTIF = /(^(no-?reply|noreply|notifications?|notify|alerts?|mailer-daemon|postmaster|bounces?|updates?|register|security)[^@]*@)|(noreply@)|@([a-z0-9-]+\.)*(vercel|google|googlemail|github|supabase|stripe|resend|tiktok|facebookmail|meta|instagram|apple|canva|shopify|godaddy|cloudflare|linkedin|calendly|interac|notion|figma|higgsfield|amazonses|pinterest|squarespace|paypal)\.[a-z.]+$/i;
const NEWS = /^(newsletter|news|ship|marketing|promo|hello|team|pinbot|creators)[^@]*@/i;
const PROMO = /(partenariat|partnership|partner|collab|\bseo\b|search engines?|référencement|referencement|opportunit|invites? you|webinar|newsletter|marketing|growth|backlinks?|guest post|sponsor|social media|ranking|google ads|business proposal|for your company|wholesale|improvement ideas)/i;

function sortIn(s: Site, from: string, to: string[], subject: string): string | null {
  const mine = to.filter((a) => a.endsWith('@' + s.domain)).map((a) => a.split('@')[0]!);
  if (!mine.length) return null;
  const f = addrOf(from), dom = f.split('@')[1] ?? '', free = FREE.test(f);
  if (SPAM.test(subject) || (BRANDS.test(dom) && !OFFICIAL.test(dom)) || (free && BAIT.test(subject.trim())) || !mine.some((a) => s.used.includes(a))) return 'indesirables';
  if (f.endsWith('@' + s.domain)) return 'notifications';
  const service = !free && mine.every((a) => s.services.includes(a));
  if (NOTIF.test(f) || service) return NEWS.test(f) ? 'promotions' : 'notifications';
  if (!/^\s*(re|tr|fwd?)\s*:/i.test(subject) && PROMO.test(subject)) return 'promotions';
  return 'principale';
}
function sortOut(s: Site, from: string, to: string[], copies: string[]): string | null {
  const f = addrOf(from);
  if (!f.endsWith('@' + s.domain)) return null;
  // the copies « mailforward » sends to her own mailbox: the received mail is already here
  if (to.length && to.every((a) => copies.includes(a))) return null;
  // what is written from here is kept with box_set: everything else left the store by itself
  return 'automatiques';
}
/** Resend writes « 2026-12-11 10:41:01.296+00 »: an ISO date for Date.parse and Postgres */
const iso = (v: string) => { const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(\.\d+)?(.*)$/.exec(v.trim()); if (!m) return v; const z = (m[4] || 'Z').replace(/^\+00(:?00)?$/, 'Z'); return `${m[1]}T${m[2]}${(m[3] ?? '').slice(0, 4)}${z}`; };
function toRow(site: string, dir: Dir, m: Obj, copies: string[]): MailRow | null {
  const s = SITES[site]!, from = str(m.from, 300), subject = str(m.subject, 300), id = str(m.id, 80);
  const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => addrOf(str(x, 200))).filter(Boolean);
  const to = [...list(m.to), ...(dir === 'in' ? list(m.cc) : [])];
  if (!ID.test(id)) return null;
  const box = dir === 'in' ? sortIn(s, from, to, subject) : sortOut(s, from, to, copies);
  if (!box) return null;
  return { id, site, dir, at: iso(str(m.created_at, 40)), from_addr: addrOf(from), from_name: nameOf(from), to_addr: to, subject, box, box_set: false, peer: dir === 'in' ? addrOf(from) : (to[0] ?? '') };
}

/* ------------------------------------------------------------------ the copy from Resend */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function page(dir: Dir, after: string): Promise<{ data: Obj[]; more: boolean } | null> {
  for (let n = 0; n < 2; n++) {
    const r = await resend(RESEND_READ, (dir === 'in' ? '/emails/receiving' : '/emails') + '?limit=100' + (after ? '&after=' + encodeURIComponent(after) : ''));
    if (r.ok) { const j = await r.json() as { data?: Obj[]; has_more?: boolean }; return { data: j.data ?? [], more: j.has_more === true }; }
    if (r.status !== 429) { console.error('boutique-mail: resend', dir, r.status); return null; }
    await sleep(1200);
  }
  return null;
}
async function save(site: string, dir: Dir, data: Obj[], copies: string[]) {
  const list = data.map((m) => toRow(site, dir, m, copies)).filter((m): m is MailRow => !!m);
  if (!list.length) return;
  const kept = new Set((await rows<{ id: string }>('ext_mail?select=id&box_set=is.true&id=in.(' + list.map((m) => m.id).join(',') + ')')).map((x) => x.id));
  const fresh = list.filter((m) => !kept.has(m.id));
  if (fresh.length) await upsert('ext_mail', fresh);
}
interface Sync { dir: Dir; newest_at: string | null; oldest: string | null; done: boolean; synced_at: string | null }
const atOf = (m: Obj | undefined) => (m ? Date.parse(iso(str(m.created_at, 40))) || 0 : 0);
/** What is new, at most once every 20 seconds: the newest page now, the rest (an absence, the first copy) once the
 *  answer has left. Every domain of the account is in the same lists: only this store's mail is kept. */
async function sync(site: string) {
  const s = SITES[site]!;
  const state = await rows<Sync>('ext_mail_sync?select=*&site=eq.' + site);
  const copies = (await rows<{ forward_to: string }>('mail_routes?select=forward_to&domain=eq.' + s.domain)).map((x) => String(x.forward_to).toLowerCase());
  const later: (() => Promise<void>)[] = [];
  for (const dir of ['in', 'out'] as const) {
    const cur = state.find((x) => x.dir === dir);
    if (cur?.synced_at && Date.now() - Date.parse(cur.synced_at) < 20000) continue;
    const write = (v: Partial<Sync>) => upsert('ext_mail_sync', [{ site, dir, newest_at: cur?.newest_at ?? null, oldest: cur?.oldest ?? null, done: cur?.done ?? false, synced_at: new Date().toISOString(), ...v }]);
    await write({});
    const top = await page(dir, '');
    if (!top) continue;
    await save(site, dir, top.data, copies);
    const since = cur?.newest_at ? Date.parse(cur.newest_at) : 0;
    const newest = Math.max(atOf(top.data[0]), since);
    const newest_at = newest ? new Date(newest).toISOString() : null;
    const last = top.data[top.data.length - 1];
    const met = since > 0 && atOf(last) <= since;
    // the new mail reaches what was already seen: only the oldest pages may remain; otherwise go down from here
    let oldest = met ? cur!.oldest : last ? str(last.id, 80) : null, done = met ? cur!.done : !top.more;
    await write({ newest_at, oldest, done });
    if (!done && oldest) later.push(async () => {
      for (let n = 0; n < 12 && !done && oldest; n++) {
        await sleep(600);
        const p = await page(dir, oldest);
        if (!p) break;
        await save(site, dir, p.data, copies);
        if (!p.data.length || !p.more) done = true;
        else oldest = str(p.data[p.data.length - 1]!.id, 80);
        // after an absence: back to what was already copied in full
        if (cur?.done && since && atOf(p.data[p.data.length - 1]) <= since) done = true;
        await write({ newest_at, oldest, done });
      }
    });
  }
  if (!later.length) return;
  const rest = (async () => { for (const f of later) await f(); })().catch((e) => console.error('boutique-mail: sync', String(e)));
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(rest); else await rest;
}

/** How the session was opened (the auth server has already checked the token). */
const methods = (t: string): string[] => { try { const p = JSON.parse(atob(t.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { method?: string }[] }; return (p.amr ?? []).map((a) => String(a.method ?? '')); } catch { return []; } };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ ok: false, code: 'login', message: 'Connectez-vous.' }, 401);
  const ur = await fetch(URL_ + '/auth/v1/user', { headers: { apikey: ANON || SERVICE, Authorization: 'Bearer ' + token } });
  if (!ur.ok) return json({ ok: false, code: 'login', message: 'Connectez-vous.' }, 401);
  const email = String((await ur.json() as { email?: string }).email ?? '').toLowerCase();
  if (!email || !(await rows('site_editors?select=email&email=eq.' + encodeURIComponent(email))).length) return json({ ok: false, code: 'denied', message: 'Cette boîte mail est réservée à la fondatrice.' }, 403);

  // the double check of her account, when it is on: a session opened with the password alone reads nothing
  const tf = await fetch(URL_ + '/rest/v1/rpc/my_two_factor', { method: 'POST', headers: { apikey: ANON || SERVICE, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '{}' });
  if (!tf.ok) return json({ ok: false, message: 'Réessayez dans un instant.' }, 502);
  if ((await tf.json()) === true && !methods(token).some((m) => m === 'otp' || m === 'magiclink')) return json({ ok: false, code: 'code', message: 'Reconnectez-vous avec le code reçu par e-mail.' }, 403);

  let b: Obj = {};
  try { const x = await req.json(); if (isObj(x)) b = x; } catch { /* empty */ }
  const site = str(b.site, 20), action = str(b.action, 40);
  if (!Object.hasOwn(SITES, site)) return json({ ok: false, message: 'Boutique inconnue.' }, 400);
  const S = SITES[site]!, own = 'ext_mail?site=eq.' + site;

  if (action === 'mail_box') {
    const box = str(b.box, 20), q = str(b.q, 80).replace(/[^\p{L}\p{N}@.\-_ ]/gu, ' ').trim(), n = Math.max(0, Math.min(40, Math.floor(Number(b.page)) || 0));
    if (!q && !BOXES.includes(box)) return json({ ok: false, message: 'Dossier inconnu.' }, 400);
    await sync(site);
    const like = encodeURIComponent('*' + q.replace(/\s+/g, '*') + '*');
    const filter = q ? 'or=(subject.ilike.' + like + ',from_addr.ilike.' + like + ',from_name.ilike.' + like + ',peer.ilike.' + like + ')' : 'box=eq.' + box;
    const lr = await svc('/rest/v1/' + own + '&select=*&' + filter + '&order=at.desc&limit=51&offset=' + n * 50);
    if (!lr.ok) return json({ ok: false, message: 'Les courriels n’ont pas pu être lus. Réessayez.' }, 502);
    const list = await lr.json() as KeptRow[];
    const more = list.length > 50; list.length = Math.min(list.length, 50);
    // « Répondu »: a mail written by a person went back after it
    const peers = [...new Set(list.filter((m) => m.dir === 'in').map((m) => m.peer).filter((p) => ADDR.test(p) && !p.includes("'")))];
    const last = new Map<string, number>();
    if (peers.length) (await rows<{ peer: string; at: string }>(own + '&select=peer,at&box=eq.envoyes&peer=in.(' + encodeURIComponent(peers.map((p) => '"' + p + '"').join(',')) + ')'))
      .forEach((o) => { const t = Date.parse(o.at); if (t > (last.get(o.peer) ?? 0)) last.set(o.peer, t); });
    const counts = await svc('/rest/v1/rpc/ext_mail_counts', { method: 'POST', body: JSON.stringify({ p_site: site }) });
    return json({ ok: true, more, counts: counts.ok ? await counts.json() : [], mails: list.map((m) => ({
      id: m.id, dir: m.dir, box: m.box, at: m.at, from: m.from_name || m.from_addr, fromAddr: m.from_addr, to: m.to_addr, subject: m.subject, peer: m.peer,
      read: m.dir === 'out' || !!m.read_at, replied: m.dir === 'in' && (last.get(m.peer) ?? 0) > Date.parse(m.at),
    })) });
  }

  if (action === 'mail_thread') {
    const peer = str(b.peer, 200).toLowerCase();
    if (!ADDR.test(peer)) return json({ ok: true, mails: [] });
    const list = (await rows<KeptRow>(own + '&select=*&peer=eq.' + encodeURIComponent(peer) + '&box=neq.automatiques&order=at.desc&limit=40')).reverse();
    return json({ ok: true, mails: list.map((m) => ({ id: m.id, dir: m.dir, box: m.box, at: m.at, from: m.from_name || m.from_addr, fromAddr: m.from_addr, to: m.to_addr, subject: m.subject, peer: m.peer })) });
  }

  if (action === 'mail_get') {
    const id = str(b.id, 80);
    // only a mail of this store: the same account holds the mail of Jehre and of the other domains
    const row = ID.test(id) ? (await rows<KeptRow>(own + '&select=*&id=eq.' + id))[0] : undefined;
    if (!row) return json({ ok: false, message: 'Courriel introuvable.' }, 404);
    const base = (row.dir === 'out' ? '/emails/' : '/emails/receiving/') + id;
    const r = await resend(RESEND_READ, base);
    if (!r.ok) return json({ ok: false, message: 'Ce courriel n’a pas pu être ouvert.' }, 502);
    const m = await r.json() as Obj;
    let files: { name: string; url: string; size: number }[] = [];
    const a = await resend(RESEND_READ, base + '/attachments');
    if (a.ok) files = (((await a.json()) as { data?: Obj[] }).data ?? []).map((x) => ({ name: str(x.filename, 200) || 'pièce jointe', url: str(x.download_url, 2000), size: Number(x.size) || 0 })).filter((x) => /^https:\/\//i.test(x.url));
    if (row.dir === 'in' && !row.read_at) await svc('/rest/v1/' + own + '&id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ read_at: new Date().toISOString() }) });
    const hd = isObj(m.headers) ? m.headers : {};
    const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => str(x, 200)).filter(Boolean);
    return json({ ok: true, mail: {
      id, dir: row.dir, box: row.box, from: str(m.from, 300), to: list(m.to), cc: list(m.cc), replyTo: list(m.reply_to), subject: str(m.subject, 300), at: iso(str(m.created_at, 40)),
      text: typeof m.text === 'string' ? m.text.slice(0, 200000) : '', html: typeof m.html === 'string' ? m.html.slice(0, 500000) : '',
      messageId: str(m.message_id, 300) || str(hd['message-id'], 300), status: row.dir === 'out' ? str(m.last_event, 40) : '', files,
    } });
  }

  if (action === 'mail_move') {
    const id = str(b.id, 80), box = str(b.box, 20);
    if (!ID.test(id) || !IN_BOXES.includes(box)) return json({ ok: false, message: 'Dossier inconnu.' }, 400);
    const r = await svc('/rest/v1/' + own + '&dir=eq.in&id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ box, box_set: true }) });
    if (!r.ok || !((await r.json()) as unknown[]).length) return json({ ok: false, message: 'Le courriel n’a pas pu être déplacé.' }, 500);
    return json({ ok: true });
  }

  if (action === 'mail_send') {
    const who = str(b.from, 20), addr = who + '@' + S.domain;
    const to = str(b.to, 200).replace(/^.*<([^<>]+)>\s*$/, '$1').trim().toLowerCase();
    const subject = str(b.subject, 300).replace(/[\r\n\t]+/g, ' '), text = typeof b.text === 'string' ? b.text.slice(0, 50000) : '', html = typeof b.html === 'string' ? b.html.slice(0, 200000) : '';
    if (!S.senders.includes(who)) return json({ ok: false, message: 'Choisissez une adresse de la boutique.' }, 400);
    if (!MAIL_RE.test(to)) return json({ ok: false, message: 'L’adresse du destinataire n’est pas valide.' }, 400);
    if (!subject || !text.trim()) return json({ ok: false, message: 'Un objet et un message.' }, 400);
    const files: { filename: string; content: string }[] = [];
    let bytes = 0;
    const given = Array.isArray(b.files) ? b.files : [];
    if (given.length > 5) return json({ ok: false, message: '5 pièces jointes au plus.' }, 400);
    for (const f of given as Obj[]) {
      const filename = str(f?.name, 200).replace(/[\\/\r\n\t"<>:|?*]+/g, ' ').trim();
      const content = typeof f?.data === 'string' ? f.data.replace(/^data:[^,]*,/, '') : '';
      if (!filename || !content || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) return json({ ok: false, message: 'Une pièce jointe n’a pas pu être lue.' }, 400);
      bytes += Math.floor(content.length * 3 / 4);
      files.push({ filename, content });
    }
    if (bytes > 15 * 1024 * 1024) return json({ ok: false, message: 'Les pièces jointes dépassent 15 Mo.' }, 400);
    // the message answered, as « <id@host> » only: nothing else may slip into the headers
    const ref0 = str(b.inReplyTo, 300).replace(/^<|>$/g, ''), ref = /^[^<>\s]+$/.test(ref0) ? '<' + ref0 + '>' : '';
    const r = await resend(RESEND_SEND, '/emails', { method: 'POST', body: JSON.stringify({
      from: `${S.name} <${addr}>`, to: [to], subject, text, ...(html ? { html } : {}), reply_to: [addr],
      ...(ref ? { headers: { 'In-Reply-To': ref, References: ref } } : {}),
      ...(files.length ? { attachments: files } : {}),
    }) });
    if (!r.ok) { console.error('boutique-mail: send', r.status, (await r.text().catch(() => '')).slice(0, 300)); return json({ ok: false, message: 'Le courriel n’est pas parti. Réessayez.' }, 502); }
    const sent = await r.json().catch(() => ({})) as Obj;
    // at once in « Envoyés », for good (box_set: the next sort leaves it there)
    if (typeof sent.id === 'string') await upsert('ext_mail', [{ id: sent.id, site, dir: 'out', at: new Date().toISOString(), from_addr: addr, from_name: S.name, to_addr: [to], subject, box: 'envoyes', box_set: true, peer: to }]);
    return json({ ok: true });
  }

  return json({ ok: false, message: 'Action inconnue.' }, 400);
});
