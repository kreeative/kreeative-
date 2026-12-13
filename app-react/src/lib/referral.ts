'use client';

import { supabase } from '@/lib/supabase';

/* Le parrainage : « 10 % pour toi, 10 % pour ton amie ».
   L'amie a 10 % sur son modèle si elle l'achète dans les 30 jours qui suivent la création de son compte avec le lien
   (ou le code) de sa marraine ; la marraine gagne 10 % du prix de ce modèle en argent (« Ambassadrices », plus bas), disponibles 14 jours après le
   paiement. Tout est vérifié et appliqué par le serveur (concepts/jeere/supabase/migrations/…_jeere_referrals.sql) :
   ici, on garde le code jusqu'à l'inscription, et on montre où en sont les amies. */

const KEY = 'jeere-ami';
// « ?parrain= » since 13 Dec 2026 (it is a parrainage); the links already shared with « ?ami= » still work
export const REFERRAL_LINK = 'https://jehre.com/compte/?parrain=';
export const referralLink = (code: string) => `${REFERRAL_LINK}${encodeURIComponent(code)}`;

type Source = 'lien' | 'code';
interface Kept { code: string; source: Source; at: number }

/** Un code tel qu'on le tape : minuscules, lettres, chiffres et tirets. */
export const cleanCode = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);

export function readAmi(): Kept | null {
  try {
    const k = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Kept | null;
    // un code gardé plus de 30 jours ne sert plus
    return k && typeof k.code === 'string' && k.code && Date.now() - Number(k.at) < 30 * 864e5 ? k : null;
  } catch { return null; }
}
export function keepAmi(code: string, source: Source) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ code: cleanCode(code), source, at: Date.now() })); } catch { /* elle s'inscrit sans */ }
}
export function forgetAmi() {
  try { window.localStorage.removeItem(KEY); } catch { /* rien de gardé */ }
}

/** Le nom de la marraine pour ce code ; null : code inconnu ; undefined : pas de réponse (réseau). */
export async function lookupReferral(code: string): Promise<string | null | undefined> {
  const c = cleanCode(code);
  if (c.length < 3) return null;
  try {
    const { data, error } = await supabase().rpc('referral_lookup', { p_code: c });
    if (error) return undefined;
    return typeof data === 'string' && data.trim() ? data.trim() : null;
  } catch { return undefined; }
}

let claiming: Promise<void> | null = null;
/** Juste après la création du compte (session ouverte) : le compte est rattaché à sa marraine, une seule fois, puis
 *  le code est oublié. Ne bloque jamais rien : une erreur réseau garde le code pour la prochaine fois. */
export function claimReferral(): Promise<void> {
  const kept = readAmi();
  if (!kept) return Promise.resolve();
  claiming ??= (async () => {
    try {
      const { data, error } = await supabase().rpc('referral_claim', { p_code: kept.code, p_source: kept.source });
      if (error) return;
      const r = data as { ok?: boolean; reason?: string } | null;
      if (r?.ok || (r?.reason && r.reason !== 'login')) forgetAmi();
    } catch { /* gardé pour la prochaine fois */ } finally { claiming = null; }
  })();
  return claiming;
}

/** Son code de marraine (créé à la première demande). */
export async function myReferralCode(): Promise<string | null> {
  try {
    const { data, error } = await supabase().rpc('my_referral_code');
    return !error && typeof data === 'string' && data ? data : null;
  } catch { return null; }
}

export interface ReferralOffer { name: string; expiresAt: string }
/** L'offre de l'amie en cours (page Modèles), ou null. */
export async function myReferralOffer(): Promise<ReferralOffer | null> {
  try {
    const { data, error } = await supabase().rpc('my_referral_offer');
    const o = data as ReferralOffer | null;
    return !error && o && o.name && o.expiresAt && Date.parse(o.expiresAt) > Date.now() ? o : null;
  } catch { return null; }
}

export type ReferralStatus = 'inscrite' | 'achete' | 'credite' | 'annulee' | 'expiree';
export interface Referral {
  id: string; firstName: string; createdAt: string; expiresAt: string;
  emailConfirmedAt: string | null; storeCreatedAt: string | null; boughtAt: string | null; model: string | null;
  creditDueAt: string | null; creditAmount: number | null; creditCurrency: string | null; creditedAt: string | null;
  status: ReferralStatus;
}
/** Ses amies, la plus récente d'abord ; null : pas de réponse. */
export async function myReferrals(): Promise<Referral[] | null> {
  try {
    const { data, error } = await supabase().rpc('my_referrals');
    if (error) return null;
    return Array.isArray(data) ? (data as Referral[]) : [];
  } catch { return null; }
}

const NB = ' ';
/** Un crédit : « 5 000 F » (franc CFA), « 12,00 $ CA » (centimes). */
export function creditMoney(amount: number | null | undefined, currency: string | null | undefined): string {
  const n = Number(amount) || 0;
  if (String(currency || 'xof').toLowerCase() === 'cad') return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100).replace(/[\s  ]/g, NB)}${NB}$${NB}CA`;
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(n)).replace(/[\s  ]/g, NB)}${NB}F`;
}
/** Plusieurs crédits, par monnaie : « 5 000 F · 12,00 $ CA » (« 0 F » quand il n'y en a pas). */
export function creditSum(list: { amount: number | null | undefined; currency: string | null | undefined }[]): string {
  const by: Record<string, number> = {};
  list.forEach((x) => { const c = String(x.currency || 'xof').toLowerCase(); by[c] = (by[c] ?? 0) + (Number(x.amount) || 0); });
  const parts = Object.entries(by).map(([c, n]) => creditMoney(n, c));
  return parts.join(' · ') || creditMoney(0, 'xof');
}

/** « 2 déc. » (l'année quand ce n'est pas celle-ci). */
export function shortDate(v?: string | null): string {
  const d = v ? new Date(v) : null;
  if (!d || Number.isNaN(+d)) return '';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}
/** Jours restants avant une date (0 quand elle est passée). */
export const daysLeft = (v?: string | null): number => (v ? Math.max(0, Math.ceil((Date.parse(v) - Date.now()) / 864e5)) : 0);

/* « Ambassadrices »: her gains in money (10 % of a model bought with her link, 15 % of a custom site), available 14
   days after the payment, and her withdrawals (Wave, Orange Money, MTN, Moov, PayPal, Interac). Read through
   my_earnings(); a withdrawal is asked through request_referral_payout(), which takes all that is available. */
export const MODEL_RATE = 0.10, SITE_RATE = 0.15;
export type PayoutMethod = 'wave' | 'orange' | 'mtn' | 'moov' | 'paypal' | 'interac';
export const METHODS: { id: PayoutMethod; name: string; byMail: boolean }[] = [
  { id: 'wave', name: 'Wave', byMail: false }, { id: 'orange', name: 'Orange Money', byMail: false }, { id: 'mtn', name: 'MTN MoMo', byMail: false },
  { id: 'moov', name: 'Moov Money', byMail: false }, { id: 'paypal', name: 'PayPal', byMail: true }, { id: 'interac', name: 'Interac', byMail: true },
];
export const methodName = (m: string) => METHODS.find((x) => x.id === m)?.name ?? m;
/** How she can withdraw for now: PayPal only (decided by Kelly on 13 Dec 2026, like TikTok). The others come later. */
export const PAYOUT_METHODS: PayoutMethod[] = ['paypal'];
/** The smallest withdrawal: 10 000 F, or 20 $ CA (in cents). */
export const payoutMin = (currency: string) => (currency === 'cad' ? 2000 : 10000);
export interface Balance { currency: string; pending: number; available: number; requested: number; paid: number }
export interface Earning { id: string; kind: 'modele' | 'site'; client: string; label: string; amount: number; currency: string; status: 'en_attente' | 'disponible' | 'annule'; availableAt: string; createdAt: string; cancelReason?: string | null }
export interface Payout { id: string; amount: number; currency: string; method: string; status: 'demande' | 'paye' | 'annule'; requestedAt: string; paidAt?: string | null; cancelReason?: string | null }
export interface Earnings { balances: Balance[]; earnings: Earning[]; payouts: Payout[] }

export async function myEarnings(): Promise<Earnings | null> {
  try {
    const { data, error } = await supabase().rpc('my_earnings');
    if (error || !data || typeof data !== 'object') return null;
    const d = data as Partial<Earnings>;
    return { balances: Array.isArray(d.balances) ? d.balances : [], earnings: Array.isArray(d.earnings) ? d.earnings : [], payouts: Array.isArray(d.payouts) ? d.payouts : [] };
  } catch { return null; }
}

const PAYOUT_REFUSED: Record<string, string> = {
  login: 'Reconnectez-vous, puis réessayez.', currency: 'Monnaie inconnue.', method: 'Choisissez comment recevoir l’argent.',
  account: 'Vérifie ton adresse e-mail PayPal.', open: 'Un retrait est déjà en cours : il arrive bientôt.',
  min: 'Le retrait minimum est de 10 000 F (ou 20 $ CA).', more: 'C’est plus que ton disponible.',
};
/** A withdrawal of `amount` (francs, or cents of $ CA); without it, all that is available. */
export async function requestPayout(currency: string, method: PayoutMethod, account: string, amount?: number): Promise<{ ok: true; amount: number; currency: string } | { ok: false; message: string }> {
  try {
    const { data, error } = await supabase().rpc('request_referral_payout', { p_currency: currency, p_method: method, p_account: account.trim(), ...(amount ? { p_amount: Math.round(amount) } : {}) });
    if (error) return { ok: false, message: 'Vérifiez votre connexion, puis réessayez.' };
    const d = (data ?? {}) as { ok?: boolean; reason?: string; amount?: number; currency?: string };
    if (d.ok) return { ok: true, amount: Number(d.amount) || 0, currency: String(d.currency ?? currency) };
    return { ok: false, message: PAYOUT_REFUSED[String(d.reason)] ?? 'Le retrait n’a pas pu être demandé.' };
  } catch { return { ok: false, message: 'Vérifiez votre connexion, puis réessayez.' }; }
}
