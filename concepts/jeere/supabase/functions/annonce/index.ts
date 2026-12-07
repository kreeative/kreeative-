// Jehre — Edge Function `annonce`: one e-mail to a list of people, from Jehre's address, through Resend (RESEND_API_KEY).
// For the team only: the header x-jeere-cron must carry the secret of public.jeere_cron. Nothing is saved.
//   POST { from, subject, html, text, tag, to: [{ email, name }] } → { ok, sent, failed: [email] }
// In html and text, {{HELLO}} becomes « Bonjour Prénom, » (or « Bonjour, » without a name).
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const SECRET = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const ALLOWED_FROM = /<(bonjour|contact)@jehre\.com>$/;
type Obj = Record<string, unknown>;
// a secret compared in constant time (no early exit on the first different character): `want` is the real one
function sameSecret(got: string | null, want: string): boolean {
  if (!want) return false;
  const a = new TextEncoder().encode(got ?? ''), b = new TextEncoder().encode(want);
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a[i] ?? 0) ^ b[i];
  return d === 0;
}
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const cfg = await fetch(SUPABASE_URL + '/rest/v1/jeere_cron?select=secret&id=eq.1', { headers: { apikey: SECRET, Authorization: 'Bearer ' + SECRET } }).then((r) => (r.ok ? r.json() : [])).catch(() => []) as Obj[];
  const want = cfg[0] && typeof cfg[0].secret === 'string' ? cfg[0].secret : '';
  if (!sameSecret(req.headers.get('x-jeere-cron'), want)) return json({ ok: false, code: 'forbidden' }, 403);
  if (!RESEND_KEY) return json({ ok: false, code: 'no_resend' }, 503);
  const b = await req.json().catch(() => ({})) as Obj;
  const from = String(b.from ?? ''), subject = String(b.subject ?? ''), html = String(b.html ?? ''), text = String(b.text ?? ''), tag = String(b.tag ?? 'annonce').replace(/[^\w-]/g, '');
  const to = (Array.isArray(b.to) ? b.to : []) as Obj[];
  if (!ALLOWED_FROM.test(from) || !subject || !html || !text || !to.length || to.length > 500) return json({ ok: false, code: 'input' }, 400);
  const emails = to.map((p) => {
    const email = String(p.email ?? '').trim().toLowerCase(), name = String(p.name ?? '').trim().slice(0, 40);
    const hello = name ? 'Bonjour ' + name + ',' : 'Bonjour,';
    return { from, to: [email], subject, html: html.replaceAll('{{HELLO}}', esc(hello)), text: text.replaceAll('{{HELLO}}', hello), reply_to: 'bonjour@jehre.com', tags: [{ name: 'type', value: tag }] };
  }).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.to[0]));
  let sent = 0; const failed: string[] = [];
  for (let i = 0; i < emails.length; i += 100) {
    const part = emails.slice(i, i + 100);
    const r = await fetch('https://api.resend.com/emails/batch', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': tag + '-' + i }, body: JSON.stringify(part) }).catch(() => null);
    if (r && r.ok) sent += part.length; else failed.push(...part.map((e) => e.to[0]));
  }
  return json({ ok: !failed.length, sent, failed });
});
