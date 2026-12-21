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
/** « Ambassadrices »: a gain (10 to 20 % of a model, 15 to 25 % of a custom site, by tier) and a withdrawal, as Atlas sees them. */
export interface AtlasPerson { id: string; email: string; name: string }
export interface AtlasEarning {
  id: string; referrer: AtlasPerson; kind: 'modele' | 'site'; client: string; label: string; baseAmount: number; rate: number; amount: number;
  currency: string; status: 'en_attente' | 'disponible' | 'annule'; availableAt: string; createdAt: string; cancelReason?: string | null; note?: string | null; createdBy?: string;
}
export interface AtlasPayout {
  id: string; referrer: AtlasPerson; amount: number; currency: string; method: string; account: string; status: 'demande' | 'paye' | 'annule';
  requestedAt: string; paidAt?: string | null; paidBy?: string | null; reference?: string | null; cancelReason?: string | null;
}
export interface AtlasLive { now: number; today: number; week: number; countries?: { country: string; n: number }[]; points: { lat?: number | null; lon?: number | null; city?: string | null; country?: string | null; at: string; path?: string | null; live?: boolean }[] }

/** A store's sheet in Atlas (action « store »). */
export interface AtlasStoreSheet {
  store: {
    id: string; slug: string; name: string; city: string; whatsapp: string; model: string; currency: string; returns: string; published: boolean;
    publishedAt?: string | null; createdAt: string; updatedAt?: string | null; plan: string; planUntil?: string | null; planPromo?: string | null;
    domain?: string | null; domainStatus?: string | null; domainCheckedAt?: string | null; contactEmail?: string | null; project?: string | null; products: number;
  };
  owner: { id: string; email: string; firstName: string; phone: string; lastSignIn?: string | null };
  orders: { total: number; last: { number: number; status: string; total: number; currency: string; payment_status?: string | null; created_at: string; name?: string | null }[] };
  visits: { week: number; month: number }; carts: number; versions: { id: number; published_at: string }[];
  install: { created_at: string; model: string; paid_at?: string | null; products_count?: number | null; photos_ready?: boolean | null; has_logo?: boolean | null; wishes?: string | null; links?: string | null } | null;
  purchases: { model: string; amount: number; currency: string; at: string; offered: boolean; interac: boolean; install: boolean; installedAt?: string | null }[];
}

/** Her dashboard exactly as she sees it, in a new tab of its own (src/lib/mirror.ts). Returns an error message, or ''. */
export async function openMirror(userId: string, name = ''): Promise<string> {
  const w = window.open('about:blank', '_blank');
  const r = await atlas<{ tokenHash: string; email: string; name: string; canEdit: boolean }>('mirror', { userId });
  if (!r.ok) { w?.close(); return r.message; }
  const h = new URLSearchParams({ miroir: r.tokenHash, m: r.email, n: r.name || name, e: r.canEdit ? '1' : '0' });
  const url = `${window.location.origin}/admin/#${h.toString()}`;
  if (w) { w.opener = null; w.location.href = url; } else window.location.href = url;
  return '';
}
