import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/Button';
import { money } from '@/lib/format';
import { GALLERY_JEHRE_SHARE, SPACE_SIGNUP, TEMPLATE_MAX, TEMPLATE_MIN } from '@/lib/gallery';
import { Top } from './Top';
import styles from './designers.module.css';

export const metadata: Metadata = {
  title: 'Vendez vos templates sur Jehre',
  description: 'Graphic designers : vendez vos templates de sites aux boutiques de Jehre. 70 % de chaque vente pour vous.',
};

const NB = ' ';
const YOURS = Math.round((1 - GALLERY_JEHRE_SHARE) * 100);

/** jehre.com/designers/ — the door for graphic designers: sell a template, keep 70 %. */
export default function DesignersPage() {
  return (
    <main className={styles.page}>
      <Top />
      <div className={styles.home}>
        <section className={styles.hero}>
          <h1>Vendez vos templates sur Jehre</h1>
          <p className={styles.lead}>Les boutiques de Jehre cherchent un beau site. Proposez-leur le vôtre.</p>
          <div className={styles.acts}>
            <ButtonLink href={SPACE_SIGNUP} iconEnd="arrow">Créer mon espace</ButtonLink>
            <ButtonLink variant="secondary" href="/designers/kit/">Lire le kit</ButtonLink>
          </div>
          <p className={styles.small}>Déjà inscrit ? <a href="/designers/espace/">Mon espace</a></p>
        </section>

        <section className={styles.share} aria-label="Ce que vous gagnez">
          <b>{YOURS}{NB}%</b>
          <span>de chaque vente pour vous.<br />Vous fixez le prix, de {money(TEMPLATE_MIN)} à {money(TEMPLATE_MAX)}.</span>
        </section>

        <section aria-labelledby="how">
          <h2 id="how">Comment ça marche</h2>
          <ol className={styles.steps}>
            <li><b>1. Créez</b>Votre template, avec le kit et le modèle de départ.</li>
            <li><b>2. Testez</b>Le test dit ce qui manque. Puis envoyez-le.</li>
            <li><b>3. Vendez</b>Jehre le valide, il entre dans la galerie.</li>
          </ol>
        </section>
      </div>
    </main>
  );
}
