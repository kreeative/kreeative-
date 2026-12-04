'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { atlas, can, type AtlasReferral, type AtlasRole } from '@/lib/atlas';
import { MODELS } from '@/lib/models';
import { creditMoney, creditSum } from '@/lib/referral';
import styles from './atlas.module.css';

/* Atlas › Parrainages: every sponsor and her friends (« 10 % pour toi, 10 % pour ton amie »), with their dates, the
   model and the credit. Admins add one by hand, note a model paid outside the card (Wave, Interac…: the credit comes
   14 days later), write a note, or cancel. Everything goes through the « atlas » function. */
const STATUS: Record<AtlasReferral['status'], [string, string | undefined]> = {
  inscrite: ['Inscrite', undefined], achete: ['Modèle acheté', 'warn'], credite: ['Créditée', 'ok'], annulee: ['Annulée', 'err'], expiree: ['Expirée', undefined],
};
const SOURCE: Record<AtlasReferral['source'], string> = { lien: 'par le lien', code: 'par le code', atlas: 'ajoutée dans Atlas' };
const CURRENCIES = [{ id: 'xof', name: 'Franc CFA (F)' }, { id: 'cad', name: 'Dollar canadien ($ CA)' }] as const;
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
const modelName = (v?: string | null) => (v ? MODELS.find((m) => m.slug === v.toLowerCase())?.name ?? v : '');

export function Referrals({ role, onToast }: { role: AtlasRole; onToast: (m: string) => void }) {
  const [data, setData] = useState<AtlasReferral[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    void atlas<{ referrals: AtlasReferral[] }>('referrals').then((r) => { if (r.ok) setData(r.referrals ?? []); else setError(r.message); });
  }, []);
  useEffect(load, [load]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const admin = can(role, 'admin');
  const list = useMemo(() => (data ?? []).filter((r) => {
    const t = `${r.referrer.email} ${r.referrer.name} ${r.friend.email} ${r.friend.firstName}`.toLowerCase();
    return !q.trim() || t.includes(q.trim().toLowerCase());
  }), [data, q]);

  if (!data) return error ? <div className={styles.card}><Notice tone="error">{error}</Notice><div className={styles.acts}><Button variant="secondary" icon="refresh" onClick={load}>Réessayer</Button></div></div> : <CloudLoader />;
  const bought = data.filter((r) => r.status === 'achete' || r.status === 'credite');
  const credited = data.filter((r) => r.status === 'credite');
  const due = data.filter((r) => r.status === 'achete');
  return (
    <>
      <h1 className={styles.h1}>Parrainages <span className={styles.count}>{data.length}</span></h1>
      <div className={styles.kpis}>
        <div className={styles.kpi}><span>Amies inscrites</span><b>{data.length}</b><small>{data.filter((r) => r.status === 'inscrite').length} en cours</small></div>
        <div className={styles.kpi}><span>Modèles achetés</span><b>{bought.length}</b><small>avec −10 %</small></div>
        <div className={styles.kpi}><span>Crédits ajoutés</span><b>{creditSum(credited.map((r) => ({ amount: r.creditAmount, currency: r.creditCurrency })))}</b><small>{credited.length} marraine{credited.length > 1 ? 's' : ''}</small></div>
        <div className={styles.kpi}><span>Crédits à venir</span><b>{creditSum(due.map((r) => ({ amount: r.creditAmount, currency: r.creditCurrency })))}</b><small>14 jours après l’achat</small></div>
      </div>
      {admin ? <AddForm onToast={onToast} onDone={load} /> : null}
      <div className={styles.tools}>
        <input className={styles.search} type="search" placeholder="Un e-mail, un prénom" aria-label="Rechercher un parrainage" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <section className={styles.card} aria-label="Liste des parrainages">
        <ul className={styles.rows}>
          {list.map((r) => {
            const [label, tone] = STATUS[r.status];
            return (
              <li key={r.id}>
                <button type="button" className={styles.row} aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <span className={styles.rowMain}>
                    <b>{r.referrer.name || r.referrer.email} → {r.friend.firstName || r.friend.email}</b>
                    <small>{r.referrer.email} → {r.friend.email} · {SOURCE[r.source]} · le {day(r.createdAt)}</small>
                  </span>
                  <span className={styles.tags}>
                    {r.model ? <span className={styles.pill}>{modelName(r.model)}</span> : null}
                    {r.creditAmount ? <span className={styles.pill}>{creditMoney(r.creditAmount, r.creditCurrency)}</span> : null}
                    <span className={styles.pill} data-tone={tone}>{label}</span>
                  </span>
                  <Icon name="down" size={14} />
                </button>
                {open === r.id ? <Detail r={r} admin={admin} onToast={onToast} onDone={load} /> : null}
              </li>
            );
          })}
        </ul>
        {!list.length ? <p className={styles.muted}>Aucun parrainage ici.</p> : null}
      </section>
    </>
  );
}

/** Ajouter à la main : l'e-mail de la marraine et celui de l'amie (ses 30 jours comptent depuis la création de son compte). */
function AddForm({ onToast, onDone }: { onToast: (m: string) => void; onDone: () => void }) {
  const [referrer, setReferrer] = useState('');
  const [friend, setFriend] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function add() {
    const a = referrer.trim().toLowerCase(), b = friend.trim().toLowerCase();
    const ok = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (!ok(a) || !ok(b)) { setError('Deux adresses e-mail valides.'); return; }
    if (a === b) { setError('Deux adresses différentes.'); return; }
    setBusy(true); setError('');
    const r = await atlas('referral_add', { referrerEmail: a, friendEmail: b });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onToast(`Parrainage ajouté : ${a} → ${b}.`);
    setReferrer(''); setFriend(''); onDone();
  }
  return (
    <section className={styles.card} aria-label="Ajouter un parrainage">
      <h2>Ajouter à la main</h2>
      <div className={`${styles.addRow} ${styles.pair}`}>
        <Field label="E-mail de la marraine" type="email" placeholder="marraine@exemple.com" value={referrer} onChange={(e) => setReferrer(e.target.value)} />
        <Field label="E-mail de l’amie" type="email" placeholder="amie@exemple.com" value={friend} onChange={(e) => setFriend(e.target.value)} />
        <Button icon="plus" busy={busy} onClick={() => void add()}>Ajouter</Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </section>
  );
}

type Mode = '' | 'paid' | 'note' | 'cancel';
function Detail({ r, admin, onToast, onDone }: { r: AtlasReferral; admin: boolean; onToast: (m: string) => void; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>('');
  const [model, setModel] = useState(MODELS[0]!.slug);
  const [currency, setCurrency] = useState<'xof' | 'cad'>('xof');
  const [text, setText] = useState(r.creditNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(action: string, body: Record<string, unknown>, ok: string) {
    setBusy(true); setError('');
    const a = await atlas(action, { id: r.id, ...body });
    setBusy(false);
    if (!a.ok) { setError(a.message); return; }
    onToast(ok); setMode(''); onDone();
  }
  const lines: [string, string][] = [
    ['Inscrite le', day(r.createdAt)],
    ['Offre jusqu’au', day(r.expiresAt)],
    ...(r.boughtAt ? [[`Modèle ${modelName(r.model)}`, `payé le ${day(r.boughtAt)}${r.paid ? ` · ${creditMoney(r.paid, r.currency)}` : ''}`] as [string, string]] : []),
    ...(r.creditedAt ? [['Crédit ajouté le', `${day(r.creditedAt)} · ${creditMoney(r.creditAmount, r.creditCurrency)}`] as [string, string]]
      : r.creditDueAt ? [['Crédit prévu le', `${day(r.creditDueAt)}${r.creditAmount ? ` · ${creditMoney(r.creditAmount, r.creditCurrency)}` : ''}`] as [string, string]] : []),
    ...(r.creditNote ? [['Note', r.creditNote] as [string, string]] : []),
    ...(r.cancelReason ? [['Annulé', r.cancelReason] as [string, string]] : []),
  ];
  const live = r.status !== 'annulee' && r.status !== 'credite';
  return (
    <div className={styles.detail}>
      <ul className={styles.rows}>{lines.map(([k, v]) => <li key={k} className={styles.store}><span><small>{k}</small></span><b className={styles.amount}>{v}</b></li>)}</ul>
      {mode === 'paid' ? (
        <div className={styles.interac} role="group" aria-label="Modèle payé hors carte">
          <div className={styles.interacRow}>
            <Select label="Modèle" options={MODELS.map((m) => m.name)} value={modelName(model)} onChange={(e) => setModel(MODELS.find((m) => m.name === e.target.value)?.slug ?? model)} />
            <Select label="Monnaie" options={CURRENCIES.map((c) => c.name)} value={CURRENCIES.find((c) => c.id === currency)!.name} onChange={(e) => setCurrency(CURRENCIES.find((c) => c.name === e.target.value)?.id ?? 'xof')} />
          </div>
          <p className={styles.muted}>Le crédit de la marraine arrive 14 jours plus tard.</p>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className={styles.acts}>
            <Button icon="check" busy={busy} onClick={() => void send('referral_bought', { model, currency }, `Modèle ${modelName(model)} noté comme payé.`)}>Enregistrer</Button>
            <Button variant="quiet" onClick={() => setMode('')}>Annuler</Button>
          </div>
        </div>
      ) : null}
      {mode === 'note' || mode === 'cancel' ? (
        <div className={styles.interac} role="group" aria-label={mode === 'note' ? 'Note' : 'Annuler le parrainage'}>
          <Field label={mode === 'note' ? 'Note' : 'Raison'} maxLength={200} placeholder={mode === 'note' ? 'Crédit déduit à la main (Wave)' : 'Même personne'} value={text} onChange={(e) => setText(e.target.value)} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className={styles.acts}>
            {mode === 'note'
              ? <Button icon="check" busy={busy} onClick={() => void send('referral_note', { note: text.trim() }, 'Note enregistrée.')}>Enregistrer</Button>
              : <Button icon="trash" busy={busy} onClick={() => { if (!text.trim()) { setError('Indiquez la raison.'); return; } void send('referral_cancel', { reason: text.trim() }, 'Parrainage annulé.'); }}>Annuler le parrainage</Button>}
            <Button variant="quiet" onClick={() => { setMode(''); setError(''); }}>Fermer</Button>
          </div>
        </div>
      ) : null}
      {admin && !mode ? (
        <div className={styles.acts}>
          {(r.status === 'inscrite' || r.status === 'expiree') ? <Button variant="secondary" icon="wallet" onClick={() => setMode('paid')}>Modèle payé hors carte</Button> : null}
          <Button variant="secondary" icon="edit" onClick={() => { setText(r.creditNote ?? ''); setMode('note'); }}>Note</Button>
          {live ? <Button variant="quiet" icon="trash" onClick={() => { setText(''); setMode('cancel'); }}>Annuler</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
