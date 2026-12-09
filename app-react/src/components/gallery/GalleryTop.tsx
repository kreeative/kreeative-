'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/ui/Icon';
import { currentUser } from '@/lib/auth';
import styles from './top.module.css';

/** The bar of the public gallery and of the designers' pages: Jehre, the gallery, the designers, her account. */
export function GalleryTop({ on }: { on?: 'galerie' | 'designers' }) {
  const [logged, setLogged] = useState(false);
  useEffect(() => { void currentUser().then((u) => setLogged(!!u)); }, []);
  return (
    <header className={styles.top}>
      <Link href="/" className={styles.logo} aria-label="Jehre, accueil"><Logo height={30} rainbow gradientId="jehre-rainbow-top" /></Link>
      <nav className={styles.nav} aria-label="Jehre">
        <Link href="/modeles/" aria-current={on === 'galerie' ? 'page' : undefined}>Templates</Link>
        <Link href="/designers/" aria-current={on === 'designers' ? 'page' : undefined}>Designers</Link>
        <a href={logged ? '/admin/' : '/compte/#connexion'}>{logged ? 'Mon compte' : 'Se connecter'}</a>
      </nav>
    </header>
  );
}
