'use client';

import { useEffect, useState } from 'react';
import { inCad, payNote, useZone, zprice } from '@/lib/zone';
import { useAdmin } from '@/components/admin/AdminContext';
import { TISHE } from '@/lib/tishe';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { SadCloud } from '@/components/ui/SadCloud';
import { Sheet } from '@/components/ui/Sheet';
import { PLAN_FEATURES, cardNeed, hasPlan, keptOrders, monthOrders, openPortal, planOf, PLANS, subscribe, syncPlans, usage, type Plan } from '@/lib/billing';
import { isApp } from '@/lib/app';
import { money } from '@/lib/format';
import { storeName } from '@/lib/stores';
import styles from './abonnement.module.css';

const NB = ' ';
const until = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '');

/** The orders of a plan; her own keeps the number she signed up for until her next subscription. */
function ordersText(p: Plan, kept: ReturnType<typeof keptOrders>): string {
  if (p.orders === null) return 'Commandes illimitées';
  if (!kept) return `Jusqu’à ${p.orders} commandes par mois`;
  const from = kept.until ? `à partir du ${new Date(kept.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'au prochain abonnement';
  return `Jusqu’à ${kept.orders} commandes par mois, puis ${p.orders} ${from}`;
}

/** The plan of ONE store (a subscription is for a store, not for the account), paid by card at Stripe. */
export default function PlanPage() {
  const z = useZone();
  const { store, reload, tishe } = useAdmin();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'info'; text: string } | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const sid = store?.id ?? '';
  useEffect(() => { if (!sid) return; let on = true; void monthOrders(sid).then((x) => { if (on) setCount(x); }); return () => { on = false; }; }, [sid]);

  // back from Stripe: her plans are read from Stripe at once (no wait on the webhook), then the store is read again
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), back = q.get('abonnement');
    if (!back) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (back === 'annule') { setMessage({ tone: 'info', text: 'Paiement annulé. Rien n’a été prélevé.' }); return; }
    setMessage({ tone: 'info', text: 'Paiement reçu. Nous activons votre formule…' });
    void syncPlans().then(async (r) => { await reload(); setMessage(r.ok ? { tone: 'ok', text: 'Votre formule est active.' } : { tone: 'info', text: 'Paiement reçu. Votre formule sera active dans un instant : rechargez la page.' }); });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // in the app nothing is sold: her plan, what it includes and the orders of the month, without price or button
  if (isApp() && (tishe.on || store)) {
    const mine = planOf(tishe.on ? TISHE.plan : store!.plan), own = tishe.on ? { orders: TISHE.orders, until: null } : keptOrders(store);
    const has = tishe.on || hasPlan(store!.plan), u = !tishe.on && has && count !== null ? usage(store!.plan, count, own) : null;
    return (
      <>
        <PageHead title="Abonnement" sub={`${tishe.on ? TISHE.name : storeName(store!)} · ${has ? `formule ${mine.name}` : 'aucune formule'}`} />
        {u ? (
          <section className={styles.usage} aria-label="Commandes du mois" data-level={u.level}>
            <div><b>{u.limit === null ? `${count} commandes ce mois-ci` : `${count} / ${u.limit} commandes ce mois-ci`}</b><span>Toutes les commandes reçues par la boutique comptent, quel que soit le paiement.</span></div>
            {u.limit !== null ? <i aria-hidden="true"><s style={{ width: `${u.limit ? Math.min(100, Math.round((count! / u.limit) * 100)) : 0}%` }} /></i> : null}
          </section>
        ) : null}
        <section className={styles.all}>
          <h2>{has ? 'Dans votre formule' : 'Dans votre boutique'}</h2>
          <ul>
            {has ? <li><Icon name="check" size={16} />{own ? `Jusqu’à ${own.orders} commandes par mois` : mine.orders === null ? 'Commandes illimitées' : `Jusqu’à ${mine.orders} commandes par mois`}</li> : null}
            {PLAN_FEATURES.filter((f) => !/prélevé/.test(f)).map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}
          </ul>
        </section>
      </>
    );
  }

  // The Ivory Sukundu (a store hosted outside Jehre): its plan, read only
  if (tishe.on) {
    const mine = planOf(TISHE.plan);
    return (
      <>
        <PageHead title="Abonnement" sub={`${TISHE.name} · formule ${mine.name}`} />
        <ul className={styles.plans}>
          {PLANS.map((p) => (
            <li key={p.id} className={styles.plan} data-mine={p.id === mine.id ? '' : undefined}>
              <div className={styles.head}><h2>{p.name}</h2>{p.id === mine.id ? <span className={styles.chip}>Votre formule</span> : null}</div>
              <p className={styles.for}>{p.forWho}</p>
              <p className={styles.price}><b>{zprice(z, p.month, p.cad)}</b><span> / mois{p.cad && inCad(z, p.cad) ? ` · ${inCad(z, p.cad)}` : ''}</span></p>
              <ul className={styles.facts}>
                <li><Icon name="check" size={16} />{ordersText(p, p.id === mine.id ? { orders: TISHE.orders, until: null } : null)}</li>
                <li><Icon name="check" size={16} />{p.fee ? `${p.fee}${NB}% par vente en ligne` : 'Aucune commission Jehre'}</li>
                {p.live ? <li><Icon name="check" size={16} />En direct : qui visite votre boutique</li> : null}
              </ul>
            </li>
          ))}
        </ul>
        {payNote(z) ? <p className={styles.note}>{payNote(z)}</p> : null}
        <section className={styles.all}>
          <h2>Dans toutes les formules</h2>
          <ul>{PLAN_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
        </section>
      </>
    );
  }
  if (!store) return <><PageHead title="Abonnement" /><Empty icon="store" title="Pas encore de boutique" action={<ButtonLink href="/admin/modeles/">Voir les modèles</ButtonLink>}>Un abonnement vaut pour une boutique : choisissez d’abord un modèle.</Empty></>;

  const current = planOf(store.plan);
  const kept = keptOrders(store);
  const owner = store.role === 'owner';
  async function choose(p: Plan, period: 'mois' | 'semaine') {
    if (busy || !store) return;
    setBusy(`${p.id}-${period}`); setError('');
    const r = await subscribe(store.id, p.id, period);
    if (!r.ok) { setBusy(''); setError(r.message); }
  }
  async function manage() {
    if (busy) return;
    setBusy('portal'); setError('');
    const r = await openPortal();
    if (!r.ok) { setBusy(''); setError(r.message); }
  }

  return (
    <>
      <PageHead title="Abonnement" sub={hasPlan(store.plan) ? `${storeName(store)} · formule ${current.name}${store.plan_until && current.month ? ` jusqu’au ${until(store.plan_until)}` : ''}` : `${storeName(store)} · aucune formule`}
        action={current.month && owner ? <Button variant="secondary" busy={busy === 'portal'} onClick={() => void manage()}>Gérer mon abonnement</Button> : null} />
      {message ? <div className={styles.notice}><Notice tone={message.tone}>{message.text}</Notice></div> : null}
      {error ? <div className={styles.notice}><Notice tone="error">{error}</Notice></div> : null}
      {owner ? null : <div className={styles.notice}><Notice tone="info">Seule la propriétaire de cette boutique peut changer sa formule.</Notice></div>}
      {owner && !hasPlan(store.plan) ? <div className={styles.notice}><Notice tone="warn" title="Choisissez une formule">Votre boutique reste en ligne. Choisissez la formule qui vous convient.</Notice></div> : null}

      {count !== null && hasPlan(store.plan) ? (() => { const u = usage(store.plan, count, kept); const pct = u.limit ? Math.min(100, Math.round((count / u.limit) * 100)) : 0; return (
        <section className={styles.usage} aria-label="Commandes du mois" data-level={u.level}>
          <div><b>{u.limit === null ? `${count} commandes ce mois-ci` : `${count} / ${u.limit} commandes ce mois-ci`}</b><span>Toutes les commandes reçues par la boutique comptent, quel que soit le paiement.</span></div>
          {u.limit !== null ? <i aria-hidden="true"><s style={{ width: `${pct}%` }} /></i> : null}
          {u.level === 'over' && u.next ? <p>Vos commandes continuent d’arriver. La formule adaptée : <b>{u.next.name}</b>.</p> : null}
        </section>); })() : null}
      {cardNeed(store) === 'trial' ? <div className={styles.notice}><Notice tone="info" title="1er mois offert">Choisis ta formule et ajoute ta carte : rien n’est prélevé avant le {store.plan_until ? new Date(store.plan_until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : 'fin du mois offert'}.</Notice></div> : null}
      {cardNeed(store) === 'offline' ? <div className={styles.notice}><Notice tone="info" title="Boutique hors ligne">Ton mois offert est terminé : choisis une formule pour remettre ta boutique en ligne.</Notice></div> : null}
      <ul className={styles.plans}>
        {PLANS.map((p) => {
          const mine = p.id === current.id;
          return (
            <li key={p.id} className={styles.plan} data-mine={mine ? '' : undefined}>
              <div className={styles.head}><h2>{p.name}</h2>{mine ? <span className={styles.chip}>Votre formule</span> : null}</div>
              <p className={styles.for}>{p.forWho}</p>
              <p className={styles.price}><b>{zprice(z, p.month, p.cad)}</b><span> / mois{p.cad && inCad(z, p.cad) ? ` · ${inCad(z, p.cad)}` : ''}</span></p>
              <ul className={styles.facts}>
                <li><Icon name="check" size={16} />{ordersText(p, mine ? kept : null)}</li>
                <li><Icon name="check" size={16} />{p.fee ? `${p.fee}${NB}% par vente en ligne` : 'Aucune commission Jehre'}</li>
                {p.live ? <li><Icon name="check" size={16} />En direct : qui visite votre boutique</li> : null}
              </ul>
              {owner && !mine && p.month ? (
                <div className={styles.acts}>
                  <Button block busy={busy === `${p.id}-mois`} disabled={!!busy} onClick={() => void choose(p, 'mois')} aria-label={`Choisir ${p.name} au mois`}>Choisir {p.name}</Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {payNote(z) ? <p className={styles.note}>{payNote(z)}</p> : null}

      <section className={styles.all}>
        <h2>Dans toutes les formules</h2>
        <ul>{PLAN_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
        <p className={styles.small}>Paiement par carte, sécurisé par Stripe. Les frais du partenaire de paiement s’ajoutent.</p>
      </section>
      {current.month && owner ? <p className={styles.stop}><button type="button" onClick={() => setLeaving(true)}>Arrêter mon abonnement</button></p> : null}
      {/* stopping: Jehre is sad first; « Arrêter quand même » opens the Stripe page where it stops */}
      {leaving ? (
        <Sheet title="Arrêter mon abonnement" label="Arrêter mon abonnement" onClose={() => setLeaving(false)}>
          <SadCloud title="Jehre est triste de te voir partir"
            action={<><Button variant="ink" onClick={() => setLeaving(false)}>Je reste</Button><Button variant="secondary" busy={busy === 'portal'} onClick={() => void manage()}>Arrêter quand même</Button></>}>
            Ta formule reste active jusqu’à la fin de la période déjà payée. Tu peux revenir quand tu veux.
          </SadCloud>
        </Sheet>
      ) : null}
    </>
  );
}
