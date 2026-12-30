'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { CreaEmpty, CreaHead, Pill, useHello, When } from '@/components/crea/CreaShell';
import { useCrea } from '@/components/crea/CreaContext';
import { frDate, listPayments, listQuotes, money, STATUS, type Payment, type Quote, type Status } from '@/lib/crea';
import styles from './crea-pages.module.css';

/* Her quotes, the newest first: who, what, how much, where it is (sent, seen, signed, paid). A transfer to check
   says so on its quote. Filters: all, to follow (sent or seen), signed, paid. */
const FILTERS: { id: string; label: string; test: (s: Status) => boolean }[] = [
  { id: 'all', label: 'Tous', test: () => true },
  { id: 'open', label: 'En attente', test: (s) => s === 'envoye' || s === 'vu' },
  { id: 'signed', label: 'Signés', test: (s) => s === 'signe' || s === 'acompte' },
  { id: 'paid', label: 'Soldés', test: (s) => s === 'solde' },
  { id: 'draft', label: 'Brouillons', test: (s) => s === 'brouillon' },
];

export default function QuotesPage() {
  const { profile, firstName } = useCrea();
  const [quotes, setQuotes] = useState<Quote[] | null>(null);
  const [pays, setPays] = useState<Payment[]>([]);
  const [filter, setFilter] = useState('all');
  useEffect(() => { void Promise.all([listQuotes(), listPayments()]).then(([q, p]) => { setQuotes(q); setPays(p); }); }, []);
  const toCheck = useMemo(() => new Set(pays.filter((p) => p.status === 'a_verifier').map((p) => p.quote_id)), [pays]);
  const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0]!;
  const shown = (quotes ?? []).filter((q) => f.test(q.status));
  const signedSum = (quotes ?? []).filter((q) => ['signe', 'acompte', 'solde'].includes(q.status));
  const cur = profile?.currency ?? 'XOF';
  const { hello, when } = useHello(firstName.split(' ')[0] ?? '');

  return (
    <>
      <CreaHead title={hello} sub={<>{when ? <><When>{when}</When> · </> : null}vos devis, signés et payés en ligne.</>} action={<ButtonLink href="/crea/devis/?nouveau=1" icon="plus">Nouveau devis</ButtonLink>} />
      {!profile ? (
        <div className={styles.start}>
          <span className={styles.startIcon}><Icon name="user" size={20} /></span>
          <div><b>Commencez par vos infos</b><p>Votre nom, votre logo et vos moyens de paiement apparaissent sur chaque devis.</p></div>
          <ButtonLink variant="secondary" href="/crea/infos/">Remplir</ButtonLink>
        </div>
      ) : null}
      {quotes && quotes.length ? (
        <>
          <div className={styles.stats}>
            <div><p>Devis</p><b>{quotes.length}</b></div>
            <div><p>Signés</p><b>{signedSum.length}</b></div>
            <div><p>Montant signé</p><b>{money(signedSum.filter((q) => q.currency === cur).reduce((n, q) => n + q.total, 0), cur)}</b></div>
          </div>
          <div className={styles.tabs} role="tablist" aria-label="Filtrer les devis">
            {FILTERS.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x.id === filter} className={styles.tab} onClick={() => setFilter(x.id)}>{x.label}</button>)}
          </div>
          {shown.length ? (
            <ul className={styles.list}>
              {shown.map((q) => (
                <li key={q.id}>
                  <Link className={styles.row} href={`/crea/devis/?id=${q.id}`}>
                    <span className={styles.num}>N° {q.number}</span>
                    <span className={styles.who}><b>{q.client?.name || 'Sans client'}</b><span>{q.title || 'Sans titre'} · {frDate(q.created_at)}</span></span>
                    <span className={styles.amount}>{money(q.total, q.currency)}</span>
                    <span className={styles.state}>{toCheck.has(q.id) ? <Pill tone="yellow">Paiement à vérifier</Pill> : <Pill tone={STATUS[q.status].tone}>{STATUS[q.status].label}</Pill>}</span>
                    <Icon name="chevron" size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className={styles.none}>Aucun devis ici.</p>}
        </>
      ) : quotes ? (
        <CreaEmpty icon="receipt" title="Pas encore de devis" action={<ButtonLink href="/crea/devis/?nouveau=1" icon="plus">Créer mon premier devis</ButtonLink>}>
          Votre client le reçoit par WhatsApp ou par e-mail, le signe sur son téléphone et paie l’acompte.
        </CreaEmpty>
      ) : <p className={styles.none}>Chargement…</p>}
    </>
  );
}
