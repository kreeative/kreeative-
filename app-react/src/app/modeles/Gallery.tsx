'use client';

import { useEffect, useMemo, useState } from 'react';
import { GalleryGrid } from '@/components/gallery/GalleryCard';
import { GalleryTop } from '@/components/gallery/GalleryTop';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { STYLES } from '@/lib/gallery';
import { designerItems, filterGallery, kreeativeItems, PRICES, TABS, type Filters, type GalleryItem } from '@/lib/galleryPublic';
import styles from './gallery.module.css';

const EMPTY: Filters = { q: '', tab: 'populaires', trade: '', kind: '', price: '', style: '' };
const KINDS: [string, string][] = [['boutique', 'Boutique'], ['rendez-vous', 'Rendez-vous']];

/** jehre.com/modeles/ — the gallery: the models of Kreeative and the templates of the designers Jehre validated. */
export function Gallery() {
  const [designers, setDesigners] = useState<GalleryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState<Filters>(EMPTY);
  useEffect(() => { void designerItems().then((l) => { if (l) setDesigners(l); else { setFailed(true); setDesigners([]); } }); }, []);
  const all = useMemo(() => [...kreeativeItems(), ...(designers ?? [])], [designers]);
  const trades = useMemo(() => Array.from(new Set(all.map((x) => x.trade))).sort((a, b) => a.localeCompare(b, 'fr')), [all]);
  const shown = useMemo(() => filterGallery(all, f), [all, f]);
  const set = (k: keyof Filters, v: string) => setF((x) => ({ ...x, [k]: x[k] === v && k !== 'q' && k !== 'tab' ? '' : v }));
  const any = f.q || f.trade || f.kind || f.price || f.style;
  return (
    <main className={styles.page}>
      <GalleryTop on="galerie" />
      <div className={styles.wrap}>
        <header className={styles.hero}>
          <h1>Les templates Jehre</h1>
          <p>Des sites prêts pour votre boutique, dessinés par des designers.</p>
          <label className={styles.search}>
            <Icon name="search" size={20} />
            <input type="search" placeholder="Un nom, un métier, un style, un designer" aria-label="Rechercher un template" value={f.q} onChange={(e) => set('q', e.target.value)} />
          </label>
        </header>

        <div className={styles.tabs} role="group" aria-label="Trier">
          {TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={f.tab === k} onClick={() => set('tab', k)}>{l}</button>)}
        </div>
        <div className={styles.filters}>
          <Chips label="Métier" items={trades.map((t) => [t, t])} value={f.trade} onPick={(v) => set('trade', v)} />
          <Chips label="Type" items={KINDS} value={f.kind} onPick={(v) => set('kind', v)} />
          <Chips label="Prix" items={PRICES.map(([k, l]) => [k, l])} value={f.price} onPick={(v) => set('price', v)} />
          <Chips label="Style" items={STYLES.map((s) => [s, s])} value={f.style} onPick={(v) => set('style', v)} />
        </div>

        <div className={styles.count}>
          <span>{designers === null ? '…' : `${shown.length} template${shown.length > 1 ? 's' : ''}`}</span>
          {any ? <button type="button" className={styles.clear} onClick={() => setF((x) => ({ ...EMPTY, tab: x.tab }))}>Tout effacer</button> : null}
        </div>
        {failed ? <p className={styles.muted}>Les templates des designers n’ont pas pu s’afficher. Réessayez dans un instant.</p> : null}
        {designers === null ? <CloudLoader />
          : shown.length ? <GalleryGrid items={shown} label="Templates" />
          : <div className={styles.none}><p>Aucun template ne correspond.</p><Button variant="secondary" onClick={() => setF(EMPTY)}>Tout effacer</Button></div>}
      </div>
    </main>
  );
}

/** A row of filter chips (one choice at a time; the chosen one again: no filter). */
function Chips({ label, items, value, onPick }: { label: string; items: [string, string][]; value: string; onPick: (v: string) => void }) {
  return (
    <div className={styles.chipRow} role="group" aria-label={label}>
      <span className={styles.chipLabel}>{label}</span>
      {items.map(([k, l]) => <button key={k} type="button" className={styles.chip} aria-pressed={value === k} onClick={() => onPick(k)}>{l}</button>)}
    </div>
  );
}
