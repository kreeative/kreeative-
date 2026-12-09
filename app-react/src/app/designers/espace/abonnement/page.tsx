'use client';

import { useEffect, useState } from 'react';
import { PageHead } from '@/components/admin/AdminShell';
import { ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Notice } from '@/components/ui/Notice';
import { loadProfile } from '@/lib/account';
import { hasPlan, planOf, PLANS } from '@/lib/billing';
import { money } from '@/lib/format';
import { STUDIO_PAGE, studioState, type StudioState } from '@/lib/gallery';
import { listStores, storeName, type Store } from '@/lib/stores';
import { useDesignerSpace } from '../DesignerContext';
import admin from '../../../admin/admin.module.css';
import styles from '../espace.module.css';

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const STATE: Record<Exclude<StudioState['status'], 'none'>, [string, 'ok' | 'warn' | 'err']> = {
  active: ['Actif', 'ok'], trial: ['Essai', 'ok'], canceling: ['Se termine', 'warn'], due: ['À renouveler', 'err'],
};
const END: Record<Exclude<StudioState['status'], 'none'>, string> = { active: 'Prochain renouvellement', trial: 'Fin de l’essai', canceling: 'Se termine le', due: 'À renouveler avant le' };
/** The plans page of the dashboard: a plan is chosen there, for one site (one store). No other payment here. */
const PLANS_PAGE = '/admin/abonnement/';
const FROM = Math.min(...PLANS.map((p) => p.month));

/** jehre.com/designers/espace/abonnement/ — as on Framer: signing up, creating and designing are free; publishing a site
 *  takes a store plan FOR THAT SITE (Essentiel to Entreprise, per month). Her sites and their plan; a Studio
 *  subscription she already had is shown too. */
export default function Subscription() {
  const { userId } = useDesignerSpace();
  const [stores, setStores] = useState<Store[] | null | undefined>(undefined);
  const [studio, setStudio] = useState<StudioState | null>(null);
  useEffect(() => {
    void listStores(userId).then((l) => setStores(l.filter((s) => s.role === 'owner'))).catch(() => setStores(null));
    void loadProfile(userId).then((p) => setStudio(p ? studioState(p.studio) : null));
  }, [userId]);
  return (
    <div className={styles.narrow}>
      <PageHead title="Abonnement" sub="Créer et dessiner : gratuit. Publier un site : une formule par site." />
      <section className={admin.card} aria-label="Comment ça marche">
        <p className={styles.lead}>Votre espace designer est gratuit. Pour mettre un site en ligne, choisissez une formule boutique pour ce site, par mois.</p>
        <p className={admin.muted}>De {PLANS[0]!.name} à {PLANS[PLANS.length - 1]!.name}, dès {money(FROM)} par mois.</p>
      </section>
      {stores === undefined ? <CloudLoader />
        : stores === null ? <Notice tone="error">Vos sites n’ont pas pu s’afficher. Réessayez.</Notice>
        : (
          <section className={admin.card} aria-label="Mes sites">
            <div className={admin.cardHead}><h2>Mes sites</h2></div>
            {stores.length ? (
              <ul className={styles.rows}>
                {stores.map((s) => (
                  <li key={s.id} className={styles.row}>
                    <span className={styles.rowMain}><b>{storeName(s)}</b><small>{s.slug}.store.jehre.com · {s.published ? 'en ligne' : 'hors ligne'}</small></span>
                    <span className={styles.pill} data-tone={hasPlan(s.plan) ? 'ok' : undefined}>{planOf(s.plan).name}</span>
                  </li>
                ))}
              </ul>
            ) : <p className={admin.muted}>Aucun site pour l’instant.</p>}
            <div className={styles.acts}><ButtonLink href={PLANS_PAGE} iconEnd="arrow">{stores.length ? 'Choisir une formule' : 'Voir les formules'}</ButtonLink></div>
          </section>
        )}
      {studio && studio.status !== 'none' ? (
        <section className={admin.card} aria-label="Votre abonnement Studio">
          <div className={admin.cardHead}><h2>{studio.name}</h2><span className={styles.pill} data-tone={STATE[studio.status][1]}>{STATE[studio.status][0]}</span></div>
          <dl className={styles.facts}>
            <div><dt>Formule</dt><dd>{studio.name}</dd></div>
            <div><dt>{END[studio.status]}</dt><dd>{day(studio.endsAt)}</dd></div>
          </dl>
          <div className={styles.acts}><ButtonLink variant="secondary" href={STUDIO_PAGE}>Gérer</ButtonLink></div>
        </section>
      ) : null}
    </div>
  );
}
