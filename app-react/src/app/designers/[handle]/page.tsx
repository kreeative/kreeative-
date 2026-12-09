'use client';

import { use, useEffect, useState } from 'react';
import { GalleryGrid } from '@/components/gallery/GalleryCard';
import { GalleryTop } from '@/components/gallery/GalleryTop';
import { ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { designerPage, type GalleryItem, type PublicDesigner } from '@/lib/galleryPublic';
import page from '../../modeles/gallery.module.css';
import styles from './designer.module.css';

/** jehre.com/designers/<pseudo>/ — a designer's public page: her photo, name, short line, country, portfolio, and her
 *  templates Jehre validated (one card each). Only public profiles and validated templates can be read. */
export default function DesignerPublicPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = use(params);
  const [got, setGot] = useState<{ designer: PublicDesigner; items: GalleryItem[] } | null | undefined>(undefined);
  const [error, setError] = useState(false);
  useEffect(() => { void designerPage(handle.toLowerCase()).then((r) => { if (r === undefined) { setError(true); setGot(null); } else setGot(r); }); }, [handle]);
  return (
    <main className={page.page}>
      <GalleryTop on="designers" />
      <div className={page.wrap}>
        {got === undefined ? <CloudLoader />
          : !got ? <div className={page.none}><p>{error ? 'Cette page n’a pas pu s’afficher. Réessayez.' : 'Ce designer n’a pas de page.'}</p><ButtonLink variant="secondary" href="/modeles/">Voir les templates</ButtonLink></div>
          : (
            <>
              <header className={styles.head}>
                <span className={styles.photo} aria-hidden="true">{got.designer.photo ? <img src={got.designer.photo} alt="" /> : got.designer.public_name.slice(0, 1).toUpperCase()}</span>
                <h1>{got.designer.public_name}</h1>
                <p className={styles.where}><Icon name="pin" size={14} />{got.designer.country}</p>
                {got.designer.bio ? <p className={styles.bio}>{got.designer.bio}</p> : null}
                <a className={styles.ext} href={got.designer.portfolio} target="_blank" rel="noopener noreferrer"><Icon name="external" size={14} />Portfolio</a>
              </header>
              <h2 className={styles.h2}>Ses templates <span>{got.items.length}</span></h2>
              {got.items.length ? <GalleryGrid items={got.items} label={`Templates de ${got.designer.public_name}`} showDesigner={false} />
                : <p className={page.muted}>Ses templates arrivent bientôt.</p>}
            </>
          )}
      </div>
    </main>
  );
}
