import { Icon } from '@/components/ui/Icon';
import styles from './designers.module.css';

/** The bar of the designers' pages: Jehre, the kit, the test. */
export function Top({ on }: { on: 'kit' | 'test' }) {
  return (
    <header className={styles.top}>
      <a href="/" className={styles.logo} aria-label="Jehre, accueil"><Icon name="cloud" size={36} /><span>pour les designers</span></a>
      <nav className={styles.nav} aria-label="Designers">
        <a href="/designers/kit/" aria-current={on === 'kit' ? 'page' : undefined}>Le kit</a>
        <a href="/designers/test/" aria-current={on === 'test' ? 'page' : undefined}>Tester un modèle</a>
      </nav>
    </header>
  );
}
