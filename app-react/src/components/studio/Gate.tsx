'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ButtonLink, Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Logo } from '@/components/ui/Icon';
import { studioAccess, type Access } from '@/lib/studio/api';
import s from './studio.module.css';

/** The Studio is the team's: her Jehre session, then studio_me() on the server. */
export function useStudioAccess(): [Access | 'loading', () => void] {
  const [state, setState] = useState<Access | 'loading'>('loading');
  const check = () => { setState('loading'); void studioAccess().then(setState); };
  useEffect(check, []);
  return [state, check];
}

export function Gate({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <main className={s.gate}>
      <section className={s.gateCard}>
        <Logo height={40} rainbow />
        <h1>Studio</h1>
        <p>{text}</p>
        {children}
      </section>
    </main>
  );
}

/** What she sees while the Studio is not hers to open. */
export function AccessGate({ state, retry }: { state: Access | 'loading'; retry: () => void }) {
  if (state === 'loading') return <CloudLoader full label="Ouverture du Studio…" />;
  if (state === 'login') return <Gate text="Connectez-vous avec votre compte Jehre."><ButtonLink href="/compte/#connexion" icon="user">Se connecter</ButtonLink></Gate>;
  if (state === 'denied') return <Gate text="Cet espace est réservé à l’équipe Jehre."><ButtonLink variant="secondary" href="/admin/" icon="back">Mon tableau de bord</ButtonLink></Gate>;
  return <Gate text="Le Studio n’a pas pu s’ouvrir. Vérifiez votre connexion."><Button variant="secondary" icon="refresh" onClick={retry}>Réessayer</Button></Gate>;
}

/** 1024 px and more (read once the page is in the browser: null before) */
export function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(m.matches);
    on(); m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
/** the screen: « phone » under 768 px, « tablet » under 1024 px, else « desk » (the Studio works on all three) */
export type Screen = 'phone' | 'tablet' | 'desk';
export function useScreen(): Screen {
  const read = (): Screen => (typeof window === 'undefined' ? 'desk' : window.innerWidth < 768 ? 'phone' : window.innerWidth < 1024 ? 'tablet' : 'desk');
  const [s, setS] = useState<Screen>(read);
  useEffect(() => {
    const on = () => setS(read());
    on(); window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}
