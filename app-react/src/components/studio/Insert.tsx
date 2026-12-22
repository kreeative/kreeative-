'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { INSERT_ITEMS, searchItems, type InsertId, type InsertSection, type SectionId } from '@/lib/studio/blocks';
import { iconLabel, searchIcons } from '@/lib/studio/iconNames';
import { productsOf, type StoreData } from '@/lib/studio/jehre';
import { PREFABS, prefabDoc, type PrefabId } from '@/lib/studio/prefab';
import { BASE_CSS, render } from '@/lib/studio/render';
import { kit } from './Kit';
import e from './editor.module.css';

const SECTIONS: InsertSection[] = ['Éléments', 'Interactifs', 'Médias', 'Sections', 'Jehre', 'CMS'];

/** « Insérer »: what can be put on the page, found by a word. A click puts it into the selected container (or
 *  just after the selected element; else at the end of the page). A section goes on the page, after the selected one. */
export function Insert({ onInsert, onIcon, onPrefab, data }: { onInsert: (id: InsertId) => void; onIcon: (name: IconName) => void; onPrefab: (id: PrefabId) => void; data: StoreData | null }) {
  const [q, setQ] = useState('');
  const word = q.trim().toLowerCase();
  const prefabs = PREFABS.filter((x) => !word || `pages toutes faites page ${x.label}`.toLowerCase().includes(word));
  const items = useMemo(() => searchItems(q), [q]);
  const icons = useMemo(() => (q.trim() ? searchIcons(q).slice(0, 24) : []), [q]);
  const count = productsOf(data?.fiche ?? null).length;
  return (
    <div className={e.insert}>
      <div className={e.insertSearch}>
        <Icon name="search" size={14} />
        <input className={kit.input} type="search" aria-label="Rechercher un élément" placeholder="Rechercher" value={q} onChange={(ev) => setQ(ev.target.value)} spellCheck={false} />
      </div>
      {prefabs.length ? (
        <section className={e.insertSec} aria-label="Pages toutes faites">
          <h3>Pages toutes faites</h3>
          <div className={e.sectionGrid}>
            {prefabs.map((x) => (
              <button key={x.id} type="button" className={e.sectionTile} onClick={() => onPrefab(x.id)} title={x.label}>
                <PrefabThumb id={x.id} data={data} /><span>{x.label}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      {SECTIONS.map((sec) => {
        const list = items.filter((it) => it.section === sec);
        if (!list.length) return null;
        return (
          <section key={sec} className={e.insertSec} aria-label={sec}>
            <h3>{sec}</h3>
            {sec === 'Jehre' ? <p className={e.insertNote}>{data?.fiche ? `${data.slug} · ${count} produit${count > 1 ? 's' : ''}` : data ? 'Boutique non publiée : les blocs montrent un exemple.' : 'Lecture de la boutique…'}</p> : null}
            {sec === 'Sections' ? (
              <div className={e.sectionGrid}>
                {list.map((it) => (
                  <button key={it.id} type="button" className={e.sectionTile} onClick={() => onInsert(it.id)} title={it.label}>
                    <SectionThumb id={it.id as SectionId} /><span>{it.label}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className={e.insertGrid}>
                {list.map((it) => (
                  <button key={`${sec}-${it.id}`} type="button" className={e.insertTile} onClick={() => onInsert(it.id)} title={it.label}>
                    <Icon name={it.icon} size={18} /><span>{it.label}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
      {icons.length ? (
        <section className={e.insertSec} aria-label="Icônes">
          <h3>Icônes</h3>
          <div className={e.iconGrid}>
            {icons.map((n) => <button key={n} type="button" aria-label={`Icône ${iconLabel(n)}`} title={iconLabel(n)} onClick={() => onIcon(n)}><Icon name={n} size={18} /></button>)}
          </div>
        </section>
      ) : null}
      {!items.length && !icons.length && !prefabs.length ? <p className={e.nothing}>Rien ne correspond.</p> : null}
    </div>
  );
}

/** a ready-made page, drawn small: its real first page (the Studio's renderer, her store), 1200 px wide, its top */
function PrefabThumb({ id, data }: { id: PrefabId; data: StoreData | null }) {
  const html = useMemo(() => {
    const doc = prefabDoc(id, data);
    const r = render(doc, { data, pageId: doc.pages[0]!.id });
    return `<!doctype html><html><head><meta charset="utf-8">${r.fonts ? `<link rel="stylesheet" href="${r.fonts}">` : ''}<style>${BASE_CSS}html,body{overflow:hidden}${r.css}</style></head><body>${r.html}</body></html>`;
  }, [id, data]);
  // drawn at 1200 px, then scaled to the tile's width
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const on = () => el.style.setProperty('--k', String(el.clientWidth / 1200));
    on();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(on);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  return <span ref={box} className={e.prefabThumb} aria-hidden="true"><iframe title="" srcDoc={html} sandbox="allow-same-origin" tabIndex={-1} loading="lazy" /></span>;
}

/* a section, drawn small: its blocks in greys (ink: titles and buttons) */
const T = (x: number, y: number, w: number, h = 4) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="currentColor" />;
const G = (x: number, y: number, w: number, h: number, r = 3) => <rect x={x} y={y} width={w} height={h} rx={r} fill="var(--jk-bg-h)" />;
const THUMB: Record<SectionId, React.ReactNode> = {
  heroCenter: <>{G(0, 0, 100, 60, 0)}{T(30, 18, 40, 6)}{T(36, 29, 28, 3)}{T(34, 39, 14, 6)}{T(52, 39, 14, 6)}</>,
  heroSplit: <>{T(8, 18, 34, 6)}{T(8, 29, 26, 3)}{T(8, 38, 14, 6)}{G(56, 8, 36, 44)}</>,
  heroImage: <>{G(0, 0, 100, 60, 0)}<rect x="0" y="30" width="100" height="30" fill="currentColor" opacity=".12" />{T(8, 36, 44, 6)}{T(8, 46, 16, 6)}</>,
  featured: <>{T(8, 8, 30, 5)}{[8, 30, 52, 74].map((x) => <g key={x}>{G(x, 18, 18, 24)}{T(x, 45, 14, 3)}</g>)}</>,
  prestations: <>{T(8, 8, 34, 5)}{[18, 30, 42].map((y) => <g key={y}>{G(8, y, 84, 9)}</g>)}</>,
  testimonials: <>{G(0, 0, 100, 60, 0)}{T(8, 8, 30, 5)}{[8, 38, 68].map((x) => <rect key={x} x={x} y={20} width={24} height={30} rx={3} fill="#FFFFFF" />)}</>,
  faq: <>{T(32, 8, 36, 5)}{[20, 30, 40, 50].map((y) => <g key={y}>{T(16, y, 52, 3)}<rect x={16} y={y + 6} width={68} height={0.6} fill="currentColor" opacity=".25" /></g>)}</>,
  gallery: <>{T(8, 6, 24, 5)}{[8, 37, 66].flatMap((x) => [16, 37].map((y) => <g key={`${x}${y}`}>{G(x, y, 26, 18)}</g>))}</>,
  beforeAfter: <>{T(8, 6, 28, 5)}{[8, 52].map((x) => <g key={x}>{G(x, 16, 19, 30)}{G(x + 21, 16, 19, 30)}{T(x, 50, 8, 2)}{T(x + 21, 50, 8, 2)}</g>)}</>,
  packs: <>{G(0, 0, 100, 60, 0)}{T(8, 8, 26, 5)}{[8, 38, 68].map((x) => <g key={x}><rect x={x} y={18} width={24} height={26} rx={3} fill="#FFFFFF" />{T(x, 47, 16, 3)}</g>)}</>,
  shortVideos: <>{T(8, 6, 24, 5)}{[14, 40, 66].map((x) => <g key={x}>{G(x, 15, 20, 40)}<path d={`M${x + 8} 31l6 4-6 4z`} fill="currentColor" opacity=".5" /></g>)}</>,
  contact: <>{T(8, 10, 30, 5)}{T(8, 20, 24, 3)}{T(8, 28, 18, 5)}{G(8, 38, 34, 14)}{[10, 20, 30].map((y) => <g key={y}>{G(54, y, 38, 7)}</g>)}{T(54, 42, 16, 6)}</>,
  newsletter: <><rect x="0" y="0" width="100" height="60" fill="currentColor" />{<rect x="32" y="16" width="36" height="5" rx="2.5" fill="#FFFFFF" />}<rect x="24" y="32" width="36" height="8" rx="4" fill="#FFFFFF" opacity=".35" /><rect x="62" y="32" width="14" height="8" rx="4" fill="#FFFFFF" /></>,
  footer: <>{G(0, 0, 100, 34, 0)}<rect x="0" y="34" width="100" height="26" fill="currentColor" /><rect x="8" y="40" width="20" height="4" rx="2" fill="#FFFFFF" /><rect x="44" y="40" width="12" height="3" rx="1.5" fill="#FFFFFF" opacity=".6" /><rect x="44" y="46" width="12" height="3" rx="1.5" fill="#FFFFFF" opacity=".6" />{[74, 81, 88].map((x) => <circle key={x} cx={x} cy={42} r={2.4} fill="#FFFFFF" opacity=".8" />)}</>,
  promoBand: <>{G(0, 0, 100, 60, 0)}<rect x="0" y="22" width="100" height="16" fill="currentColor" /><rect x="30" y="28" width="40" height="4" rx="2" fill="#FFFFFF" /></>,
  about: <>{G(8, 8, 38, 44)}{T(54, 16, 16, 3)}{T(54, 24, 34, 5)}{T(54, 34, 30, 3)}{T(54, 40, 26, 3)}</>,
  numbers: <>{[10, 40, 70].map((x) => <g key={x}>{T(x + 2, 20, 16, 8)}{T(x + 4, 34, 12, 3)}</g>)}</>,
};
function SectionThumb({ id }: { id: SectionId }) {
  return <svg className={e.sectionThumb} viewBox="0 0 100 60" aria-hidden="true" focusable="false">{THUMB[id]}</svg>;
}
export { INSERT_ITEMS };
