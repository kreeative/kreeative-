'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, TextArea } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { atlas, can, type AtlasPayout, type AtlasRole } from '@/lib/atlas';
import { money } from '@/lib/format';
import { PAYOUT_METHODS } from '@/lib/gallery';
import styles from './atlas.module.css';

/* Atlas › Retraits: the designers ask for their gains; the team sends the money by hand (Wave, Orange Money, MTN, Moov,
   Interac), then « Payé ». Nothing is paid by Jehre automatically. Everything goes through the « atlas » function. */
const METHOD = Object.fromEntries(PAYOUT_METHODS) as Record<string, string>;
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };

export function Payouts({ role, onToast }: { role: AtlasRole; onToast: (m: string) => void }) {
  const [data, setData] = useState<AtlasPayout[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); void atlas<{ payouts: AtlasPayout[] }>('payouts').then((r) => { if (r.ok) setData(r.payouts ?? []); else setError(r.message); }); }, []);
  useEffect(load, [load]);
  if (!data) return error ? <div className={styles.card}><Notice tone="error">{error}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button></div></div> : <CloudLoader />;
  const open = data.filter((p) => p.status === 'demande'), done = data.filter((p) => p.status !== 'demande');
  return (
    <>
      <h1 className={styles.h1}>Retraits à payer <span className={styles.count}>{open.length}</span></h1>
      <div className={styles.kpis}>
        <div className={styles.kpi}><span>À payer</span><b>{money(open.reduce((n, p) => n + p.amount, 0))}</b><small>{open.length} demande{open.length > 1 ? 's' : ''}</small></div>
        <div className={styles.kpi}><span>Déjà payé</span><b>{money(done.filter((p) => p.status === 'paye').reduce((n, p) => n + p.amount, 0))}</b><small> </small></div>
      </div>
      {open.length ? open.map((p) => <Request key={p.id} p={p} admin={can(role, 'admin')} onToast={onToast} onDone={load} />)
        : <section className={styles.card}><p className={styles.muted}>Aucune demande en attente.</p></section>}
      {done.length ? (
        <section className={styles.card} aria-label="Déjà traités">
          <h2>Déjà traités</h2>
          <ul className={styles.rows}>{done.map((p) => (
            <li key={p.id} className={styles.store}>
              <span><b>{p.designer.name} · {money(p.amount)}</b><small>{METHOD[p.method] ?? p.method} · {p.account} · {p.status === 'paye' ? `payé le ${day(p.paidAt)}${p.reference ? ` · ${p.reference}` : ''}` : `refusé : ${p.cancelReason ?? ''}`}</small></span>
              <span className={styles.pill} data-tone={p.status === 'paye' ? 'ok' : 'err'}>{p.status === 'paye' ? 'Payé' : 'Refusé'}</span>
            </li>
          ))}</ul>
        </section>
      ) : null}
    </>
  );
}

function Request({ p, admin, onToast, onDone }: { p: AtlasPayout; admin: boolean; onToast: (m: string) => void; onDone: () => void }) {
  const [reference, setReference] = useState('');
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [bad, setBad] = useState('');
  async function act(paid: boolean) {
    if (!paid && reason.trim().length < 3) { setBad('Écrivez en une phrase pourquoi elle est refusée.'); return; }
    if (paid && !window.confirm(`Vous avez envoyé ${money(p.amount)} à ${p.designer.name} par ${METHOD[p.method] ?? p.method} (${p.account}) ?`)) return;
    setBusy(paid ? 'ok' : 'no'); setBad('');
    const r = await atlas(paid ? 'payout_paid' : 'payout_cancel', paid ? { id: p.id, ...(reference.trim() ? { reference: reference.trim() } : {}) } : { id: p.id, reason: reason.trim() });
    setBusy('');
    if (!r.ok) { setBad(r.message); return; }
    onToast(paid ? `Retrait de ${p.designer.name} noté comme payé.` : `Retrait de ${p.designer.name} refusé.`);
    onDone();
  }
  return (
    <section className={styles.card} aria-label={`Retrait de ${p.designer.name}`}>
      <h2>{p.designer.name} <span className={styles.pill} data-tone="warn">À payer</span></h2>
      <div className={styles.store}>
        <span><b>{money(p.amount)} · {METHOD[p.method] ?? p.method}</b><small>{p.account} · {p.designer.email} · demandé le {day(p.requestedAt)}</small></span>
      </div>
      {admin ? (refusing ? (
        <>
          <TextArea label="Motif du refus" rows={2} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setBad(''); }} />
          {bad ? <Notice tone="error">{bad}</Notice> : null}
          <div className={styles.acts}><Button variant="ink" busy={busy === 'no'} onClick={() => void act(false)}>Confirmer le refus</Button><Button variant="quiet" onClick={() => setRefusing(false)}>Annuler</Button></div>
        </>
      ) : (
        <>
          <Field label="Référence du virement" optional placeholder="Wave · 7Q2K…" value={reference} onChange={(e) => setReference(e.target.value)} />
          {bad ? <Notice tone="error">{bad}</Notice> : null}
          <div className={styles.acts}><Button icon="check" busy={busy === 'ok'} onClick={() => void act(true)}>Payé</Button><Button variant="secondary" icon="close" onClick={() => setRefusing(true)}>Refuser</Button></div>
        </>
      )) : <p className={styles.muted}>Votre rôle permet de voir seulement.</p>}
    </section>
  );
}
