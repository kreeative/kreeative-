import { Icon } from '@/components/ui/Icon';
import styles from './designers.module.css';

/** The bar of the designers' pages: Jehre, the kit, the test, their space. */
export function Top({ on }: { on?: 'kit' | 'test' | 'espace' }) {
  return (
    <header className={styles.top}>
      <a href="/designers/" className={styles.logo} aria-label="Jehre pour les designers"><Icon name="cloud" size={36} /><span>pour les designers</span></a>
      <nav className={styles.nav} aria-label="Designers">
        <a href="/designers/kit/" aria-current={on === 'kit' ? 'page' : undefined}>Le kit</a>
        <a href="/designers/test/" aria-current={on === 'test' ? 'page' : undefined}>Tester<span className={styles.wide}> un modèle</span></a>
        <a href="/designers/espace/" aria-current={on === 'espace' ? 'page' : undefined}>Mon espace</a>
      </nav>
    </header>
  );
}
