'use client';

import { Field } from '@/components/ui/Field';
import { MOMO, cleanNumber, methodName, validNumber, type MomoMethod } from '@/lib/referral';
import styles from './payout.module.css';

/* Where his gains go: PayPal (his e-mail), or his mobile money (the service, then his number with the country code).
   Used by the welcome, « Mon compte » and « Retirer ». Without PayPal, the team sends the money by Taptap Send or by
   Wave from abroad. */
export interface PayTo { payWith: 'paypal' | 'momo'; paypal: string; momoMethod: MomoMethod | ''; momoNumber: string }
const PAYPAL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** What is missing or wrong ('' when it is ready to be used). */
export function payToError(v: PayTo): string {
  if (v.payWith === 'paypal') return !v.paypal.trim() ? 'Ton adresse e-mail PayPal.' : PAYPAL.test(v.paypal.trim()) ? '' : 'Cette adresse PayPal n’est pas valide.';
  if (!v.momoMethod) return 'Choisis ton service : Wave, Orange Money, MTN ou Moov.';
  if (!v.momoNumber.trim()) return 'Ton numéro de mobile money.';
  return validNumber(v.momoNumber) ? '' : 'Ce numéro n’est pas valide.';
}
/** Nothing written yet: he can say « Plus tard ». */
export const payToEmpty = (v: PayTo) => (v.payWith === 'paypal' ? !v.paypal.trim() : !v.momoMethod && !v.momoNumber.trim());

export function PayoutPicker({ value, onChange, hint }: { value: PayTo; onChange: (v: PayTo) => void; hint?: string }) {
  const set = (p: Partial<PayTo>) => onChange({ ...value, ...p });
  return (
    <div className={styles.picker}>
      <div className={styles.seg} role="radiogroup" aria-label="Recevoir mon argent par">
        <button type="button" role="radio" aria-checked={value.payWith === 'paypal'} onClick={() => set({ payWith: 'paypal' })}>PayPal</button>
        <button type="button" role="radio" aria-checked={value.payWith === 'momo'} onClick={() => set({ payWith: 'momo' })}>Mobile money</button>
      </div>
      {value.payWith === 'paypal' ? (
        <Field label="Ton e-mail PayPal" type="email" inputMode="email" autoComplete="email" placeholder="toi@exemple.com" maxLength={120}
          hint={hint} value={value.paypal} onChange={(e) => set({ paypal: e.target.value })} />
      ) : (
        <>
          <div className={styles.group}>
            <span className={styles.label} id="momo-service">Ton service</span>
            <div className={styles.chips} role="radiogroup" aria-labelledby="momo-service">
              {MOMO.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={value.momoMethod === m} onClick={() => set({ momoMethod: m })}>{methodName(m)}</button>
              ))}
            </div>
          </div>
          <Field label="Ton numéro" type="tel" inputMode="tel" autoComplete="tel" placeholder="+225 07 00 00 00 00" maxLength={24}
            hint={hint ?? 'Avec l’indicatif du pays.'} value={value.momoNumber} onChange={(e) => set({ momoNumber: cleanNumber(e.target.value) })} />
        </>
      )}
    </div>
  );
}
