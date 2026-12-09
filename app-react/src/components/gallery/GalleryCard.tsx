import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { money } from '@/lib/format';
import type { GalleryItem } from '@/lib/galleryPublic';
import styles from './gallery.module.css';

/** The cards of the gallery, each on its own: its capture (it scrolls on hover), name, trade, price, its designer. */
export function GalleryGrid({ items, label = 'Templates', showDesigner = true }: { items: GalleryItem[]; label?: string; showDesigner?: boolean }) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {items.map((x) => (
        <li key={`${x.by}-${x.id}`} className={styles.cell}>
          <article className={styles.card} aria-label={x.name}>
            <Link href={x.href} className={styles.thumb} tabIndex={-1} aria-hidden="true">
              {x.thumb ? <img src={x.thumb} alt="" loading="lazy" /> : <Icon name="template" size={28} />}
            </Link>
            <div className={styles.body}>
              <Link href={x.href} className={styles.name}>{x.name}</Link>
              <small className={styles.meta}>{x.trade}{x.kind === 'rendez-vous' ? ' · rendez-vous' : ''}</small>
              <div className={styles.foot}>
                {showDesigner ? <Designer d={x.designer} /> : <span />}
                <b className={styles.price}>{money(x.price)}</b>
              </div>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

/** A designer, small: her photo (or her initial) and her name; her page when she has one. */
export function Designer({ d }: { d: GalleryItem['designer'] }) {
  const face = <span className={styles.avatar} aria-hidden="true">{d.photo ? <img src={d.photo} alt="" /> : d.handle ? d.name.slice(0, 1).toUpperCase() : <Icon name="cloud" size={14} />}</span>;
  return d.handle
    ? <Link href={`/designers/${d.handle}/`} className={styles.by}>{face}<span>{d.name}</span></Link>
    : <span className={styles.by}>{face}<span>{d.name}</span></span>;
}
