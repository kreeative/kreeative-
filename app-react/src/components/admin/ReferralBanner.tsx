'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { isMirror } from '@/lib/mirror';
import { myReferrals, type Referral } from '@/lib/referral';
import styles from './ReferralBanner.module.css';

/* L'écran d'accueil de la marraine : une amie s'est inscrite avec son lien → une carte parmi les autres, en haut de
   l'accueil (blanche, texte gris, aucun bord coloré). Elle reste jusqu'à ce que la marraine la supprime (la croix) ;
   « Voir » ouvre la page Parrainage. Supprimée une fois, elle ne revient plus pour ces amies (gardé sur l'appareil). */

const SEEN_KEY = 'jeere-parrainage-vu';

function readSeen(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}
function keepSeen(ids: string[]) {
  try { window.localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...readSeen(), ...ids])].slice(-200))); } catch { /* elle la reverra */ }
}

/** « Mariam », « Mariam et Fatou », « Mariam et 2 autres amies » */
function who(list: Referral[]): string {
  const names = list.map((r) => r.firstName || 'Quelqu’un');
  const [a = 'Quelqu’un', b = 'quelqu’un'] = names;
  if (names.length === 1) return a;
  if (names.length === 2) return `${a} et ${b}`;
  return `${a} et ${names.length - 1} autres personnes`;
}

export function ReferralBanner() {
  const [news, setNews] = useState<Referral[]>([]);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (isMirror()) return;
    let on = true;
    void myReferrals().then((list) => {
      if (!on || !list) return;
      const seen = new Set(readSeen());
      setNews(list.filter((r) => r.status !== 'annulee' && !seen.has(r.id)));
    });
    return () => { on = false; };
  }, []);

  if (!news.length) return null;
  const close = () => { keepSeen(news.map((r) => r.id)); setLeaving(true); setTimeout(() => setNews([]), 180); };
  const one = news.length === 1;

  return (
    <div className={styles.banner} role="status" aria-label="Parrainage" data-leaving={leaving || undefined}>
      <Icon name="users" size={20} className={styles.icon} />
      <p className={styles.text}>
        <b>{who(news)}</b> {one ? 'vient de s’inscrire' : 'viennent de s’inscrire'} avec ton lien.
      </p>
      <Link href="/admin/parrainage/" className={styles.see} onClick={() => keepSeen(news.map((r) => r.id))}>Voir</Link>
      <button type="button" className={styles.close} onClick={close} aria-label="Supprimer la notification">
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
