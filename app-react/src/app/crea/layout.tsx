import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CreaProvider } from '@/components/crea/CreaContext';
import { CreaShell } from '@/components/crea/CreaShell';
import { CloudLoader } from '@/components/ui/CloudLoader';

// Jehre Créa: the creatives' space (crea.jehre.com, and /crea/ on the dashboard's address). Never indexed.
export const metadata: Metadata = { title: 'Jehre Créa', robots: { index: false, follow: false } };

export default function CreaLayout({ children }: { children: ReactNode }) {
  return (
    <CreaProvider fallback={<CloudLoader full label="Ouverture de Jehre Créa…" />}>
      <CreaShell>{children}</CreaShell>
    </CreaProvider>
  );
}
