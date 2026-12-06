'use client';

import { supabase } from './supabase';
import { atlas } from './atlas';
import { readAccount, writeAccount } from './account';

/* Her account's safety: the double check (a code received by e-mail after the password), the devices, and the
   founder's admin space (Atlas) at its own address.

   The double check is kept on the SERVER (migration 20261210100000_jeere_double_verification.sql):
     - public.my_two_factor()            → is it on for me? (readable by a session opened with the password alone)
     - public.set_my_two_factor(p_on)    → on / off; refused unless her session comes from a code received by e-mail
                                           less than 10 minutes ago (the token's « amr » says how it was opened)
     - a RESTRICTIVE rule on every table → a session opened with the password alone reads and writes nothing
                                           while the double check is on.
   Until that migration is applied, my_two_factor() does not exist: the double check is then off for everyone, and
   switching it on says it is not available yet. */

/** How the open session was opened, from its token: ['password'], ['otp'], … */
export async function sessionMethods(): Promise<string[]> {
  try {
    const { data } = await supabase().auth.getSession();
    const t = data.session?.access_token ?? '';
    const part = t.split('.')[1] ?? '';
    const o = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { method?: string }[] };
    return (o.amr ?? []).map((a) => String(a.method ?? ''));
  } catch { return []; }
}
/** A session opened with a code (or a link) received by e-mail. */
export const EMAIL_METHODS = ['otp', 'magiclink', 'recovery', 'invite', 'email/signup'];
export async function sessionHasEmailCode(): Promise<boolean> {
  return (await sessionMethods()).some((m) => EMAIL_METHODS.includes(m));
}

/** Is the double check on for the open session's account? null: the server does not know it (yet). */
export async function twoFactorOn(): Promise<boolean | null> {
  try {
    const { data, error } = await supabase().rpc('my_two_factor');
    if (error) return null;
    return data === true;
  } catch { return null; }
}

export type TwoFactorResult = { ok: true } | { ok: false; text: string };
/** Switches the double check on or off. The session must come from a code received by e-mail just before. */
export async function setTwoFactor(on: boolean): Promise<TwoFactorResult> {
  try {
    const { data, error } = await supabase().rpc('set_my_two_factor', { p_on: on });
    if (error) {
      if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) return { ok: false, text: 'La double vérification n’est pas encore disponible. Réessayez bientôt.' };
      return { ok: false, text: 'Le réglage n’a pas pu être enregistré. Réessayez.' };
    }
    const r = (data ?? {}) as { ok?: boolean; reason?: string };
    if (r.ok) return { ok: true };
    return { ok: false, text: r.reason === 'code' ? 'Confirmez d’abord avec le code reçu par e-mail.' : 'Le réglage n’a pas pu être enregistré. Réessayez.' };
  } catch { return { ok: false, text: 'Pas de connexion avec Jehre. Réessayez.' }; }
}

/** Logs out every device (this one too): the sessions are ended on the server. */
export async function signOutEverywhere(): Promise<boolean> {
  let ok = true;
  try { const { error } = await supabase().auth.signOut({ scope: 'global' }); if (error) ok = false; } catch { ok = false; }
  if (!ok) { try { await supabase().auth.signOut({ scope: 'local' }); } catch { /* the local session goes anyway */ } }
  const acc = readAccount();
  if (acc) writeAccount({ ...acc, loggedIn: false });
  try { window.localStorage.removeItem('jeere-auth-sync'); } catch { /* storage blocked */ }
  return ok;
}

/* ——— Atlas at its own address ——— */
export const ATLAS_HOST = 'admin.jehre.com';
export const ATLAS_URL = `https://${ATLAS_HOST}/`;
/** The page is answered by admin.jehre.com (Atlas at the root). */
export const onAtlasHost = (): boolean => typeof window !== 'undefined' && window.location.hostname === ATLAS_HOST;

/** A member of Atlas's team? Asked to the server (the « atlas » function checks her e-mail in jehre_admins): a
 *  member whose e-mail code is older than 12 hours is still a member. Kept for this tab. */
export async function atlasMember(userId: string): Promise<boolean> {
  if (!userId) return false;
  const key = 'jehre-atlas-member';
  try { const c = window.sessionStorage.getItem(key); if (c === `1:${userId}`) return true; if (c === `0:${userId}`) return false; } catch { /* asked below */ }
  const r = await atlas('me');
  const yes = r.ok || r.code === 'code';
  // a cut connection is not an answer: asked again next time
  if (r.ok || r.code === 'code' || r.code === 'denied' || r.code === 'login') { try { window.sessionStorage.setItem(key, `${yes ? 1 : 0}:${userId}`); } catch { /* not kept */ } }
  return yes;
}

/** « La page demandée avant la connexion »: a path of this site only (never another site). */
export function safeReturn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim();
  if (!/^\/(?![/\\])/.test(v) || /^\/compte(\/|$)/.test(v)) return null;
  return v;
}
