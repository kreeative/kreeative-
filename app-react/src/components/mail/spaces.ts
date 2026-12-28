import { atlas, type AtlasAnswer } from '@/lib/atlas';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from '@/lib/supabase';

/* The mailboxes « Courriels » can show (./Mail.tsx): each has its own server door, its own addresses, its own drafts and
   its own look for what leaves. Nothing passes from one to the other. */
export interface MailSpace {
  /** who writes, on what was sent (« Jehre ») */
  name: string;
  domain: string;
  /** the mailbox, for the copies kept past 30 days (function « mail-keep ») */
  door: 'atlas' | 'tishe';
  /** the addresses one writes from (before the @), the usual one first */
  senders: string[];
  /** where the drafts are kept in this browser */
  draftsKey: string;
  /** a new message begins with it */
  hello: string;
  /** the line above the quoted message */
  wrote: (at: string, name: string) => string;
  /** the e-mail as it leaves */
  html: (text: string) => string;
  /** status, teammate and notes beside a conversation (Atlas) */
  followed: boolean;
  call: <T = Record<string, unknown>>(action: string, body?: Record<string, unknown>) => Promise<AtlasAnswer<T>>;
}

/** The copy of a mail Resend has already erased (after about 30 days); « expired »: no copy was kept. */
export async function mailCopy<T>(door: MailSpace['door'], id: string): Promise<{ mail?: T; expired?: boolean }> {
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return {};
    const r = await fetch(`${SUPABASE_URL}/functions/v1/mail-keep`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'get', door, id }) });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; mail?: T; code?: string } | null;
    return j?.ok && j.mail ? { mail: j.mail } : { expired: j?.code === 'expired' };
  } catch { return {}; }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const paragraphs = (text: string, style: string) => text.trim().split(/\n{2,}/).map((p) => `<p style="${style}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
const at = (v: string, lang: string) => { const d = new Date(v); return Number.isNaN(+d) ? '' : d.toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' }); };

// Poppins declared directly (no stylesheet to wait for: the text shows at once, in the preview and the mail read too)
const face = (w: number, f: string) => `@font-face{font-family:Poppins;font-style:normal;font-weight:${w};font-display:swap;src:url(https://fonts.gstatic.com/s/poppins/v24/${f}.woff2) format('woff2')}`;
export const POPPINS = face(400, 'pxiEyp8kv8JHgFVrJJfecnFHGPc') + face(600, 'pxiByp8kv8JHgFVrLEj6Z1xlFd2JQEk') + face(700, 'pxiByp8kv8JHgFVrLCz7Z1xlFd2JQEk');

/** Jehre's e-mails: Poppins, the bright rainbow « ombré » with the name Jehre in white on top
 *  (public/img/email/entete-fondu.png: no edge, it melts into the white; no cloud), the text in paragraphs. */
function jehreHtml(text: string): string {
  const body = paragraphs(text, 'margin:0 0 14px;font-size:15px;line-height:1.6;color:#333333;');
  const font = POPPINS + 'body,td,p,a,b,span{font-family:Poppins,Arial,Helvetica,sans-serif!important}';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${font}</style></head><body style="margin:0;padding:0;background:#FFFFFF;font-family:Poppins,Arial,Helvetica,sans-serif;color:#141414;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0 0 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td style="line-height:0;font-size:0;"><img src="https://admin.jehre.com/img/email/entete-fondu.png" width="560" height="145" alt="Jehre" style="display:block;width:100%;height:auto;border:0;"></td></tr><tr><td style="padding:12px 20px 0;">${body}</td></tr></table></td></tr></table></body></html>`;
}

/** The mail of @jehre.com (Atlas): the « atlas » function. */
export const JEHRE_MAIL: MailSpace = {
  name: 'Jehre', domain: 'jehre.com', door: 'atlas', senders: ['bonjour', 'contact'], draftsKey: 'jeere-atlas-brouillons', followed: true,
  hello: 'Bonjour,\n\n', wrote: (v, n) => `Le ${at(v, 'fr-FR')}, ${n} a écrit :`,
  html: jehreHtml, call: atlas,
};

/** The store's e-mails, as its site already sends them (its repository, api/_lib/templates.ts): ivory page, espresso
 *  type, its name on top, its links at the bottom. */
function tisheHtml(text: string): string {
  const site = 'https://www.theivorysukundu.com', sans = "'Helvetica Neue',Helvetica,Arial,sans-serif", serif = "Georgia,'Times New Roman',serif";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;padding:0;background:#FAF7F3;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F3"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:${sans}"><tr><td style="padding:0 0 28px;border-bottom:1px solid #e7dfd8"><a href="${site}" style="font-family:${serif};font-size:13px;letter-spacing:4px;text-transform:uppercase;color:#1B1113;text-decoration:none">The Ivory Sukundu</a></td></tr><tr><td style="padding:32px 0 12px;font-family:${sans}">${paragraphs(text, 'margin:0 0 16px;font-size:15px;line-height:1.75;color:#1B1113')}</td></tr><tr><td style="padding:28px 0 0;border-top:1px solid #e7dfd8;font-size:12px;line-height:1.7;color:#6e6466"><a href="${site}" style="color:#6e6466;text-decoration:none">theivorysukundu.com</a> · <a href="https://www.instagram.com/theivorysukundu" style="color:#6e6466;text-decoration:none">Instagram</a> · <a href="https://www.tiktok.com/@theivorysukundu" style="color:#6e6466;text-decoration:none">TikTok</a></td></tr></table></td></tr></table></body></html>`;
}

/** The mail of @theivorysukundu.com only: the « boutique-mail » function, for the founder. */
export const TISHE_MAIL: MailSpace = {
  name: 'The Ivory Sukundu', domain: 'theivorysukundu.com', door: 'tishe', senders: ['hello', 'orders', 'management'], draftsKey: 'jeere-tishe-brouillons', followed: false,
  // its customers read English, like its site
  hello: 'Hello,\n\n', wrote: (v, n) => `On ${at(v, 'en-CA')}, ${n} wrote:`,
  html: tisheHtml,
  async call<T>(action: string, body: Record<string, unknown> = {}): Promise<AtlasAnswer<T>> {
    try {
      const { data } = await supabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return { ok: false, code: 'login', message: 'Connectez-vous.' };
      const r = await fetch(`${SUPABASE_URL}/functions/v1/boutique-mail`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ site: 'tishe', action, ...body }) });
      const j = (await r.json().catch(() => null)) as AtlasAnswer<T> | null;
      return j ?? { ok: false, message: 'Le serveur n’a pas répondu.' };
    } catch { return { ok: false, message: 'La connexion a été coupée. Réessayez.' }; }
  },
};
