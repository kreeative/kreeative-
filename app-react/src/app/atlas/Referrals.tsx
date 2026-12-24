'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountCard, AccountLink } from '@/components/atlas/AccountLink';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { atlas, can, type AtlasEarning, type AtlasPayout, type AtlasReferral, type AtlasRole } from '@/lib/atlas';
import { MODELS } from '@/lib/models';
import { creditMoney, creditSum, methodName, pct, tierOf } from '@/lib/referral';
import styles from './atlas.module.css';
import { QuizStats, type AtlasQuiz } from './QuizStats';

/* Atlas › Parrainages (« Ambassadrices »): the withdrawals to pay first, then every gain (10 % of a model, 15 % of a
   custom site written here), then every sponsor and her friends, with their dates, the model and the gain. Admins add one by hand, note a model paid outside the card (Wave, Interac…: the credit comes
   14 days later), write a note, or cancel. Everything goes through the « atlas » function. */
const STATUS: Record<AtlasReferral['status'], [string, string | undefined]> = {
  inscrite: ['Inscrite', undefined], achete: ['Modèle acheté', 'warn'], credite: ['Gain disponible', 'ok'], annulee: ['Annulée', 'err'], expiree: ['Expirée', undefined],
};
const SOURCE: Record<AtlasReferral['source'], string> = { lien: 'par le lien', code: 'par le code', atlas: 'ajoutée dans Atlas' };
const CURRENCIES = [{ id: 'xof', name: 'Franc CFA (F)' }, { id: 'cad', name: 'Dollar canadien ($ CA)' }] as const;
const day = (v?: string | null) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
const modelName = (v?: string | null) => (v ? MODELS.find((m) => m.slug === v.toLowerCase())?.name ?? v : '');

export function Referrals({ role, onToast }: { role: AtlasRole; onToast: (m: string) => void }) {
  const [data, setData] = useState<AtlasReferral[] | null>(null);
  const [gains, setGains] = useState<AtlasEarning[]>([]);
  const [payouts, setPayouts] = useState<AtlasPayout[]>([]);
  const [amb, setAmb] = useState<{ total: number; active: number; week: number } | null>(null);
  const [quiz, setQuiz] = useState<AtlasQuiz[]>([]);
  const [tiers, setTiers] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    void atlas<{ referrals: AtlasReferral[]; earnings?: AtlasEarning[]; payouts?: AtlasPayout[]; ambassadors?: { total: number; active: number; week: number }; quiz?: AtlasQuiz[]; tiers?: { id: string; tier: string }[] }>('referrals').then((r) => {
      if (!r.ok) { setError(r.message); return; }
      setData(r.referrals ?? []); setGains(r.earnings ?? []); setPayouts(r.payouts ?? []); setAmb(r.ambassadors ?? null); setQuiz(r.quiz ?? []);
      setTiers(Object.fromEntries((r.tiers ?? []).map((t) => [t.id, t.tier])));
    });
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
  const live = gains.filter((g) => g.status !== 'annule');
  const toPay = payouts.filter((p) => p.status === 'demande');
  const paid = payouts.filter((p) => p.status === 'paye');
  // each ambassador's tier (Étoile by default), found by id or by e-mail
  const tierById = (id?: string | null) => tierOf(id ? tiers[id] : null);
  const idByMail = new Map<string, string>();
  [...gains.map((g) => g.referrer), ...data.map((r) => r.referrer)].forEach((x) => { if (x.email && x.id) idByMail.set(x.email.toLowerCase(), String(x.id)); });
  const high = Object.values(tiers).filter((t) => t !== 'etoile');
  return (
    <>
      <h1 className={styles.h1}>Parrainages <span className={styles.count}>{data.length}</span></h1>
      <div className={styles.kpis}>
        <div className={styles.kpi}><span>Ambassadeurs</span><b>{amb ? amb.total : '—'}</b><small>{amb ? `${amb.active} actif${amb.active > 1 ? 's' : ''} · +${amb.week} cette semaine` : ''}{high.length ? ` · ${high.filter((t) => t === 'comete').length} Comète · ${high.filter((t) => t === 'soleil').length} Soleil` : ''}</small></div>
        <div className={styles.kpi}><span>Filleuls inscrits</span><b>{data.length}</b><small>{data.filter((r) => r.status === 'inscrite').length} en cours</small></div>
        <div className={styles.kpi}><span>Modèles achetés</span><b>{bought.length}</b><small>avec −10 %</small></div>
        <div className={styles.kpi}><span>Gains des ambassadeurs</span><b>{creditSum(live.map((g) => ({ amount: g.amount, currency: g.currency })))}</b><small>{live.filter((g) => g.status === 'en_attente').length} en attente</small></div>
        <div className={styles.kpi}><span>Déjà versé</span><b>{creditSum(paid.map((p) => ({ amount: p.amount, currency: p.currency })))}</b><small>{toPay.length} retrait{toPay.length > 1 ? 's' : ''} à payer</small></div>
      </div>
      <Payouts list={toPay} admin={admin} onToast={onToast} onDone={load} />
      {admin ? <SiteForm onToast={onToast} onDone={load} rateFor={(mail) => tierById(idByMail.get(mail.trim().toLowerCase())).site} /> : null}
      <Gains list={gains} admin={admin} onToast={onToast} onDone={load} tierName={(id) => tierById(id).name} />
      {admin ? <AddForm onToast={onToast} onDone={load} /> : null}
      <QuizStats list={quiz} />
      <div className={styles.tools}>
        <input className={styles.search} type="search" placeholder="Un e-mail, un prénom" aria-label="Rechercher un parrainage" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <section className={styles.card} aria-label="Liste des parrainages">
        <ul className={styles.rows}>
          {list.map((r) => {
            const [label, tone] = STATUS[r.status];
            return (
              <li key={r.id} className={styles.duo}>
                <div className={styles.duoWho}>
                  <AccountCard label="Ambassadeur" id={r.referrer.id} email={r.referrer.email} name={r.referrer.name} />
                  <AccountCard label="Filleul" id={r.friend.id} email={r.friend.email} name={r.friend.firstName} />
                </div>
                <div className={styles.duoFoot}>
                  <small>Le {day(r.createdAt)} · {SOURCE[r.source]}</small>
                  <span className={styles.tags}>
                    {r.model ? <span className={styles.pill}>{modelName(r.model)}</span> : null}
                    {r.creditAmount ? <span className={styles.pill}>{creditMoney(r.creditAmount, r.creditCurrency)}</span> : null}
                    <span className={styles.pill} data-tone={tone}>{label}</span>
                  </span>
                  <button type="button" className={styles.duoMore} aria-expanded={open === r.id} aria-label={`Détails : ${r.friend.firstName || r.friend.email}, par ${r.referrer.name || r.referrer.email}`} onClick={() => setOpen(open === r.id ? null : r.id)}>Détails<Icon name="down" size={14} /></button>
                </div>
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

/** Les retraits demandés : l'équipe fait le virement à la main, puis « Payé » (avec la référence), ou refuse. */
function Payouts({ list, admin, onToast, onDone }: { list: AtlasPayout[]; admin: boolean; onToast: (m: string) => void; onDone: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function act(p: AtlasPayout, action: 'payout_paid' | 'payout_cancel') {
    if (action === 'payout_cancel' && !text.trim()) { setError('Indiquez la raison.'); return; }
    setBusy(action); setError('');
    const r = await atlas(action, action === 'payout_paid' ? { id: p.id, reference: text.trim() } : { id: p.id, reason: text.trim() });
    setBusy('');
    if (!r.ok) { setError(r.message); return; }
    onToast(action === 'payout_paid' ? `Retrait de ${creditMoney(p.amount, p.currency)} marqué payé.` : 'Retrait refusé : l’argent revient sur son solde.');
    setOpen(null); setText(''); onDone();
  }
  return (
    <section className={styles.card} aria-label="Retraits à payer">
      <h2>Retraits à payer</h2>
      {!list.length ? <p className={styles.muted}>Aucun retrait à payer.</p> : (
        <ul className={styles.rows}>
          {list.map((p) => (
            <li key={p.id}>
              <div className={styles.store}>
                <span><b>{p.referrer.name || p.referrer.email} · {creditMoney(p.amount, p.currency)}</b><small><AccountLink id={p.referrer.id} email={p.referrer.email} /></small><small>{methodName(p.method)} · {p.account} · demandé le {day(p.requestedAt)}</small></span>
                {admin && open !== p.id ? <Button variant="secondary" icon="wallet" onClick={() => { setOpen(p.id); setText(''); setError(''); }}>Traiter</Button> : null}
              </div>
              {open === p.id ? (
                <div className={styles.interac} role="group" aria-label="Traiter le retrait">
                  <Field label="Référence du virement (ou raison du refus)" maxLength={120} placeholder="Wave · 12 déc." value={text} onChange={(e) => setText(e.target.value)} />
                  {error ? <Notice tone="error">{error}</Notice> : null}
                  <div className={styles.acts}>
                    <Button icon="check" busy={busy === 'payout_paid'} onClick={() => void act(p, 'payout_paid')}>Payé</Button>
                    <Button variant="quiet" icon="trash" busy={busy === 'payout_cancel'} onClick={() => void act(p, 'payout_cancel')}>Refuser</Button>
                    <Button variant="quiet" onClick={() => setOpen(null)}>Fermer</Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Un site sur mesure vendu grâce à une ambassadrice : 15 à 25 % (son palier) de ce que la cliente a payé, disponible 14
 *  jours plus tard. Le serveur applique son palier au moment de l'ajout ; ici, l'aperçu. */
function SiteForm({ onToast, onDone, rateFor }: { onToast: (m: string) => void; onDone: () => void; rateFor: (mail: string) => number }) {
  const [mail, setMail] = useState('');
  const [client, setClient] = useState('');
  const [paid, setPaid] = useState('');
  const [currency, setCurrency] = useState<'xof' | 'cad'>('xof');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(paid.replace(/\s/g, '').replace(',', '.'));
  const rate = rateFor(mail);
  const gain = n > 0 ? `${creditMoney(Math.round((currency === 'cad' ? n * 100 : n) * rate), currency)} (${pct(rate)})` : '';
  async function add() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.trim())) { setError('L’adresse e-mail de l’ambassadrice.'); return; }
    if (!client.trim()) { setError('Le nom de la cliente ou de sa marque.'); return; }
    if (!(n > 0)) { setError('Ce que la cliente a payé.'); return; }
    setBusy(true); setError('');
    const r = await atlas<{ amount: number; currency: string }>('gain_site', { referrerEmail: mail.trim().toLowerCase(), client: client.trim(), paid: n, currency });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onToast(`Gain ajouté : ${gain || creditMoney(r.amount, r.currency)}, disponible dans 14 jours.`);
    setMail(''); setClient(''); setPaid(''); onDone();
  }
  return (
    <section className={styles.card} aria-label="Site sur mesure vendu par une ambassadrice">
      <h2>Site sur mesure vendu par une ambassadrice</h2>
      <p className={styles.muted}>Quand la cliente a tout payé : 15 à 25 % pour l’ambassadrice selon son palier, disponibles 14 jours plus tard.</p>
      <div className={`${styles.addRow} ${styles.pair}`}>
        <Field label="E-mail de l’ambassadrice" type="email" placeholder="ambassadrice@exemple.com" value={mail} onChange={(e) => setMail(e.target.value)} />
        <Field label="Cliente" maxLength={80} placeholder="Princess Room" value={client} onChange={(e) => setClient(e.target.value)} />
      </div>
      <div className={`${styles.addRow} ${styles.pair}`}>
        <Field label="Payé par la cliente" inputMode="decimal" placeholder={currency === 'cad' ? '750' : '300000'} value={paid} onChange={(e) => setPaid(e.target.value)} hint={gain ? `Son gain : ${gain}` : undefined} />
        <Select label="Devise" options={CURRENCIES.map((c) => c.name)} value={CURRENCIES.find((c) => c.id === currency)!.name} onChange={(e) => setCurrency(CURRENCIES.find((c) => c.name === e.target.value)?.id ?? 'xof')} />
        <Button icon="plus" busy={busy} onClick={() => void add()}>Ajouter le gain</Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </section>
  );
}

const GAIN: Record<AtlasEarning['status'], [string, string | undefined]> = { en_attente: ['En attente', 'warn'], disponible: ['Disponible', 'ok'], annule: ['Annulé', 'err'] };
/** Tous les gains : modèles (10 à 20 %) et sites sur mesure (15 à 25 %), selon le palier. Un gain pas encore retiré s'annule ici. */
function Gains({ list, admin, onToast, onDone, tierName }: { list: AtlasEarning[]; admin: boolean; onToast: (m: string) => void; onDone: () => void; tierName: (id: string) => string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function cancel(g: AtlasEarning) {
    if (!reason.trim()) { setError('Indiquez la raison.'); return; }
    setBusy(true); setError('');
    const r = await atlas('gain_cancel', { id: g.id, reason: reason.trim() });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    onToast('Gain annulé.'); setOpen(null); onDone();
  }
  return (
    <section className={styles.card} aria-label="Gains des ambassadrices">
      <h2>Gains des ambassadrices</h2>
      {!list.length ? <p className={styles.muted}>Aucun gain pour l’instant.</p> : (
        <ul className={styles.rows}>
          {list.map((g) => {
            const [label, tone] = GAIN[g.status];
            return (
              <li key={g.id}>
                <div className={styles.store}>
                  <span><b>{g.referrer.name || g.referrer.email} · {creditMoney(g.amount, g.currency)}</b><small><AccountLink id={g.referrer.id} email={g.referrer.email} /></small><small>{g.label} · {g.client} · {Math.round(g.rate * 100)} % de {creditMoney(g.baseAmount, g.currency)} · {g.status === 'en_attente' ? `disponible le ${day(g.availableAt)}` : `le ${day(g.createdAt)}`}{g.cancelReason ? ` · ${g.cancelReason}` : ''}</small></span>
                  <span className={styles.tags}>
                    <span className={styles.pill}>{tierName(String(g.referrer.id))}</span>
                    <span className={styles.pill} data-tone={tone}>{label}</span>
                    {admin && g.status !== 'annule' && open !== g.id ? <Button variant="quiet" onClick={() => { setOpen(g.id); setReason(''); setError(''); }}>Annuler</Button> : null}
                  </span>
                </div>
                {open === g.id ? (
                  <div className={styles.interac} role="group" aria-label="Annuler le gain">
                    <Field label="Raison" maxLength={200} placeholder="Cliente remboursée" value={reason} onChange={(e) => setReason(e.target.value)} />
                    {error ? <Notice tone="error">{error}</Notice> : null}
                    <div className={styles.acts}>
                      <Button icon="trash" busy={busy} onClick={() => void cancel(g)}>Annuler le gain</Button>
                      <Button variant="quiet" onClick={() => setOpen(null)}>Fermer</Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
    ...(r.creditedAt ? [['Gain disponible le', `${day(r.creditedAt)} · ${creditMoney(r.creditAmount, r.creditCurrency)}`] as [string, string]]
      : r.creditDueAt ? [['Gain prévu le', `${day(r.creditDueAt)}${r.creditAmount ? ` · ${creditMoney(r.creditAmount, r.creditCurrency)}` : ''}`] as [string, string]] : []),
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
          <p className={styles.muted}>Le gain de la marraine (10 %) est disponible 14 jours plus tard.</p>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className={styles.acts}>
            <Button icon="check" busy={busy} onClick={() => void send('referral_bought', { model, currency }, `Modèle ${modelName(model)} noté comme payé.`)}>Enregistrer</Button>
            <Button variant="quiet" onClick={() => setMode('')}>Annuler</Button>
          </div>
        </div>
      ) : null}
      {mode === 'note' || mode === 'cancel' ? (
        <div className={styles.interac} role="group" aria-label={mode === 'note' ? 'Note' : 'Annuler le parrainage'}>
          <Field label={mode === 'note' ? 'Note' : 'Raison'} maxLength={200} placeholder={mode === 'note' ? 'Payée à la main (Wave)' : 'Même personne'} value={text} onChange={(e) => setText(e.target.value)} />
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
