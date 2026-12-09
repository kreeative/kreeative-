'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PageHead } from '@/components/admin/AdminShell';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { money } from '@/lib/format';
import { myBalance, myEarnings, PAYOUT_METHODS, PAYOUT_MIN, readPrice, requestPayout, type Balance, type Earning, type Payout, type PayoutMethod } from '@/lib/gallery';
import admin from '../../../admin/admin.module.css';
import home from '../../../admin/home.module.css';
import styles from '../espace.module.css';

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const METHOD = Object.fromEntries(PAYOUT_METHODS) as Record<PayoutMethod, string>;
type Line = { id: string; at: string; title: string; sub: string; amount: number; sign: '+' | '−'; pill: string; tone?: 'ok' | 'warn' | 'err' };

/** jehre.com/designers/espace/gains/ — her gains to be paid: available, waiting (with its date), what was paid; the
 *  history of sales, referrals and payouts; « Retirer » asks for a payout (the team pays it by hand, then « Payé »). */
export default function Gains() {
  const [bal, setBal] = useState<Balance | null | undefined>(undefined);
  const [hist, setHist] = useState<{ earnings: Earning[]; payouts: Payout[] } | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const [toast, setToast] = useState('');
  const load = useCallback(() => { void myBalance().then(setBal); void myEarnings().then(setHist); }, []);
  useEffect(load, [load]);
  const lines: Line[] = hist ? [
    ...hist.earnings.map((e): Line => {
      const ready = e.status !== 'annule' && Date.parse(e.available_at) <= Date.now();
      return { id: e.id, at: e.created_at, title: e.kind === 'vente' ? 'Vente d’un template' : 'Commission de recommandation', sub: `${e.kind === 'vente' ? '70 %' : '20 %'} de ${money(e.base_amount)} · ${day(e.created_at)}`, amount: e.amount, sign: '+',
        pill: e.status === 'annule' ? 'Annulé' : ready ? 'Disponible' : `Le ${day(e.available_at)}`, tone: e.status === 'annule' ? 'err' : ready ? 'ok' : 'warn' };
    }),
    ...hist.payouts.map((p): Line => ({ id: p.id, at: p.requested_at, title: `Retrait · ${METHOD[p.method]}`, sub: `${p.account} · ${day(p.requested_at)}`, amount: p.amount, sign: '−',
      pill: p.status === 'paye' ? `Versé le ${day(p.paid_at)}` : p.status === 'annule' ? 'Annulé' : 'Demandé', tone: p.status === 'paye' ? 'ok' : p.status === 'annule' ? 'err' : 'warn' })),
  ].sort((a, b) => b.at.localeCompare(a.at)) : [];
  const open = hist?.payouts.some((p) => p.status === 'demande') ?? false;
  return (
    <>
      <PageHead title="Gains" sub="70 % de chaque vente. 20 % du premier paiement d’une personne recommandée." action={bal ? <Button icon="wallet" disabled={open} onClick={() => setAsking(true)}>Retirer</Button> : undefined} />
      {bal === undefined ? <CloudLoader />
        : bal === null ? <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button>}>Vos gains n’ont pas pu s’afficher.</Notice>
        : (
          <dl className={admin.kpis} aria-label="Vos gains">
            <div><span className={home.chip} data-tone="green" aria-hidden="true"><Icon name="wallet" size={22} /></span><dt>Disponible</dt><dd>{money(bal.available)}</dd><small>à retirer</small></div>
            <div><span className={home.chip} data-tone="orange" aria-hidden="true"><Icon name="refresh" size={22} /></span><dt>En attente</dt><dd>{money(bal.pending)}</dd><small>{bal.next_at ? `dès le ${day(bal.next_at)}` : 'rien en attente'}</small></div>
            <div><span className={home.chip} data-tone="blue" aria-hidden="true"><Icon name="check" size={22} /></span><dt>Déjà versé</dt><dd>{money(bal.paid)}</dd><small>{bal.asked ? `${money(bal.asked)} demandés` : 'depuis le début'}</small></div>
          </dl>
        )}
      {open ? <Notice>Votre demande de retrait est en cours. L’équipe Jehre vous paie sous quelques jours.</Notice> : null}
      <h2 className={home.section}>Historique</h2>
      {hist === undefined ? <CloudLoader /> : hist === null ? null : lines.length ? (
        <section className={admin.card} aria-label="Historique">
          <ul className={styles.rows}>
            {lines.map((l) => (
              <li key={l.id} className={styles.row}>
                <span className={styles.rowMain}><b>{l.title}</b><small>{l.sub}</small></span>
                <span className={styles.pill} data-tone={l.tone}>{l.pill}</span>
                <b className={styles.amount}>{l.sign}{money(l.amount)}</b>
              </li>
            ))}
          </ul>
        </section>
      ) : <p className={admin.muted}>Vos ventes, commissions et retraits apparaîtront ici.</p>}
      {asking && bal ? <PayoutSheet available={bal.available} onClose={() => setAsking(false)} onDone={() => { setAsking(false); setToast('Demande envoyée.'); load(); }} /> : null}
      {toast ? <p className={styles.muted} role="status">{toast}</p> : null}
    </>
  );
}

/** « Retirer »: an amount (10 000 F at least, not more than available), a way to be paid, the number that receives it. */
function PayoutSheet({ available, onClose, onDone }: { available: number; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(available >= PAYOUT_MIN ? String(available) : '');
  const [method, setMethod] = useState<PayoutMethod>('wave');
  const [account, setAccount] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(e: FormEvent) {
    e.preventDefault();
    const n = readPrice(amount);
    const bad: Record<string, string> = {};
    if (!(n >= PAYOUT_MIN)) bad.amount = `${money(PAYOUT_MIN)} au moins.`;
    else if (n > available) bad.amount = `Votre disponible : ${money(available)}.`;
    if (account.trim().length < 6) bad.account = method === 'interac' ? 'L’e-mail Interac qui reçoit l’argent.' : 'Le numéro qui reçoit l’argent.';
    setErrors(bad); setFailed('');
    if (Object.keys(bad).length) return;
    setBusy(true);
    const r = await requestPayout(n, method, account.trim());
    setBusy(false);
    if (!r.ok) { setFailed(r.message); return; }
    onDone();
  }
  return (
    <Sheet title="Retirer" sub={`Disponible : ${money(available)}`} onClose={onClose}>
      <form className={styles.form} onSubmit={send} noValidate>
        <Field label="Montant" unit="FCFA" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} hint={`${money(PAYOUT_MIN)} au moins.`} />
        <Select label="Recevoir par" options={PAYOUT_METHODS.map(([, l]) => l)} value={METHOD[method]} onChange={(e) => setMethod(PAYOUT_METHODS.find(([, l]) => l === e.target.value)?.[0] ?? 'wave')} />
        <Field label={method === 'interac' ? 'E-mail Interac' : 'Numéro'} type={method === 'interac' ? 'email' : 'tel'} inputMode={method === 'interac' ? 'email' : 'tel'} placeholder={method === 'interac' ? 'vous@exemple.com' : '+225 07 07 12 34 56'} value={account} onChange={(e) => setAccount(e.target.value)} error={errors.account} />
        {failed ? <Notice tone="error">{failed}</Notice> : null}
        <Button type="submit" block icon="send" busy={busy}>Envoyer la demande</Button>
      </form>
    </Sheet>
  );
}
