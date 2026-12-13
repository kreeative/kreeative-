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
import { Field, Select } from '@/components/ui/Field';
import { modelBySlug } from '@/lib/models';
import { METHODS, PAYOUT_METHODS, creditMoney, daysLeft, methodName, myEarnings, myReferralCode, myReferrals, payoutMin, referralLink, requestPayout, shortDate, type Balance, type Earnings, type PayoutMethod, type Referral, type ReferralStatus } from '@/lib/referral';
import admin from '../admin.module.css';
import styles from './parrainage.module.css';

/* Le parrainage (« Ambassadrices ») : son lien (à partager, à copier, en QR code), ses gains en argent (10 % d'un modèle
   acheté avec son lien, 15 % d'un site sur mesure), « Retirer » quand elle a assez, et une carte par amie avec ses cinq
   étapes. Tout vient du serveur (my_referral_code, my_referrals, my_earnings) ; seul le retrait s'écrit d'ici
   (request_referral_payout, qui vérifie le montant). */

const BADGE: Record<ReferralStatus, string> = { inscrite: 'Invitée', achete: 'En cours', credite: 'Gagné', expiree: 'Expiré', annulee: 'Annulé' };
const SHARE_TEXT = '10 % offerts sur ton modèle Jehre avec mon lien :';
const SUB = '10 % pour toi en argent, 10 % de réduction pour ton amie.';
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
    { label: 'Gain disponible', at: r.creditedAt },
  ];
}
/** Où elle en est : la phrase « Prochaine étape : … ». */
function next(r: Referral): string {
  if (r.status === 'credite') return `Gagné : ${creditMoney(r.creditAmount, r.creditCurrency)}`;
  if (r.status === 'achete') return `Prochaine étape : ton gain, le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'expiree') return 'Offre expirée';
  if (r.status === 'annulee') return 'Parrainage annulé';
  if (!r.emailConfirmedAt) return 'Prochaine étape : confirmer son e-mail';
  if (!r.storeCreatedAt) return 'Prochaine étape : créer sa boutique';
  return 'Prochaine étape : acheter son modèle';
}
function meta(r: Referral): string {
  const since = `Inscrite le ${shortDate(r.createdAt)}`;
  if (r.status === 'inscrite') { const n = daysLeft(r.expiresAt); return `${since} · ${n ? `${days(n)} restant${n > 1 ? 's' : ''}` : 'dernier jour'}`; }
  if (r.status === 'achete') return `${since} · gain prévu le ${shortDate(r.creditDueAt)}`;
  if (r.status === 'credite') return `${since} · gain disponible le ${shortDate(r.creditedAt)}`;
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
  const [money, setMoney] = useState<Earnings | null>(null);
  const [withdraw, setWithdraw] = useState<Balance | null>(null);
  const [qr, setQr] = useState('');
  const [open, setOpen] = useState<Referral | null>(null);
  const [toast, setToast] = useState('');
  const load = useCallback(() => {
    setCode(undefined); setList(undefined);
    void myReferralCode().then(setCode);
    void myReferrals().then(setList);
    void myEarnings().then(setMoney);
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

  if (code === undefined || list === undefined) return (<><PageHead title="Parrainage" sub={SUB} /><CloudLoader /></>);
  if (!code || list === null) return (
    <>
      <PageHead title="Parrainage" sub={SUB} />
      <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Le parrainage n’a pas pu s’ouvrir.</Notice>
    </>
  );

  const going = list.filter((r) => r.status === 'inscrite' || r.status === 'achete');
  const balances = money?.balances.length ? money.balances : [{ currency: 'xof', pending: 0, available: 0, requested: 0, paid: 0 }];
  const sum = (k: keyof Omit<Balance, 'currency'>) => balances.filter((b) => b[k] > 0).map((b) => creditMoney(b[k], b.currency)).join(' · ') || creditMoney(0, balances[0]!.currency);
  return (
    <>
      <PageHead title="Parrainage" sub={SUB} />
      <div className={styles.top}>
        <section className={`${admin.card} ${styles.share}`} aria-label="Mon lien">
          <div className={styles.shareMain}>
            <h2 className={styles.h2}>Mon lien</h2>
            <p className={styles.link}>{link.replace(/^https:\/\//, '')}</p>
            <p className={styles.rates}>Modèle : <b>10 % pour toi</b> · Site sur mesure : <b>15 % pour toi</b></p>
            <div className={styles.acts}>
              <Button icon="link" onClick={() => void share()}>Partager mon lien</Button>
              <Button variant="secondary" icon="copy" onClick={() => void copy()}>Copier</Button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr ? <img className={styles.qr} src={qr} alt="QR code de mon lien" width={132} height={132} /> : <span className={styles.qr} aria-hidden="true" />}
        </section>
        <dl className={`${admin.kpis} ${styles.kpis}`}>
          <div className={styles.cash}>
            <dt>À retirer</dt><dd>{sum('available')}</dd>
            <small>{balances.some((b) => b.pending > 0) ? `${sum('pending')} en attente` : 'Disponible 14 jours après l’achat'}</small>
            {balances.map((b) => b.requested > 0
              ? <p key={b.currency} className={styles.asked}>Retrait de {creditMoney(b.requested, b.currency)} en cours</p>
              : b.available > 0 ? <Button key={b.currency} icon="wallet" disabled={b.available < payoutMin(b.currency)} onClick={() => setWithdraw(b)}>Retirer {creditMoney(b.available, b.currency)}</Button> : null)}
            {balances.some((b) => b.available > 0 && b.available < payoutMin(b.currency)) ? <small>Retrait à partir de {creditMoney(10000, 'xof')} (ou {creditMoney(2000, 'cad')})</small> : null}
          </div>
          <div><dt>Amies invitées</dt><dd>{list.length}</dd><small>{going.length} en cours</small></div>
          <div><dt>Déjà reçu</dt><dd>{sum('paid')}</dd><small>{NB}</small></div>
        </dl>
      </div>

      {money && (money.earnings.length || money.payouts.length) ? (
        <>
          <h2 className={styles.section}>Mes gains</h2>
          <ul className={`${admin.card} ${styles.history}`}>
            {[...money.earnings.map((e) => ({ at: e.createdAt, key: `e${e.id}`, title: `${e.label} · ${e.client}`, sub: e.status === 'en_attente' ? `Disponible le ${shortDate(e.availableAt)}` : e.status === 'annule' ? `Annulé${e.cancelReason ? ` : ${e.cancelReason}` : ''}` : `Disponible depuis le ${shortDate(e.availableAt)}`, amount: `+${creditMoney(e.amount, e.currency)}`, s: e.status })),
              ...money.payouts.map((p) => ({ at: p.requestedAt, key: `p${p.id}`, title: `Retrait · ${methodName(p.method)}`, sub: p.status === 'paye' ? `Reçu le ${shortDate(p.paidAt)}` : p.status === 'annule' ? `Refusé${p.cancelReason ? ` : ${p.cancelReason}` : ''}` : `Demandé le ${shortDate(p.requestedAt)}`, amount: `−${creditMoney(p.amount, p.currency)}`, s: p.status }))]
              .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((x) => (
                <li key={x.key} data-s={x.s}><span><b>{x.title}</b><small>{x.sub}</small></span><b className={styles.amount}>{x.amount}</b></li>
              ))}
          </ul>
        </>
      ) : null}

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
      {withdraw ? <WithdrawSheet b={withdraw} onClose={() => setWithdraw(null)} onDone={(m) => { setWithdraw(null); setToast(m); void myEarnings().then(setMoney); }} /> : null}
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
    { label: r.creditedAt ? `Gain disponible le ${shortDate(r.creditedAt)}${credit}` : r.creditDueAt ? `Gain prévu le ${shortDate(r.creditDueAt)}${credit}` : 'Ton gain : 14 jours après son achat', on: !!r.creditedAt },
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

/** « Retirer » : tout le disponible de cette monnaie, par PayPal pour l'instant (les autres moyens viendront). */
function WithdrawSheet({ b, onClose, onDone }: { b: Balance; onClose: () => void; onDone: (m: string) => void }) {
  const [method, setMethod] = useState<PayoutMethod>(PAYOUT_METHODS[0]!);
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const m = METHODS.find((x) => x.id === method)!;
  const choices = METHODS.filter((x) => PAYOUT_METHODS.includes(x.id));
  async function send() {
    if (!account.trim()) { setError(m.byMail ? 'Ton adresse e-mail.' : 'Ton numéro.'); return; }
    setBusy(true); setError('');
    const r = await requestPayout(b.currency, method, account);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onDone(`Retrait de ${creditMoney(r.amount, r.currency)} demandé. L’équipe te l’envoie très vite.`);
  }
  return (
    <Sheet title={`Retirer ${creditMoney(b.available, b.currency)}`} sub={choices.length > 1 ? 'L’équipe te l’envoie à la main.' : `Par ${m.name}.`} onClose={onClose}>
      <div className={styles.withdraw}>
        {choices.length > 1 ? <Select label="Recevoir par" options={choices.map((x) => x.name)} value={m.name} onChange={(e) => { setMethod(choices.find((x) => x.name === e.target.value)?.id ?? method); setError(''); }} /> : null}
        <Field label={m.byMail ? `Ton e-mail ${m.name}` : `Ton numéro ${m.name}`} type={m.byMail ? 'email' : 'tel'} inputMode={m.byMail ? 'email' : 'tel'} autoComplete={m.byMail ? 'email' : 'tel'}
          placeholder={m.byMail ? 'toi@exemple.com' : '+225 07 07 12 34 56'} maxLength={120} value={account} onChange={(e) => { setAccount(e.target.value); setError(''); }} error={error || undefined} />
        <Button variant="rainbow" block busy={busy} iconEnd="arrow" onClick={() => void send()}>Retirer {creditMoney(b.available, b.currency)}</Button>
      </div>
    </Sheet>
  );
}
