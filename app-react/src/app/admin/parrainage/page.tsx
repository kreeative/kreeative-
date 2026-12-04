'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from '@/components/ui/Toast';
import { modelBySlug } from '@/lib/models';
import { creditMoney, creditSum, daysLeft, myReferralCode, myReferrals, referralLink, shortDate, type Referral, type ReferralStatus } from '@/lib/referral';
import admin from '../admin.module.css';
import styles from './parrainage.module.css';

/* Le parrainage : son lien (à partager, à copier, en QR code), ce qu'elle a gagné, et une carte par amie avec ses
   cinq étapes. Tout vient du serveur (my_referral_code, my_referrals) ; rien n'est écrit d'ici. */

const BADGE: Record<ReferralStatus, string> = { inscrite: 'Invitée', achete: 'En cours', credite: 'Gagné', expiree: 'Expiré', annulee: 'Annulé' };
const SHARE_TEXT = '10 % offerts sur ton modèle Jehre avec mon lien :';
const NB = ' ';
const days = (n: number) => `${n}${NB}jour${n > 1 ? 's' : ''}`;
const modelName = (slug?: string | null) => (slug ? modelBySlug(slug)?.name ?? slug.toUpperCase() : '');

/** Les cinq étapes d'une amie, dans l'ordre, avec leur date (vide : pas encore). */
function steps(r: Referral): { label: string; at: string | null }[] {
  return [
    { label: 'Inscrite', at: r.createdAt },
    { label: 'E-mail confirmé', at: r.emailConfirmedAt },
    { label: 'Boutique créée', at: r.storeCreatedAt },
    { label: 'Modèle acheté', at: r.boughtAt },
    { label: 'Crédit ajouté', at: r.creditedAt },
  ];
}
/** Où elle en est : la phrase « Prochaine étape : … ». */
function next(r: Referral): string {
  if (r.status === 'credite') return `Crédit ajouté : ${creditMoney(r.creditAmount, r.creditCurrency)}`;
  if (r.status === 'achete') return `Prochaine étape : ton crédit, le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'expiree') return 'Offre expirée';
  if (r.status === 'annulee') return 'Parrainage annulé';
  if (!r.emailConfirmedAt) return 'Prochaine étape : confirmer son e-mail';
  if (!r.storeCreatedAt) return 'Prochaine étape : créer sa boutique';
  return 'Prochaine étape : acheter son modèle';
}
function meta(r: Referral): string {
  const since = `Inscrite le ${shortDate(r.createdAt)}`;
  if (r.status === 'inscrite') { const n = daysLeft(r.expiresAt); return `${since} · ${n ? `${days(n)} restant${n > 1 ? 's' : ''}` : 'dernier jour'}`; }
  if (r.status === 'achete') return `${since} · crédit prévu le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'credite') return `${since} · crédit ajouté le ${shortDate(r.creditedAt)}`;
  return since;
}
/** Le message de « Relancer », selon son étape, avec le lien. */
function nudge(r: Referral, link: string): string {
  const n = daysLeft(r.expiresAt);
  if (!r.emailConfirmedAt) return `Coucou ${r.firstName} ! Confirme ton e-mail sur Jehre, tes 10 % t’attendent : ${link}`;
  if (!r.storeCreatedAt) return `Coucou ${r.firstName} ! Crée ta boutique sur Jehre, tes 10 % t’attendent : ${link}`;
  return `Coucou ${r.firstName} ! Plus que ${days(n)} pour tes 10 % sur ton modèle Jehre : ${link}`;
}
const waShare = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export default function ReferralPage() {
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [list, setList] = useState<Referral[] | null | undefined>(undefined);
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState<Referral | null>(null);
  const [toast, setToast] = useState('');
  const load = useCallback(() => {
    setCode(undefined); setList(undefined);
    void myReferralCode().then(setCode);
    void myReferrals().then(setList);
  }, []);
  useEffect(load, [load]);
  const link = code ? referralLink(code) : '';
  useEffect(() => {
    if (!link) return;
    let on = true;
    void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } })
      .then((svg) => { if (on) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }).catch(() => setQr(''));
    return () => { on = false; };
  }, [link]);

  async function copy() {
    try { await navigator.clipboard.writeText(link); setToast('Lien copié.'); }
    catch { setToast(link); }
  }
  async function share() {
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: 'Jehre', text: SHARE_TEXT, url: link }); return; }
      catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    }
    await copy();
  }

  if (code === undefined || list === undefined) return (<><PageHead title="Parrainage" sub="10 % pour toi, 10 % pour ton amie." /><CloudLoader /></>);
  if (!code || list === null) return (
    <>
      <PageHead title="Parrainage" sub="10 % pour toi, 10 % pour ton amie." />
      <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Le parrainage n’a pas pu s’ouvrir.</Notice>
    </>
  );

  const earned = list.filter((r) => r.status === 'credite');
  const going = list.filter((r) => r.status === 'inscrite' || r.status === 'achete');
  return (
    <>
      <PageHead title="Parrainage" sub="10 % pour toi, 10 % pour ton amie." />
      <div className={styles.top}>
        <section className={`${admin.card} ${styles.share}`} aria-label="Mon lien">
          <div className={styles.shareMain}>
            <h2 className={styles.h2}>Mon lien</h2>
            <p className={styles.link}>{link.replace(/^https:\/\//, '')}</p>
            <div className={styles.acts}>
              <Button icon="link" onClick={() => void share()}>Partager mon lien</Button>
              <Button variant="secondary" icon="copy" onClick={() => void copy()}>Copier</Button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img className={styles.qr} src={qr} alt="QR code de mon lien" width={132} height={132} /> : <span className={styles.qr} aria-hidden="true" />}
        </section>
        <dl className={`${admin.kpis} ${styles.kpis}`}>
          <div><dt>Crédit gagné</dt><dd>{creditSum(earned.map((r) => ({ amount: r.creditAmount, currency: r.creditCurrency })))}</dd><small>sur tes factures Jehre</small></div>
          <div><dt>Amies invitées</dt><dd>{list.length}</dd><small>{NB}</small></div>
          <div><dt>En cours</dt><dd>{going.length}</dd><small>{NB}</small></div>
        </dl>
      </div>

      <h2 className={styles.section}>Mes amies</h2>
      {list.length === 0 ? <Empty icon="users" title="Aucune amie pour l’instant">Partage ton lien.</Empty> : (
        <ul className={styles.cards}>
          {list.map((r) => {
            const st = steps(r), done = st.filter((s) => s.at).length;
            return (
              <li key={r.id}>
                <button type="button" className={styles.friend} onClick={() => setOpen(r)} aria-label={`${r.firstName}, ${BADGE[r.status]}`}>
                  <span className={styles.friendHead}><b>{r.firstName}</b><span className={styles.badge} data-s={r.status}>{BADGE[r.status]}</span></span>
                  <span className={styles.bar} data-s={r.status} role="img" aria-label={`${done} étapes sur 5`}>{st.map((s) => <i key={s.label} data-on={s.at ? '' : undefined} />)}</span>
                  <span className={styles.next}>{next(r)}</span>
                  <small className={styles.meta}>{meta(r)}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {open ? <FriendSheet r={open} link={link} onClose={() => setOpen(null)} /> : null}
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </>
  );
}

/** Une amie : ses cinq étapes datées, et « Relancer » sur WhatsApp tant que son offre court. */
function FriendSheet({ r, link, onClose }: { r: Referral; link: string; onClose: () => void }) {
  const credit = r.creditAmount ? ` · ${creditMoney(r.creditAmount, r.creditCurrency)}` : '';
  const lines: { label: string; on: boolean }[] = [
    { label: `Inscrite le ${shortDate(r.createdAt)}`, on: true },
    { label: r.emailConfirmedAt ? `E-mail confirmé le ${shortDate(r.emailConfirmedAt)}` : 'E-mail à confirmer', on: !!r.emailConfirmedAt },
    { label: r.storeCreatedAt ? `Boutique créée le ${shortDate(r.storeCreatedAt)}` : 'Boutique à créer', on: !!r.storeCreatedAt },
    { label: r.boughtAt ? `${r.model ? `Modèle ${modelName(r.model)}` : 'Modèle'} acheté le ${shortDate(r.boughtAt)}` : r.status === 'expiree' ? `Offre expirée le ${shortDate(r.expiresAt)}` : `Modèle à acheter avant le ${shortDate(r.expiresAt)}`, on: !!r.boughtAt },
    { label: r.creditedAt ? `Crédit ajouté le ${shortDate(r.creditedAt)}${credit}` : r.creditDueAt ? `Crédit prévu le ${shortDate(r.creditDueAt)}${credit}` : 'Crédit : 14 jours après son achat', on: !!r.creditedAt },
  ];
  return (
    <Sheet title={r.firstName} sub={BADGE[r.status]} onClose={onClose}>
      <ol className={styles.steps} aria-label="Ses étapes">
        {lines.map((l) => <li key={l.label} data-on={l.on ? '' : undefined}><span aria-hidden="true">{l.on ? <Icon name="check" size={14} /> : null}</span>{l.label}</li>)}
      </ol>
      {r.status === 'annulee' ? <p className={styles.meta}>Parrainage annulé.</p> : null}
      {r.status === 'inscrite' ? <ButtonLink block icon="call" href={waShare(nudge(r, link))} target="_blank" rel="noopener">Relancer</ButtonLink> : null}
    </Sheet>
  );
}
