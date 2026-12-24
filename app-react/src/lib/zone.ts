'use client';

import { useEffect, useState } from 'react';
import { money } from './format';

/* Jehre's own prices in the visitor's money (jehre.com/api/geo, by her country).
   - In the franc CFA zones: FCFA, round prices (3 500 F…), charged in FCFA.
   - Anywhere else: charged in Canadian dollars only (the money of Jehre's Stripe account; since 24 Dec 2026 Stripe no
     longer offers another money at checkout). On the page: $ CA in Canada and elsewhere, « ≈ » in $ US, € or dirhams
     in the United States, the euro zone and Morocco, always with the $ CA it makes and the bank's possible fees.
   The server (`billing`) has its own copy of every price and charges from it. */
export type Show = 'XOF' | 'CAD' | 'USD' | 'EUR' | 'MAD';
export interface Zone { pay: 'xof' | 'cad'; show: Show; rate: number; country?: string }
export const XOF_ZONE: Zone = { pay: 'xof', show: 'XOF', rate: 1 };
const KEY = 'jehre-zone';

let known: Zone | null = null;
let asking: Promise<Zone> | null = null;
const valid = (z: Partial<Zone> | null): z is Zone => !!z && (z.pay === 'xof' || z.pay === 'cad') && ['XOF', 'CAD', 'USD', 'EUR', 'MAD'].includes(String(z.show)) && Number(z.rate) > 0;

/** Her zone: asked once per tab (kept for the session), the franc CFA until it is known or if it can't be read. */
export function loadZone(): Promise<Zone> {
  if (known) return Promise.resolve(known);
  try { const z = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as Zone | null; if (valid(z)) { known = z; return Promise.resolve(z); } } catch { /* asked below */ }
  asking ??= fetch('/api/geo', { credentials: 'omit' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: Partial<Zone> | null) => {
      const z = valid(j) ? { pay: j.pay, show: j.show, rate: Number(j.rate), country: String(j.country ?? '') } : XOF_ZONE;
      known = z;
      try { window.sessionStorage.setItem(KEY, JSON.stringify(z)); } catch { /* asked again next time */ }
      return z;
    })
    .catch(() => XOF_ZONE);
  return asking;
}
/** The money Jehre charges her in (sent to the server with every payment). */
export const payCurrency = (): 'xof' | 'cad' => known?.pay ?? 'xof';

/** The money she saw on the page, sent with a payment: the server writes it on Stripe's page next to the $ CA. */
export const seenMoney = (): { show: Show; rate: number; country: string } | undefined => (known?.pay === 'cad' ? { show: known.show, rate: known.rate, country: known.country ?? '' } : undefined);

export function useZone(): Zone {
  const [z, setZ] = useState<Zone>(known ?? XOF_ZONE);
  useEffect(() => { let on = true; void loadZone().then((x) => { if (on) setZ(x); }); return () => { on = false; }; }, []);
  return z;
}

/** A price of Jehre in her money: « 3 500 FCFA », « 9,00 $ CA » → « 9 $ CA », « ≈ 7 $ US ». cad is in cents. */
export function zprice(z: Zone, xof: number, cad: number): string {
  if (z.show === 'XOF') return money(xof, 'XOF');
  const whole = (s: string) => s.replace(/,00(?= )/, '');
  if (z.show === 'CAD') return whole(money(cad, 'CAD'));
  return `≈ ${whole(money(Math.round((cad / 100) * z.rate) * 100, z.show))}${z.show === 'USD' ? ' US' : ''}`;
}
/** The amount she signs for or is charged: FCFA in her zone, else the Canadian dollars Stripe charges. */
export const chargedPrice = (z: Zone, xof: number, cad: number): string => (z.pay === 'xof' ? money(xof, 'XOF') : money(cad, 'CAD').replace(/,00(?= )/, ''));
const FEES = 'Votre banque peut ajouter des frais de conversion : le montant prélevé peut être un peu plus élevé.';
/** Her prices are shown in another money than the $ CA she pays. */
export const converted = (z: Zone): boolean => z.pay === 'cad' && z.show !== 'CAD' && z.show !== 'XOF';
/** The $ CA of a price shown in her money: « 9 $ CA », empty when the price is already the one she pays. */
export const inCad = (z: Zone, cad: number): string => (converted(z) ? chargedPrice(z, 0, cad) : '');
/** Said next to a payment outside the franc CFA zones: the conversion (with the amount in cents when there is one), and
    the bank's fees. Nothing in Canada or in the franc CFA zones, where she pays exactly what she sees. */
export function payNote(z: Zone, cad?: number): string {
  if (converted(z)) return `${cad ? `${zprice(z, 0, cad)} = ${chargedPrice(z, 0, cad)}. ` : ''}Vous payez en dollars canadiens. ${FEES}`;
  return z.pay === 'cad' && z.country && z.country !== 'CA' ? `Vous payez en dollars canadiens. ${FEES}` : '';
}
/** Said under prices that are only about right (the page of the ambassadors, where nothing is paid). */
export const approxNote = (z: Zone): string => (converted(z) ? 'Montants approximatifs : le paiement se fait en dollars canadiens.' : '');
