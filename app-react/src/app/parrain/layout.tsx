import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// L'espace des ambassadrices, à part du tableau de bord (comme Atlas) : son argent, son lien, ses amies. Rien de boutique.
export const metadata: Metadata = {
  title: { absolute: 'Devenir ambassadeur · Jehre' },
  description: 'Gagne de l’argent en aidant les commerces autour de toi à avoir leur site. Jusqu’à 25 % pour toi, 10 % de réduction pour eux.',
  openGraph: { title: 'Devenir ambassadeur Jehre', description: 'Gagne de l’argent en aidant les commerces autour de toi à avoir leur site. Depuis chez toi, partout dans le monde.', url: 'https://jehre.com/parrain/', siteName: 'Jehre', locale: 'fr_FR', type: 'website' },
  robots: { index: false, follow: false },
  icons: { apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Jehre', statusBarStyle: 'default' },
};
export const viewport: Viewport = { themeColor: '#FFFFFF' };

export default function ParrainLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
