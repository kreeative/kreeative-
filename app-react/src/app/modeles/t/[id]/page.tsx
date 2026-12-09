'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { Designer, GalleryGrid } from '@/components/gallery/GalleryCard';
import { GalleryTop } from '@/components/gallery/GalleryTop';
import { LivePreview } from '@/components/gallery/LivePreview';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { money } from '@/lib/format';
import { templateById, type GalleryItem, type PublicDesigner } from '@/lib/galleryPublic';
import page from '../../gallery.module.css';
import styles from './template.module.css';

type Got = { item: GalleryItem; designer: PublicDesigner | null; others: GalleryItem[]; shots: string[] };

/** jehre.com/modeles/t/<id>/ — a designer's template: its demo live (computer or phone), its pages, its price, its
 *  designer and her other templates. Buying a designer's template is not open yet: « Bientôt disponible ». */
export default function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [got, setGot] = useState<Got | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [phone, setPhone] = useState(false);
  useEffect(() => { void templateById(id).then((r) => { if (r === undefined) { setError(true); setGot(null); } else setGot(r); }); }, [id]);
  return (
    <main className={page.page}>
      <GalleryTop on="galerie" />
      <div className={page.wrap}>
        <Link href="/modeles/" className={styles.back}><Icon name="back" size={16} />Tous les templates</Link>
        {got === undefined ? <CloudLoader />
          : !got ? <div className={page.none}><p>{error ? 'Le template n’a pas pu s’afficher. Réessayez.' : 'Ce template n’est pas dans la galerie.'}</p><ButtonLink variant="secondary" href="/modeles/">Voir les templates</ButtonLink></div>
          : (
            <>
              <div className={styles.layout}>
                <section className={styles.info} aria-label="Le template">
                  <h1>{got.item.name}</h1>
                  <p className={styles.meta}>{got.item.trade} · {got.item.kind === 'rendez-vous' ? 'Rendez-vous' : 'Boutique'} · {got.item.style}</p>
                  <Designer d={got.item.designer} />
                  <p className={styles.price}>{money(got.item.price)}<small>payé une seule fois</small></p>
                  <Button block disabled icon="sparkle">Bientôt disponible</Button>
                  <p className={styles.small}>L’achat des templates de designers ouvre bientôt sur Jehre.</p>
                  {got.item.pages.length ? (
                    <div className={styles.pages}><b>Pages</b><ul>{got.item.pages.map((p) => <li key={p.path}>{p.name}</li>)}</ul></div>
                  ) : null}
                  {got.item.demo ? <a className={styles.ext} href={got.item.demo} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} />Ouvrir la démo</a> : null}
                </section>
                <section className={styles.stage} aria-label="Aperçu">
                  <div className={styles.switch} role="group" aria-label="Taille de l’aperçu">
                    <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}><Icon name="desktop" size={16} />Ordinateur</button>
                    <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}><Icon name="phone" size={16} />Téléphone</button>
                  </div>
                  {got.item.demo ? <LivePreview url={got.item.demo} phone={phone} title={`Aperçu de ${got.item.name}`} height={640} /> : null}
                </section>
              </div>
              {got.others.length ? (
                <section className={styles.more} aria-label="Du même designer">
                  <h2>Du même designer</h2>
                  <GalleryGrid items={got.others} label={`Autres templates de ${got.item.designer.name}`} showDesigner={false} />
                </section>
              ) : null}
            </>
          )}
      </div>
    </main>
  );
}
