import type { Metadata } from 'next';
import { Top } from '../Top';
import { Tester } from './Tester';
import styles from '../designers.module.css';

export const metadata: Metadata = {
  title: 'Tester un modèle',
  description: 'Essayez votre modèle de site avec une boutique de 16 produits : ce qui marche, ce qui manque.',
};

export default function TestPage() {
  return (
    <main className={styles.page}>
      <Top on="test" />
      <Tester />
    </main>
  );
}
