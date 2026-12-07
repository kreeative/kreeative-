'use client';

import { useEffect, useState } from 'react';
import { PageHead } from '@/components/admin/AdminShell';
import { ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Notice } from '@/components/ui/Notice';
import { loadProfile } from '@/lib/account';
import { STUDIO_PAGE, studioState, type StudioState } from '@/lib/gallery';
import { useDesignerSpace } from '../DesignerContext';
import admin from '../../../admin/admin.module.css';
import styles from '../espace.module.css';

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const STATE: Record<Exclude<StudioState['status'], 'none'>, [string, 'ok' | 'warn' | 'err']> = {
  active: ['Actif', 'ok'], trial: ['Essai', 'ok'], canceling: ['Se termine', 'warn'], due: ['À renouveler', 'err'],
};
const END: Record<Exclude<StudioState['status'], 'none'>, string> = { active: 'Prochain renouvellement', trial: 'Fin de l’essai', canceling: 'Se termine le', due: 'À renouveler avant le' };

/** jehre.com/designers/espace/abonnement/ — her Jehre subscription (Studio), read from her account. Making stores and
 *  using the editor need one; sending a template to the gallery does not. It is bought on the existing page. */
export default function Subscription() {
  const { userId } = useDesignerSpace();
  const [sub, setSub] = useState<StudioState | null | undefined>(undefined);
  useEffect(() => { void loadProfile(userId).then((p) => setSub(p ? studioState(p.studio) : null)); }, [userId]);
  return (
    <div className={styles.narrow}>
      <PageHead title="Abonnement" sub="Votre formule Jehre." />
      {sub === undefined ? <CloudLoader />
        : sub === null ? <Notice tone="error">Votre abonnement n’a pas pu s’afficher. Réessayez.</Notice>
        : sub.status === 'none' ? (
          <section className={admin.card} aria-label="Votre abonnement">
            <div className={admin.cardHead}><h2>Aucun abonnement</h2></div>
            <p className={styles.lead}>Pour créer des boutiques et utiliser l’éditeur Jehre, il faut un abonnement Studio.</p>
            <p className={admin.muted}>Envoyer vos templates à la galerie reste gratuit.</p>
            <div className={styles.acts}><ButtonLink href={STUDIO_PAGE} iconEnd="arrow">Voir les formules Studio</ButtonLink></div>
          </section>
        ) : (
          <section className={admin.card} aria-label="Votre abonnement">
            <div className={admin.cardHead}><h2>{sub.name}</h2><span className={styles.pill} data-tone={STATE[sub.status][1]}>{STATE[sub.status][0]}</span></div>
            <dl className={styles.facts}>
              <div><dt>Formule</dt><dd>{sub.name}</dd></div>
              {sub.status === 'trial' ? null : <div><dt>Paiement</dt><dd>{sub.period === 'an' ? 'Annuel' : 'Mensuel'}</dd></div>}
              <div><dt>{END[sub.status]}</dt><dd>{day(sub.endsAt)}</dd></div>
            </dl>
            <p className={admin.muted}>Vous pouvez créer des boutiques et utiliser l’éditeur Jehre.</p>
            <div className={styles.acts}><ButtonLink variant="secondary" href={STUDIO_PAGE}>Gérer mon abonnement</ButtonLink></div>
          </section>
        )}
    </div>
  );
}
