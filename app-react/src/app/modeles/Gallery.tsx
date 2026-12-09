'use client';

import { useEffect, useMemo, useState } from 'react';
import { GalleryGrid } from '@/components/gallery/GalleryCard';
import { GalleryTop } from '@/components/gallery/GalleryTop';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { MultiMenu } from '@/components/ui/Menu';
import { STYLES } from '@/lib/gallery';
import { designerItems, filterGallery, kreeativeItems, PRICES, TABS, type Filters, type GalleryItem } from '@/lib/galleryPublic';
import styles from './gallery.module.css';

const EMPTY: Filters = { q: '', tab: 'populaires', trade: [], kind: [], price: [], style: [] };
const KINDS = [{ value: 'boutique', label: 'Boutique' }, { value: 'rendez-vous', label: 'Rendez-vous' }];
type Pick = 'trade' | 'kind' | 'price' | 'style';

/** jehre.com/modeles/ — the gallery: the models of Kreeative and the templates of the designers Jehre validated. */
export function Gallery() {
  const [designers, setDesigners] = useState<GalleryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState<Filters>(EMPTY);
  useEffect(() => { void designerItems().then((l) => { if (l) setDesigners(l); else { setFailed(true); setDesigners([]); } }); }, []);
  const all = useMemo(() => [...kreeativeItems(), ...(designers ?? [])], [designers]);
  const trades = useMemo(() => Array.from(new Set(all.map((x) => x.trade))).sort((a, b) => a.localeCompare(b, 'fr')), [all]);
  const shown = useMemo(() => filterGallery(all, f), [all, f]);
  const pick = (k: Pick) => (v: string[]) => setF((x) => ({ ...x, [k]: v }));
  const picked = f.trade.length || f.kind.length || f.price.length || f.style.length;
  const clearPicks = () => setF((x) => ({ ...x, trade: [], kind: [], price: [], style: [] }));
  return (
    <main className={styles.page}>
      <GalleryTop on="galerie" />
      <div className={styles.wrap}>
        <header className={styles.hero}>
          <h1>Les templates Jehre</h1>
          <p>Des sites prêts pour votre boutique, dessinés par des designers.</p>
          <label className={styles.search}>
            <Icon name="search" size={20} />
            <input type="search" placeholder="Un nom, un métier, un style, un designer" aria-label="Rechercher un template" value={f.q} onChange={(e) => setF((x) => ({ ...x, q: e.target.value }))} />
          </label>
        </header>

        <div className={styles.tabs} role="group" aria-label="Trier">
          {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={f.tab === k} onClick={() => setF((x) => ({ ...x, tab: k }))}>{l}</button>)}
        </div>
        <div className={styles.filters} role="group" aria-label="Filtres">
          <MultiMenu label="Métier" options={trades.map((t) => ({ value: t, label: t }))} values={f.trade} onChange={pick('trade')} />
          <MultiMenu label="Type" options={KINDS} values={f.kind} onChange={pick('kind')} />
          <MultiMenu label="Prix" options={PRICES.map(([k, l]) => ({ value: k, label: l }))} values={f.price} onChange={pick('price')} />
          <MultiMenu label="Style" options={STYLES.map((x) => ({ value: x, label: x }))} values={f.style} onChange={pick('style')} />
          {picked ? <button type="button" className={styles.clear} onClick={clearPicks}>Effacer</button> : null}
        </div>

        <div className={styles.count}>
          <span>{designers === null ? '…' : `${shown.length} template${shown.length > 1 ? 's' : ''}`}</span>
          {f.q ? <button type="button" className={styles.clear} onClick={() => setF((x) => ({ ...EMPTY, tab: x.tab }))}>Tout effacer</button> : null}
        </div>
        {failed ? <p className={styles.muted}>Les templates des designers n’ont pas pu s’afficher. Réessayez dans un instant.</p> : null}
        {designers === null ? <CloudLoader />
          : shown.length ? <GalleryGrid items={shown} label="Templates" />
          : <div className={styles.none}><p>Aucun template ne correspond.</p><Button variant="secondary" onClick={() => setF(EMPTY)}>Tout effacer</Button></div>}
      </div>
    </main>
  );
}
