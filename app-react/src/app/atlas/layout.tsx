import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

// Atlas installs on a phone's home screen as its own app (« Atlas · Jehre », the cloud), opened at admin.jehre.com/
export const metadata: Metadata = {
  title: { absolute: 'Atlas · Jehre' },
  robots: { index: false, follow: false },
  manifest: '/atlas.webmanifest',
  applicationName: 'Atlas · Jehre',
  appleWebApp: { capable: true, title: 'Atlas', statusBarStyle: 'default' },
  icons: { icon: [{ url: '/atlas-icon-192.png', sizes: '192x192', type: 'image/png' }], apple: [{ url: '/atlas-apple-touch-icon.png', sizes: '180x180' }] },
  other: { 'apple-mobile-web-app-capable': 'yes' },
};
export const viewport: Viewport = { themeColor: '#FFFFFF' };

export default function AtlasLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
