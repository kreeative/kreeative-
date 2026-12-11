import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminProvider } from '@/components/admin/AdminContext';
import { AdminShell } from '@/components/admin/AdminShell';
import { CloudLoader } from '@/components/ui/CloudLoader';

// installable like an app (Jehre on the home screen) with its notifications: the same manifest and service worker
// as the previous dashboard, at the same addresses (/admin/manifest.webmanifest, /admin/sw.js; ../../lib/device.ts)
export const metadata: Metadata = {
  title: 'Tableau de bord', robots: { index: false, follow: false },
  manifest: '/admin/manifest.webmanifest',
  icons: { apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Jehre', statusBarStyle: 'default' },
};

function Loading() {
  return <CloudLoader full label="Ouverture de votre tableau de bord…" />;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AdminProvider fallback={<Loading />}>
      <AdminShell>{children}</AdminShell>
    </AdminProvider>
  );
}
