// Jehre — Edge Function `studio-forms`: the e-mail that tells a store a form of her Studio site was sent.
// On since 22 Dec 2026 (the owner's go). The published page calls it only when its form has
// « Recevoir par e-mail » AND the Studio's own FORM_MAIL is on (app-react/src/lib/studio/widgets.ts).
//   POST { action: 'notify', entry: '<uuid>' } → { ok, sent }
// The entry must exist (studio_form_submit wrote it: limits and rate limit there), be under 10 minutes old and not yet
// notified; its form must say « Recevoir par e-mail » in the PUBLISHED site. The e-mail goes to the store's owner's
// address, from bonjour@jehre.com, in Poppins with the rainbow header that fades into white (img/email/entete-fondu.png). Once.
const FORM_MAIL = true;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const SECRET = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = 'Jehre <bonjour@jehre.com>';
type Obj = Record<string, unknown>;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json', ...cors } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const H = { apikey: SECRET, Authorization: 'Bearer ' + SECRET };
const rows = (path: string): Promise<Obj[]> => fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: H }).then((r) => (r.ok ? r.json() : [])).catch(() => []);

/** the e-mail: Poppins, the rainbow header, her answers, a link to the Studio */
export function mailHtml(o: { store: string; form: string; page: string; data: Record<string, string>; files: string[]; link: string }): string {
  const lines = Object.entries(o.data).map(([k, v]) => '<tr><td style="padding:0 0 12px"><p style="margin:0;font-size:12px;color:#8A8A8A">' + esc(k.trim()) + '</p>'
    + '<p style="margin:2px 0 0;font-size:15px;line-height:1.5;color:#141414;white-space:pre-wrap">' + esc(v) + '</p></td></tr>').join('');
  const files = o.files.length ? '<tr><td style="padding:0 0 12px"><p style="margin:0;font-size:12px;color:#8A8A8A">Fichiers</p><p style="margin:2px 0 0;font-size:15px;color:#141414">' + o.files.map(esc).join(', ') + '</p></td></tr>' : '';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@import url(\'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap\');body,td,p,a,b,span{font-family:Poppins,Arial,Helvetica,sans-serif!important}</style></head>'
    + '<body style="margin:0;padding:0;background:#FFFFFF;color:#141414;font-family:Poppins,Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0 0 24px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr><td style="line-height:0;font-size:0"><img src="https://admin.jehre.com/img/email/entete-fondu.png" width="560" height="150" alt="Jehre" style="display:block;width:100%;height:auto;border:0"></td></tr>'
    + '<tr><td style="padding:12px 20px 0;font-size:15px;line-height:1.6;color:#333333">'
    + '<p style="margin:0 0 6px"><b style="font-weight:600;color:#141414">Nouveau message</b> · ' + esc(o.form) + '</p>'
    + '<p style="margin:0 0 18px;font-size:13px;color:#8A8A8A">' + esc(o.store) + (o.page ? ' · ' + esc(o.page) : '') + '</p>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + lines + files + '</table>'
    + '<p style="margin:8px 0 0"><a href="' + esc(o.link) + '" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#141414;color:#FFFFFF;text-decoration:none;font-weight:600">Voir les entrées</a></p>'
    + '<p style="margin:22px 0 0;font-size:13px;color:#8A8A8A">Jehre · jehre.com</p>'
    + '</td></tr></table></td></tr></table></body></html>';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const b = await req.json().catch(() => ({})) as Obj;
  if (b.action !== 'notify' || typeof b.entry !== 'string' || !/^[0-9a-f-]{36}$/i.test(b.entry)) return json({ ok: false, code: 'input' }, 400);
  if (!FORM_MAIL) return json({ ok: true, sent: false });
  if (!SECRET || !RESEND_KEY) return json({ ok: false, code: 'config' }, 503);
  const e = (await rows('studio_form_entries?select=id,site_id,form,form_name,page,data,files,created_at,notified_at&id=eq.' + b.entry))[0];
  if (!e || e.notified_at || Date.now() - Date.parse(String(e.created_at)) > 10 * 60e3) return json({ ok: true, sent: false });
  const site = (await rows('studio_sites?select=id,store_id,published_doc&id=eq.' + e.site_id))[0];
  const node = ((site?.published_doc as Obj | undefined)?.nodes as Obj | undefined)?.[String(e.form)] as Obj | undefined;
  if (!site || !(node?.widget as Obj | undefined)?.mail) return json({ ok: true, sent: false });
  const store = (await rows('stores?select=owner,slug,fiche&id=eq.' + site.store_id))[0];
  const owner = store?.owner ? await fetch(SUPABASE_URL + '/auth/v1/admin/users/' + store.owner, { headers: H }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Obj | null : null;
  const to = String(owner?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json({ ok: true, sent: false });
  // once: the entry is marked first (a second call finds it notified)
  const mark = await fetch(SUPABASE_URL + '/rest/v1/studio_form_entries?id=eq.' + e.id + '&notified_at=is.null', { method: 'PATCH', headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ notified_at: new Date().toISOString() }) }).then((r) => (r.ok ? r.json() : [])).catch(() => []) as Obj[];
  if (!mark.length) return json({ ok: true, sent: false });
  const storeName = String(((store?.fiche as Obj | undefined)?.store as Obj | undefined)?.name ?? store?.slug ?? 'Votre boutique');
  const form = String(e.form_name || 'Formulaire');
  const data = (e.data && typeof e.data === 'object' ? e.data : {}) as Record<string, string>;
  const files = (Array.isArray(e.files) ? e.files : []).map((f) => String((f as Obj)?.name ?? '')).filter(Boolean);
  const link = 'https://admin.jehre.com/studio/' + String(site.id) + '/';
  const text = 'Nouveau message · ' + form + '\n' + storeName + (e.page ? ' · ' + e.page : '') + '\n\n' + Object.entries(data).map(([k, v]) => k.trim() + ' : ' + v).join('\n') + (files.length ? '\nFichiers : ' + files.join(', ') : '') + '\n\nVoir les entrées : ' + link;
  const reply = Object.entries(data).find(([k, v]) => /mail/i.test(k) && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v))?.[1];
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': 'studio-form-' + e.id },
    body: JSON.stringify({ from: FROM, to: [to], subject: 'Nouveau message · ' + form, html: mailHtml({ store: storeName, form, page: String(e.page ?? ''), data, files, link }), text, reply_to: reply ?? 'bonjour@jehre.com', tags: [{ name: 'type', value: 'studio-form' }] }),
  }).catch(() => null);
  return json({ ok: !!r?.ok, sent: !!r?.ok });
});
