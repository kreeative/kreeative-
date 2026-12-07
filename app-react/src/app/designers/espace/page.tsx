import type { Metadata } from 'next';
import { Top } from '../Top';
import { Space } from './Space';
import styles from '../designers.module.css';

export const metadata: Metadata = { title: 'Mon espace designer', robots: { index: false, follow: false } };

export default function SpacePage() {
  return (
    <main className={styles.page}>
      <Top on="espace" />
      <Space />
    </main>
  );
}
