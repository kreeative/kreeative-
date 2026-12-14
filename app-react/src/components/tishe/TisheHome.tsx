'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { plural, when } from '@/lib/format';
import { cents, dollars, TISHE, tisheCall, TISHE_STATUS, type TisheLegacy, type TisheOrderRow } from '@/lib/tishe';
import { useAdmin } from '@/components/admin/AdminContext';
import { TisheError, TisheGate, tisheDrop, tisheSet, useLegacy, useOverview } from './useTishe';
import styles from './tishe.module.css';
import admin from '@/app/admin/admin.module.css';
import home from '@/app/admin/home.module.css';
import { plate } from '@/components/ui/Plate';
import { greeting, Reveal, SalesCard } from '@/components/admin/SalesCard';
import { NewOrderToast, useFreshOrders } from '@/components/admin/NewOrderToast';
import { RainbowBag } from '@/components/admin/RainbowBag';

const day = (iso: string) => { try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

export function TishePill({ status }: { status: TisheOrderRow['status'] }) {
  const t = TISHE_STATUS[status] ?? [status, 'muted'];
  return <span className={styles.pill} data-tone={t[1]}>{t[0]}</span>;
}
/** One order: on Commandes it opens the side panel (`onOpen`), elsewhere it leads there. */
export function TisheRow({ o, onOpen }: { o: TisheOrderRow; onOpen?: () => void }) {
  const where = o.shipping ? [o.shipping.city, o.shipping.country].filter(Boolean).join(', ') : o.country ?? '';
  const body = (<>
    <span className={styles.otop}><b>#{o.number ?? '—'} <span className={styles.who}>· {o.name || o.email}</span></b><TishePill status={o.status} /></span>
    <span className={styles.oline}><span>{day(o.createdAt)}{where ? ` · ${where}` : ''}{o.refunded ? ' · Remboursée' : ''}</span><span className={styles.amount}>{cents(o.total, o.currency)}</span></span>
  </>);
  return <li>{onOpen ? <button type="button" className={styles.orow} onClick={onOpen}>{body}</button> : <Link className={styles.orow} href={`/admin/commandes/?tx=${encodeURIComponent(o.id)}`}>{body}</Link>}</li>;
}
export function LegacyRow({ x, who }: { x: TisheLegacy; who: boolean }) {
  const inner = (<>
    <span className={styles.otop}><b>#{x.number}{who ? <span className={styles.who}> · ancienne boutique Shopify</span> : null}</b><span className={styles.pill} data-tone="ok">Livrée</span></span>
    <span className={styles.oline}><span>{day(x.createdAt)} · {plural(x.items, 'article', 'articles')}{x.out ? ' · voir dans Shopify' : ''}</span><span className={styles.amount}>{dollars(x.total)}</span></span>
  </>);
  return <li>{x.out ? <a className={styles.orow} href={x.href} target="_blank" rel="noopener">{inner}</a> : <Link className={styles.orow} href={x.href}>{inner}</Link>}</li>;
}

/** Accueil of The Ivory Sukundu: the same home as every store on Jehre (the date, « Bonjour », today's card, the
 *  figures with their coloured icons, the last orders, its site in a phone on the right), with what is its own: the
 *  orders to place with the supplier, those waiting for a tracking number, and its sales by period (old Shopify store
 *  included, in Canadian dollars). `preview` is the home page's « Votre boutique » panel. */
export function TisheHome({ preview }: { preview?: ReactNode }) { return <TisheGate title="The Ivory Sukundu"><Home preview={preview} /></TisheGate>; }
function Home({ preview }: { preview?: ReactNode }) {
  const { account } = useAdmin();
  const { data: o, error, reload } = useOverview();
  const legacy = useLegacy();
  const [fixing, setFixing] = useState('');
  // a sale that arrives while the home is open: read again every minute, without the loader (only while in view)
  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === 'visible') tisheCall('overview', {}, account.userId).then((j) => tisheSet('overview', j), () => undefined); }, 60e3); return () => window.clearInterval(t); }, [account.userId]);
  const [fresh, dismiss] = useFreshOrders(o?.orders, (x) => ({ id: x.id, number: String(x.number ?? '—'), who: x.name || x.email || 'Cliente', detail: x.shipping ? [x.shipping.city, x.shipping.country].filter(Boolean).join(', ') : (x.country ?? ''), amount: cents(x.total, x.currency), value: (x.total || 0) / 100, href: `/admin/commandes/?tx=${encodeURIComponent(x.id)}` }));
  if (error && !o) return <TisheError title="The Ivory Sukundu" error={error} retry={reload} />;
  if (!o) return <><PageHead title="The Ivory Sukundu" /><CloudLoader /></>;
  const live = o.orders.filter((x) => x.status !== 'cancelled' && !x.refunded).map((x) => ({ at: new Date(x.createdAt), amount: (x.settled || x.total || 0) / 100 }));
  // #1001 was a test at 0 $: it would only pull the average down
  const all = live.concat(legacy.filter((x) => x.total > 0).map((x) => ({ at: new Date(x.createdAt), amount: x.total })));
  const s = o.setup ?? {};
  const toOrder = o.stats.todo.toOrder, waiting = o.stats.todo.awaitingTracking;
  const hello = greeting(account.firstName);
  async function setup() {
    setFixing('busy');
    try { const j = await tisheCall<{ webhook?: boolean }>('setup', {}, account.userId); setFixing(j.webhook ? 'Les commandes payées arrivent maintenant toutes seules.' : 'La réparation n’a pas marché.'); tisheDrop('overview'); }
    catch (e) { setFixing((e as Error).message); }
  }
  return (
    <>
      <NewOrderToast items={fresh} onClose={dismiss} format={dollars} />
      <PageHead title={<Reveal text={hello} />} sub="The Ivory Sukundu"
        action={<ButtonLink variant="secondary" icon="eye" href={TISHE.site} target="_blank" rel="noopener">Voir la boutique</ButtonLink>} />
      {!s.stripe || s.testMode || (s.stripe && !s.webhook) || !s.resend ? (
        <section className={styles.warn}>
          {!s.stripe ? <p><b>La boutique ne peut pas encore encaisser.</b> La clé Stripe n’est pas branchée sur le site : à ajouter sur Vercel (projet « tishe »), Settings › Environment Variables : <code>STRIPE_SECRET_KEY</code>.</p> : null}
          {s.stripe && s.testMode ? <p>Stripe est en mode test : les paiements ne sont pas réels.</p> : null}
          {s.stripe && !s.webhook ? <p>Les commandes payées n’arrivent pas toutes seules. <Button variant="secondary" busy={fixing === 'busy'} onClick={() => void setup()}>Réparer</Button>{fixing && fixing !== 'busy' ? ` ${fixing}` : ''}</p> : null}
          {!s.resend ? <p>Les e-mails aux clientes ne partent pas (Resend n’est pas branché sur le site).</p> : null}
        </section>
      ) : null}

      <div className={home.layout}>
      <div className={home.mainCol}>
      <section className={`${plate.plate} ${home.today}`} aria-label="Aujourd’hui" data-fresh={toOrder ? '' : undefined}>
        <Link className={home.todayMain} href="/admin/commandes/?statut=new">{toOrder ? <RainbowBag size={46} /> : null}<span><small>Aujourd’hui</small><b>{toOrder ? `${plural(toOrder, 'commande', 'commandes')} à commander` : 'Rien à commander'}</b>{waiting ? <em>{plural(waiting, 'commande', 'commandes')} en attente du suivi</em> : null}</span><Icon name="chevron" size={18} /></Link>
        <Link className={home.todayBtn} href={toOrder ? '/admin/commandes/?statut=new' : '/admin/commandes/'}><Icon name="receipt" size={18} />Voir les commandes</Link>
      </section>

      <SalesCard points={all} format={dollars} note="$ CA, Shopify compris" />

      <section className={`${plate.plate} ${home.orders}`}>
        <div className={admin.cardHead}><h2>Dernières commandes</h2><Link href="/admin/commandes/">Tout voir</Link></div>
        <ul className={admin.rows}>
          {o.orders.slice(0, 5).map((x) => (
            <li key={x.id}>
              <Link href={`/admin/commandes/?tx=${encodeURIComponent(x.id)}`} className={admin.row}>
                <span className={admin.rowMain}><b>N° {x.number ?? '—'} · {x.name || x.email || 'Cliente'}</b><small className={home.meta}>{when(x.createdAt)}<TishePill status={x.status} /></small></span>
                <span className={admin.amount}>{cents(x.total, x.currency)}</span>
                <Icon name="chevron" size={16} />
              </Link>
            </li>
          ))}
          {o.orders.length < 5 ? legacy.slice(0, 5 - o.orders.length).map((x) => (
            <li key={x.number}>
              <a href={x.href} target={x.out ? '_blank' : undefined} rel={x.out ? 'noopener' : undefined} className={admin.row}>
                <span className={admin.rowMain}><b>N° {x.number} · ancienne boutique Shopify</b><small className={home.meta}>{when(x.createdAt)}<span className={styles.pill} data-tone="ok">Livrée</span></small></span>
                <span className={admin.amount}>{dollars(x.total)}</span>
                <Icon name="chevron" size={16} />
              </a>
            </li>
          )) : null}
        </ul>
      </section>
      </div>
      {preview}
      </div>
    </>
  );
}
