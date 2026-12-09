'use client';

import { SUPABASE_KEY, SUPABASE_URL, supabase } from '@/lib/supabase';

/* Atlas, Jehre's admin space: everything goes through the « atlas » function, which checks the account, its role and
   the e-mail code of less than 12 hours on every call (concepts/jeere/supabase/functions/atlas/index.ts). */
export type AtlasRole = 'fondatrice' | 'admin' | 'support' | 'lecture';
export const ROLE_LABEL: Record<AtlasRole, string> = { fondatrice: 'Fondatrice', admin: 'Administrateur', support: 'Support', lecture: 'Lecture seule' };
export const ROLE_TEXT: Record<AtlasRole, string> = {
  fondatrice: 'Tout, y compris les administrateurs.', admin: 'Comptes, formules, boutiques, suspensions.', support: 'Voir, et envoyer un lien de mot de passe.', lecture: 'Voir seulement.',
};
const RANK: Record<AtlasRole, number> = { fondatrice: 4, admin: 3, support: 2, lecture: 1 };
export const can = (role: AtlasRole, need: AtlasRole): boolean => RANK[role] >= RANK[need];

export type AtlasAnswer<T> = ({ ok: true } & T) | { ok: false; code?: string; message: string; email?: string };
export async function atlas<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<AtlasAnswer<T>> {
  try {
    const { data } = await supabase().auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, code: 'login', message: 'Connectez-vous.' };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/atlas`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...body }) });
    const j = (await r.json().catch(() => null)) as AtlasAnswer<T> | null;
    return j ?? { ok: false, message: 'Le serveur n’a pas répondu.' };
  } catch { return { ok: false, message: 'La connexion a été coupée. Réessayez.' }; }
}

/** promo: still in its free month (until: its end) */
export interface AtlasStore { id: string; slug: string; createdAt?: string; name: string; published: boolean; plan: string; promo: boolean; until?: string | null; domain?: string | null }
export interface AtlasPurchase { id?: string; storeId?: string | null; shop?: string; model: string; amount: number; currency?: string; method?: 'carte' | 'interac'; at: string; install: boolean; installedAt?: string | null }
/** team: a member of Atlas (her own tests), kept out of every figure */
export interface AtlasAccount { id: string; email: string; team?: boolean; firstName: string; phone?: string; source?: string; createdAt: string; lastSignIn?: string | null; verified: boolean; suspended: boolean; stores: AtlasStore[]; purchases: AtlasPurchase[] }
export interface AtlasAdmin { email: string; role: AtlasRole; added_by?: string; added_at: string }
export interface AtlasLog { at: string; actor: string; action: string; target?: string; detail?: Record<string, unknown> }
/** A sponsorship (« 10 % pour toi, 10 % pour ton amie »). Amounts: francs for 'xof', cents for 'cad'. */
export interface AtlasReferral {
  id: string; referrer: { id: string; email: string; name: string }; friend: { id: string; email: string; firstName: string };
  source: 'lien' | 'code' | 'atlas'; createdAt: string; expiresAt: string; status: 'inscrite' | 'achete' | 'credite' | 'annulee' | 'expiree';
  model?: string | null; currency?: string | null; paid?: number | null; boughtAt?: string | null; creditDueAt?: string | null;
  creditAmount?: number | null; creditCurrency?: string | null; creditedAt?: string | null; creditNote?: string | null; cancelReason?: string | null;
}
/** A designer's template, as the team reviews it (Atlas › Templates). shots / files: links signed for one hour. */
export interface AtlasTemplate {
  id: string; name: string; trade: string; kind: 'boutique' | 'rendez-vous'; price: number; demoUrl: string | null; pages: { path: string; name: string; role?: string }[];
  status: 'brouillon' | 'en_attente' | 'valide' | 'refuse'; refusalReason?: string | null;
  test: { url: string; fail: number; warn: number; ok: number; checks?: { id: string; group: string; level: 'ok' | 'fail' | 'warn'; title: string; fix?: string }[] } | null;
  testedAt?: string | null; submittedAt?: string | null; reviewedAt?: string | null; reviewedBy?: string | null; shots: string[]; files?: string | null;
  designer: { id: string; name: string; country: string; portfolio: string; bio?: string; email: string };
}
/** A designer's payout request (Atlas › Retraits): paid by hand by the team. Amounts in F CFA. */
export interface AtlasPayout {
  id: string; amount: number; method: string; account: string; status: 'demande' | 'paye' | 'annule'; requestedAt: string; paidAt?: string | null; paidBy?: string | null;
  reference?: string | null; cancelReason?: string | null; designer: { id: string; name: string; handle?: string; email: string };
}
export interface AtlasLive { now: number; today: number; week: number; countries?: { country: string; n: number }[]; points: { lat?: number | null; lon?: number | null; city?: string | null; country?: string | null; at: string; path?: string | null; live?: boolean }[] }
