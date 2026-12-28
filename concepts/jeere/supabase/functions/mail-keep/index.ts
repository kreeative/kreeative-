// Jehre — Edge Function `mail-keep`: keeps a copy of the e-mails of @jehre.com and of The Ivory Sukundu. Resend erases
// their content after about 30 days; without a copy, « Courriels » can no longer open them.
//
//   Called every hour by pg_cron (job « jehre-mail-copies ») with the header x-jeere-cron = public.jeere_cron.secret.
//   body: { days? } how far back to look (2 by default, 31 at most: the first copy). Answers at once, works after.
// What is kept: every mail received, and what a person wrote (bonjour@, contact@, or from the store's dashboard).
// Never the automatic e-mails: they carry sign-in codes. The files go to the private bucket « mail-files ».
//
//   Called by « Courriels » when Resend no longer has a mail: { action: 'get', door: 'atlas' | 'tishe', id } with the
//   session of the person. Who may read is decided by the mailbox's own function (« atlas »: support and above, code of
//   the day; « boutique-mail »: the founder), asked with that same session. → { mail } or { code: 'expired' }
// Secrets: RESEND_FULL_KEY (reads). verify_jwt = false.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const READ_KEY = Deno.env.get('RESEND_FULL_KEY') || Deno.env.get('RESEND_API_KEY') || '';
const MAX = 45;                       // mails copied in one run
const FILE_MAX = 10 * 1024 * 1024;

type Obj = Record<string, unknown>;
type Dir = 'in' | 'out';
interface Kept { name: string; path: string; size: number }
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const svc = (path: string, init: RequestInit = {}) => fetch(URL_ + path, { ...init, headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
async function rows<T = Obj>(path: string): Promise<T[]> { const r = await svc('/rest/v1/' + path); if (!r.ok) throw new Error('db ' + r.status); return (await r.json()) as T[]; }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function sameSecret(got: string | null, want: string): boolean {
  if (!want) return false;
  const a = new TextEncoder().encode(got ?? ''), b = new TextEncoder().encode(want);
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a[i] ?? 0) ^ b[i];
  return d === 0;
}
/** One call a second at most: Resend allows two, and the e-mails of the shops leave by the same account. */
async function resend(path: string): Promise<Response> {
  await sleep(1000);
  const go = () => fetch('https://api.resend.com' + path, { headers: { Authorization: 'Bearer ' + READ_KEY } });
  const r = await go();
  if (r.status !== 429) return r;
  await sleep(3000);
  return go();
}

const addrOf = (v: string) => { const m = /<([^<>]+)>/.exec(v); return (m ? m[1]! : v).trim().toLowerCase(); };
const OURS = /@(jehre|theivorysukundu)\.com$/;
// the same words as « atlas » (sortOut): what leaves by itself
const AUTO = /^(votre code|bienvenue sur jehre|votre fiche|finalisez votre inscription|black friday|rappel\b|nouveau rendez-vous|nouveau message|nouvelle commande|votre commande|votre rendez-vous|votre demande de rendez-vous|rendez-vous confirmé|votre modèle|votre boutique|paiement (non )?reçu|ton amie|à faire|\[test\]|your sign-in link|your order|welcome to|a little something)|vous invite sur «/i;
/** Resend writes « 2026-12-11 10:41:01.296+00 »: an ISO date for Date.parse and Postgres */
const iso = (v: string) => { const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(\.\d+)?(.*)$/.exec(v.trim()); if (!m) return v; const z = (m[4] || 'Z').replace(/^\+00(:?00)?$/, 'Z'); return `${m[1]}T${m[2]}${(m[3] ?? '').slice(0, 4)}${z}`; };

/** The mails to keep in one page of the list. */
async function wanted(dir: Dir, page: Obj[]): Promise<Obj[]> {
  const ok = page.filter((m) => /^[\w-]{1,80}$/.test(str(m.id, 80)));
  let list: Obj[];
  if (dir === 'in') list = ok.filter((m) => [m.to, m.cc].flat().some((a) => OURS.test(addrOf(str(a, 200)))));
  else {
    const other: Obj[] = [];
    list = ok.filter((m) => {
      const from = str(m.from, 300), f = addrOf(from);
      if (/@theivorysukundu\.com$/.test(f)) other.push(m);
      return /^(bonjour|contact)@jehre\.com$/.test(f) && !/\(via jehre\)/i.test(from) && !AUTO.test(str(m.subject, 300));
    });
    // the store's: only what was written from its dashboard
    if (other.length) {
      const hand = new Set((await rows<{ id: string }>('ext_mail?select=id&box=eq.envoyes&id=in.(' + other.map((m) => m.id).join(',') + ')')).map((x) => x.id));
      list.push(...other.filter((m) => hand.has(String(m.id))));
    }
  }
  if (!list.length) return [];
  const have = new Set((await rows<{ id: string }>('mail_copies?select=id&id=in.(' + list.map((m) => m.id).join(',') + ')')).map((x) => x.id));
  return list.filter((m) => !have.has(String(m.id)));
}

/** The files of one mail, copied to the private bucket. Null: one could not be copied, the mail is tried again later. */
async function keepFiles(id: string, base: string): Promise<Kept[] | null> {
  const a = await resend(base + '/attachments');
  if (!a.ok) return a.status === 404 ? [] : null;
  const out: Kept[] = [];
  const list = ((await a.json()) as { data?: Obj[] }).data ?? [];
  for (const [n, x] of list.slice(0, 15).entries()) {
    const url = str(x.download_url, 3000), name = str(x.filename, 200) || 'pièce jointe', size = Number(x.size) || 0;
    if (!/^https:\/\//i.test(url) || size > FILE_MAX) { out.push({ name, path: '', size }); continue; }
    const f = await fetch(url);
    if (!f.ok) return null;
    const data = await f.arrayBuffer();
    if (data.byteLength > FILE_MAX) { out.push({ name, path: '', size: data.byteLength }); continue; }
    const path = id + '/' + n;
    // never served as a page: a received file could hold a script
    const up = await svc('/storage/v1/object/mail-files/' + path, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }, body: data });
    if (!up.ok) { console.error('mail-keep: file', up.status); return null; }
    out.push({ name, path, size: data.byteLength });
  }
  return out;
}

async function keep(dir: Dir, id: string): Promise<boolean> {
  const base = (dir === 'out' ? '/emails/' : '/emails/receiving/') + id;
  const r = await resend(base);
  if (!r.ok) return false;
  const m = await r.json() as Obj;
  const files = await keepFiles(id, base);
  if (!files) return false;
  const hd = isObj(m.headers) ? m.headers : {};
  const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => str(x, 200)).filter(Boolean);
  const at = iso(str(m.created_at, 40));
  // Postgres keeps no NUL character in a jsonb
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.split(String.fromCharCode(0)).join('').slice(0, max) : '');
  const mail = {
    from: clean(m.from, 300), to: list(m.to), cc: list(m.cc), replyTo: list(m.reply_to), subject: clean(m.subject, 300), at,
    text: clean(m.text, 200000), html: clean(m.html, 500000), messageId: str(m.message_id, 300) || str(hd['message-id'], 300), status: dir === 'out' ? str(m.last_event, 40) : '',
  };
  const s = await svc('/rest/v1/mail_copies', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id, dir, at, mail, files }) });
  if (!s.ok) console.error('mail-keep: save', s.status, (await s.text().catch(() => '')).slice(0, 200));
  return s.ok;
}

async function run(days: number) {
  const since = Date.now() - days * 864e5;
  let kept = 0, missed = 0;
  for (const dir of ['in', 'out'] as const) {
    let after = '';
    for (let n = 0; n < 20 && kept + missed < MAX; n++) {
      const r = await resend((dir === 'in' ? '/emails/receiving' : '/emails') + '?limit=100' + (after ? '&after=' + encodeURIComponent(after) : ''));
      if (!r.ok) { console.error('mail-keep: list', dir, r.status); break; }
      const j = await r.json() as { data?: Obj[]; has_more?: boolean };
      const page = j.data ?? [], last = page[page.length - 1];
      for (const m of await wanted(dir, page.filter((x) => Date.parse(iso(str(x.created_at, 40))) >= since))) {
        if (kept + missed >= MAX) break;
        if (await keep(dir, String(m.id))) kept++; else missed++;
      }
      if (!last || !j.has_more || Date.parse(iso(str(last.created_at, 40))) < since) break;
      after = str(last.id, 80);
    }
  }
  console.log('mail-keep:', kept, 'gardés,', missed, 'à reprendre');
}

/** The e-mail of the person if this mailbox is theirs, asked to the mailbox's own function with their session. */
async function allowed(door: string, token: string): Promise<string | null> {
  const ask = async (fn: string, body: Obj): Promise<Obj | null> => {
    const r = await fetch(URL_ + '/functions/v1/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    const j = r.ok ? await r.json().catch(() => null) as Obj | null : null;
    return j?.ok === true ? j : null;
  };
  if (door === 'tishe') return (await ask('boutique-mail', { site: 'tishe', action: 'mail_thread', peer: '' })) ? 'fondatrice' : null;
  const me = await ask('atlas', { action: 'me' });
  return me && ['fondatrice', 'admin', 'support'].includes(String(me.role)) ? str(me.email) : null;
}
async function get(req: Request, b: Obj): Promise<Response> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''), id = str(b.id, 80), door = str(b.door, 10);
  if (!token || !/^[\w-]{1,80}$/.test(id) || !['atlas', 'tishe'].includes(door)) return json({ ok: false }, 400);
  const who = await allowed(door, token);
  if (!who) return json({ ok: false, code: 'denied' }, 403);
  // only a mail of that mailbox
  const own = (await rows<{ dir: Dir; box: string; at: string }>((door === 'tishe' ? 'ext_mail?site=eq.tishe&' : 'atlas_mail?') + 'select=dir,box,at&id=eq.' + id))[0];
  if (!own) return json({ ok: false, code: 'unknown' }, 404);
  const c = (await rows<{ mail: Obj; files: Kept[] }>('mail_copies?select=mail,files&id=eq.' + id))[0];
  const old = Date.now() - Date.parse(own.at) > 29 * 864e5;
  if (!c && !old) return json({ ok: false, code: 'missing' }, 404);
  if (own.dir === 'in') {
    if (door === 'tishe') await svc('/rest/v1/ext_mail?site=eq.tishe&read_at=is.null&id=eq.' + id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ read_at: new Date().toISOString() }) });
    else await svc('/rest/v1/atlas_mail_read', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ id, by: who }) });
  }
  if (!c) return json({ ok: false, code: 'expired' }, 410);
  // the links of the files open for an hour, as downloads
  const files: { name: string; url: string; size: number }[] = [];
  for (const f of c.files) {
    if (!f.path) continue;
    const s = await svc('/storage/v1/object/sign/mail-files/' + f.path, { method: 'POST', body: JSON.stringify({ expiresIn: 3600 }) });
    const u = s.ok ? str((await s.json() as Obj).signedURL, 2000) : '';
    if (u) files.push({ name: f.name, url: URL_ + '/storage/v1' + u + '&download=' + encodeURIComponent(f.name), size: f.size });
  }
  return json({ ok: true, mail: { ...c.mail, id, dir: own.dir, box: own.box, files } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  let b: Obj = {};
  try { const x = await req.json(); if (isObj(x)) b = x; } catch { /* empty */ }
  if (b.action === 'get') return get(req, b).catch((e) => { console.error('mail-keep: get', String(e)); return json({ ok: false }, 500); });
  if (!READ_KEY) return json({ ok: false, code: 'config' }, 500);
  const cfg = await rows<{ secret: string }>('jeere_cron?select=secret&id=eq.1').catch(() => []);
  if (!sameSecret(req.headers.get('x-jeere-cron'), typeof cfg[0]?.secret === 'string' ? cfg[0].secret : '')) return json({ ok: false, code: 'forbidden' }, 403);
  const work = run(Math.min(31, Math.max(1, Number(b.days) || 2))).catch((e) => console.error('mail-keep:', String(e)));
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); else await work;
  return json({ ok: true });
});
