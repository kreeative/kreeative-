// Jehre — Edge Function `studio-invite` (chantier 9): the e-mail that tells someone she was invited to a Studio site.
// NOT DEPLOYED, and off (INVITE_MAIL = false) until the owner says so: then it answers { ok: true, sent: false } and
// the Studio says « Accès ajouté. Prévenez-la : l'e-mail n'est pas encore activé. ».
//   POST { action: 'invite', site: '<uuid>', email } → { ok, sent }
// Only the team (studio_invite checks it; here: the caller's studio_role is fondatrice, admin or equipe), only for an
// invitation that exists (studio_site_members, written by studio_invite), once per invitation (Idempotency-Key). The
// e-mail goes from bonjour@jehre.com, in Poppins, the rainbow header on top (img/brand/email-header.png, only the name
// Jehre in rainbow), and is never sent without the owner's agreement.
const INVITE_MAIL = false;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const RESEND_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = 'Jehre <bonjour@jehre.com>';
type Obj = Record<string, unknown>;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json', ...cors } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const H = { apikey: SECRET, Authorization: 'Bearer ' + SECRET };
const rows = (path: string): Promise<Obj[]> => fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: H }).then((r) => (r.ok ? r.json() : [])).catch(() => []);

/** the e-mail: Poppins, the rainbow header, who invites, the site, the role, one button */
export function inviteHtml(o: { from: string; site: string; role: 'editeur' | 'lecteur'; url: string }): string {
  const what = o.role === 'lecteur' ? 'le voir et le commenter' : 'le modifier avec elle';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invitation Jehre Studio</title><style>@import url(\'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap\');body,td,p,a,b,span{font-family:Poppins,Arial,Helvetica,sans-serif!important}</style></head>'
    + '<body style="margin:0;padding:0;background:#FFFFFF;color:#141414;font-family:Poppins,Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0 0 24px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px"><tr><td style="line-height:0;font-size:0"><img src="https://jehre.com/img/brand/email-header.png" width="560" height="150" alt="Jehre" style="display:block;width:100%;height:auto;border:0"></td></tr>'
    + '<tr><td style="padding:12px 24px 0;font-size:15px;line-height:1.6;color:#333333">'
    + '<p style="margin:0 0 14px;font-size:20px;line-height:1.35;font-weight:600;color:#141414">' + esc(o.from) + ' vous invite sur « ' + esc(o.site) + ' »</p>'
    + '<p style="margin:0 0 20px">Vous pouvez ' + what + ' dans Jehre Studio. Connectez-vous avec cette adresse e-mail.</p>'
    + '<p style="margin:0 0 22px"><a href="' + esc(o.url) + '" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#141414;color:#FFFFFF;text-decoration:none;font-weight:600">Ouvrir le site</a></p>'
    + '<p style="margin:0;font-size:13px;color:#8A8A8A">Rôle : <b style="font-weight:600;color:#333333">' + (o.role === 'lecteur' ? 'Lecteur' : 'Éditeur') + '</b></p>'
    + '<p style="margin:22px 0 0;font-size:13px;color:#8A8A8A">Jehre · jehre.com</p>'
    + '</td></tr></table></td></tr></table></body></html>';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const b = await req.json().catch(() => ({})) as Obj;
  const site = String(b.site ?? ''), email = String(b.email ?? '').trim().toLowerCase();
  if (b.action !== 'invite' || !/^[0-9a-f-]{36}$/i.test(site) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ ok: false, code: 'input' }, 400);
  if (!INVITE_MAIL) return json({ ok: true, sent: false });
  if (!SECRET || !RESEND_KEY) return json({ ok: false, code: 'config' }, 503);
  const auth = req.headers.get('authorization') ?? '';
  const role = await fetch(SUPABASE_URL + '/rest/v1/rpc/studio_role', { method: 'POST', headers: { apikey: PUBLISHABLE, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_site: site }) })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!['fondatrice', 'admin', 'equipe'].includes(String(role))) return json({ ok: false, code: 'denied' }, 403);
  const inv = (await rows(`studio_site_members?select=site_id,email,role,invited_at,invited_by&site_id=eq.${site}&email=eq.${encodeURIComponent(email)}`))[0];
  if (!inv) return json({ ok: true, sent: false });
  const s = (await rows(`studio_sites?select=id,name&id=eq.${site}`))[0];
  const by = inv.invited_by ? await fetch(SUPABASE_URL + '/auth/v1/admin/users/' + inv.invited_by, { headers: H }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Obj | null : null;
  const first = String((by?.user_metadata as Obj | undefined)?.first_name ?? '').trim() || 'L’équipe Jehre';
  const url = `https://jehre.com/studio/${site}/`;
  const roleName = inv.role === 'lecteur' ? 'lecteur' : 'editeur';
  const siteName = String(s?.name ?? 'un site');
  const text = `${first} vous invite sur « ${siteName} » dans Jehre Studio.\nRôle : ${roleName === 'lecteur' ? 'Lecteur' : 'Éditeur'}\n\nOuvrir le site : ${url}\n\nJehre · jehre.com`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': `studio-invite-${site}-${email}-${String(inv.invited_at)}` },
    body: JSON.stringify({ from: FROM, to: [email], subject: `${first} vous invite sur « ${siteName} »`, html: inviteHtml({ from: first, site: siteName, role: roleName, url }), text, reply_to: 'bonjour@jehre.com', tags: [{ name: 'type', value: 'studio-invite' }] }),
  }).catch(() => null);
  return json({ ok: !!r?.ok, sent: !!r?.ok });
});
