import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

/* Mobile money paid automatically with Jèko (Côte d'Ivoire), through the `jeko` function: the store links its OWN
   Jèko account to Jehre (she accepts in the Jèko app), her customers pay on Jèko's page, the order is paid on its
   own. The function checks the store is hers; the keys never reach the browser. */

export type JekoState = 'loading' | 'soon' | 'off' | 'demande' | 'pending' | 'on' | 'refuse' | 'expire';
export interface JekoStatus { ok: boolean; configured?: boolean; state?: JekoState; phone?: string; name?: string; redirectUrl?: string; message?: string; code?: string }

export async function jekoCall(body: Record<string, unknown>): Promise<JekoStatus> {
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, code: 'login', message: 'Connectez-vous à votre compte Jehre.' };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/jeko`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return ((await r.json().catch(() => null)) ?? { ok: false, message: 'Jèko n’a pas répondu.' }) as JekoStatus;
  } catch { return { ok: false, message: 'Pas de connexion internet.' }; }
}
export const jekoStatus = (storeId: string) => jekoCall({ action: 'status', storeId });
export const jekoLink = (storeId: string, phone: string) => jekoCall({ action: 'link', storeId, phone });
export const jekoRefresh = (storeId: string) => jekoCall({ action: 'refresh', storeId });
export const jekoUnlink = (storeId: string) => jekoCall({ action: 'unlink', storeId });
/** what the card says */
export const JEKO_LABEL: Record<JekoState, string> = { loading: '…', soon: 'Bientôt', off: 'À relier', demande: 'En attente', pending: 'À terminer', on: 'Relié', refuse: 'Refusé', expire: 'Expiré' };
