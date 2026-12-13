import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// L'espace des ambassadrices, à part du tableau de bord (comme Atlas) : son argent, son lien, ses amies. Rien de boutique.
export const metadata: Metadata = {
  title: { absolute: 'Ambassadrice · Jehre' },
  robots: { index: false, follow: false },
  icons: { apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Jehre', statusBarStyle: 'default' },
};
export const viewport: Viewport = { themeColor: '#FFFFFF' };

export default function ParrainLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
