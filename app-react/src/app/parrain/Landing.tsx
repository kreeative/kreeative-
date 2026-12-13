'use client';

import { useState } from 'react';
import { ButtonLink } from '@/components/ui/Button';
import { Icon, Logo, type IconName } from '@/components/ui/Icon';
import { approxNote, useZone, zprice } from '@/lib/zone';
import sac from '@/components/parrain/sac.png';
import styles from './landing.module.css';

/* jehre.com/parrain/ without an account: the page « Devenir ambassadeur ». What Jehre is, how it works in three
   steps, what you can earn (in her own money, from her country), the questions, then « Rejoindre ». Open to everyone,
   everywhere. The figures are examples: 10 % of a model (50 000 F / 119,99 $ CA), 15 % of a custom site from
   300 000 F (729,99 $ CA). */
const GAIN = { modele: { xof: 5000, cad: 1200 }, site: { xof: 45000, cad: 10950 } } as const;
const BACK = '/parrain/';
const JOIN = `/compte/?retour=${encodeURIComponent(BACK)}`;
const LOGIN = `${JOIN}#connexion`;

const WHAT: [IconName, string, string, string][] = [
  ['template', 'var(--l-blue)', 'Des modèles de designer', 'Des sites déjà dessinés. Le commerce change ses textes et ses photos.'],
  ['bag', 'var(--l-sun)', 'Commandes et paiements', 'Ses clients commandent et paient en ligne, par mobile money ou par carte.'],
  ['sparkle', 'var(--l-lilac)', 'Ou un site sur mesure', 'Notre équipe le fait pour lui. Toi, tu touches 15 %.'],
];
const FAQ: [string, string][] = [
  ['Quand suis-je payé ?', '14 jours après l’achat (le temps d’un éventuel remboursement). Ensuite, tu retires quand tu veux.'],
  ['Comment je reçois l’argent ?', 'Par PayPal, dès 10 000 F ou 20 $ CA.'],
  ['Qui peut devenir ambassadeur ?', 'Tout le monde, partout dans le monde, même sans boutique. L’inscription est gratuite.'],
  ['Et la personne que j’invite ?', 'Elle a 10 % de réduction sur son modèle, pendant 30 jours.'],
];

export function Landing() {
  const z = useZone();
  const [n, setN] = useState(100);
  const [kind, setKind] = useState<'modele' | 'site'>('modele');
  const g = GAIN[kind];
  const one = zprice(z, g.xof, g.cad);
  const total = zprice(z, g.xof * n, g.cad * n);
  const hero = zprice(z, GAIN.modele.xof * 100, GAIN.modele.cad * 100);
  const note = approxNote(z);
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <a href={BACK} aria-label="Jehre"><Logo height={30} /></a>
        <nav className={styles.topLinks}>
          <a href={LOGIN}>Se connecter</a>
          <a className={styles.topJoin} href={JOIN}>Rejoindre</a>
        </nav>
      </header>
      <main className={styles.board}>
        <div className={styles.wrap}>
          <section className={styles.hero}>
            <div>
              <span className={styles.kicker}><Icon name="userAdd" size={16} />Programme ambassadeur Jehre</span>
              <h1>Gagne de l’argent en aidant les commerces autour de toi.</h1>
              <p className={styles.lead}>Partage ton lien Jehre aux business qui n’ont pas encore de site. Ils ont 10 % de réduction, toi tu touches 10 % en argent. Depuis chez toi, à ton rythme, partout dans le monde.</p>
              <ButtonLink variant="ink" href={JOIN} iconEnd="arrow">Rejoindre le parrainage</ButtonLink>
            </div>
            <div className={styles.heroCard} aria-label="Exemple de gains">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <span className={styles.coin} aria-hidden="true"><img src={sac.src} alt="" width={34} height={46} /></span>
              <small>Exemple : 100 ventes</small>
              <p className={styles.heroBig}>{hero}</p>
              <small>10 % de chaque modèle vendu avec ton lien</small>
              <span className={styles.pill}><Icon name="wallet" size={16} />Retiré par PayPal</span>
            </div>
          </section>

          <section className={styles.block} aria-labelledby="l-what">
            <h2 id="l-what">Jehre, c’est quoi ?</h2>
            <p className={styles.sub}>La boutique en ligne des commerces, prête en quelques minutes.</p>
            <div className={styles.three}>
              {WHAT.map(([icon, bg, t, d]) => <div key={t} className={styles.card}><span className={styles.ico} style={{ background: bg }}><Icon name={icon} size={20} /></span><b>{t}</b><p>{d}</p></div>)}
            </div>
          </section>

          <section className={styles.block} aria-labelledby="l-how">
            <h2 id="l-how">Comment ça marche</h2>
            <p className={styles.sub}>Trois étapes. Pas besoin de savoir faire un site.</p>
            <ol className={styles.three}>
              <li className={styles.step} style={{ background: 'var(--l-blue)' }}><span className={styles.n}>1</span><b>Repère des commerces</b><p>Coiffure, mode, restaurant, beauté… autour de toi, sur Instagram ou TikTok : ceux qui n’ont pas de site.</p></li>
              <li className={styles.step} style={{ background: 'var(--l-lilac)' }}><span className={styles.n}>2</span><b>Envoie ton lien</b><p>Par e-mail ou par WhatsApp. Un message tout prêt t’attend dans ton espace.</p>
                <p className={styles.msg}>« Bonjour ! J’ai vu votre page, vos produits sont top. Avec Jehre vous pouvez avoir votre boutique en ligne en quelques minutes, et −10 % avec mon lien : jehre.com/compte/?parrain=… »</p></li>
              <li className={styles.step} style={{ background: 'var(--l-mint)' }}><span className={styles.n}>3</span><b>Touche ton argent</b><p>Dès qu’il achète, ton gain arrive. 14 jours plus tard, tu le retires par PayPal.</p></li>
            </ol>
          </section>

          <section className={styles.block} aria-labelledby="l-calc">
            <h2 id="l-calc">Combien tu peux gagner</h2>
            <p className={styles.sub}>Bouge le curseur.</p>
            <div className={styles.calc}>
              <div>
                <label className={styles.label} htmlFor="l-n">Ventes avec ton lien</label>
                <p className={styles.count}><b>{n}</b> vente{n > 1 ? 's' : ''}</p>
                <input id="l-n" className={styles.range} type="range" min={1} max={200} value={n} onChange={(e) => setN(Number(e.target.value))} />
                <div className={styles.seg} role="radiogroup" aria-label="Type de vente">
                  <button type="button" role="radio" aria-checked={kind === 'modele'} onClick={() => setKind('modele')}>Modèle · 10 %</button>
                  <button type="button" role="radio" aria-checked={kind === 'site'} onClick={() => setKind('site')}>Site sur mesure · 15 %</button>
                </div>
              </div>
              <div className={styles.result} aria-live="polite">
                <small>Tu gagnes</small>
                <p className={styles.resultBig} data-testid="gain">{total}</p>
                <p>{n} × {one} ({kind === 'modele' ? '10 % d’un modèle' : '15 % d’un site sur mesure, à partir de'} {kind === 'modele' ? zprice(z, 50000, 11999) : zprice(z, 300000, 72999)}). Exemple : ce que tu gagnes dépend de tes ventes.</p>
                {note ? <p>{note}</p> : null}
              </div>
            </div>
          </section>

          <section className={styles.block} aria-labelledby="l-faq">
            <h2 id="l-faq">Questions fréquentes</h2>
            <div className={styles.faq}>{FAQ.map(([q, a]) => <div key={q}><b>{q}</b><p>{a}</p></div>)}</div>
          </section>

          <section className={styles.cta}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sac.src} alt="" width={54} height={72} />
            <h2>Prêt à commencer ?</h2>
            <p>L’inscription prend une minute.</p>
            <ButtonLink variant="secondary" href={JOIN} iconEnd="arrow">Rejoindre le parrainage</ButtonLink>
          </section>
        </div>
      </main>
    </div>
  );
}
