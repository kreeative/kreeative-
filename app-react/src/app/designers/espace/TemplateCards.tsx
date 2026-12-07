'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { money } from '@/lib/format';
import { deleteTemplate, fileLinks, KIND_LABEL, removeFiles, STATUS_LABEL, STATUS_TONE, type Template } from '@/lib/gallery';
import styles from './cards.module.css';

const NEW = '/designers/espace/template/';
const open = (t: Template) => `${NEW}?id=${t.id}`;

/** Her templates, each in its own small floating card (its first capture, name, trade, price, status, a small menu),
 *  then « Nouveau template » as a card of its own. One column on a phone. */
export function TemplateCards({ list, onChange }: { list: Template[]; onChange: () => void }) {
  const [links, setLinks] = useState<Record<string, string>>({});
  useEffect(() => {
    const first = list.map((t) => t.shots[0]).filter((p): p is string => !!p && !links[p]);
    if (first.length) void fileLinks(first).then((l) => setLinks((x) => ({ ...x, ...l })));
  }, [list]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ul className={styles.grid} aria-label="Mes templates">
      {list.map((t) => <Card key={t.id} t={t} thumb={t.shots[0] ? links[t.shots[0]] : undefined} onChange={onChange} />)}
      <li className={styles.cell}>
        <Link className={styles.add} href={NEW}><span className={styles.addIcon} aria-hidden="true"><Icon name="plus" size={22} /></span><b>Nouveau template</b><small>Avec le kit et le test</small></Link>
      </li>
    </ul>
  );
}

function Card({ t, thumb, onChange }: { t: Template; thumb?: string; onChange: () => void }) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [menu]);
  const canDelete = t.status === 'brouillon' || t.status === 'refuse';
  async function remove() {
    setMenu(false);
    if (!window.confirm(`Supprimer ${t.name} ?`)) return;
    if (await deleteTemplate(t.id)) { await removeFiles([...t.shots, ...(t.files_path ? [t.files_path] : [])]); onChange(); }
  }
  return (
    <li className={styles.cell}>
      <article className={styles.card} aria-label={t.name}>
        <Link href={open(t)} className={styles.thumb} tabIndex={-1} aria-hidden="true">
          {thumb ? <img src={thumb} alt="" /> : <Icon name="template" size={28} />}
        </Link>
        <div className={styles.body}>
          <div className={styles.titleRow}>
            <Link href={open(t)} className={styles.name}>{t.name}</Link>
            <div className={styles.more} ref={box}>
              <button type="button" className={styles.moreBtn} aria-label={`Actions : ${t.name}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name="more" size={18} /></button>
              {menu ? (
                <div className={styles.menu} role="menu">
                  <Link role="menuitem" href={open(t)}><Icon name="edit" size={16} />Ouvrir</Link>
                  {t.demo_url ? <a role="menuitem" href={t.demo_url} target="_blank" rel="noopener"><Icon name="external" size={16} />Voir la démo</a> : null}
                  {canDelete ? <button role="menuitem" type="button" onClick={() => void remove()}><Icon name="trash" size={16} />Supprimer</button> : null}
                </div>
              ) : null}
            </div>
          </div>
          <small className={styles.meta}>{KIND_LABEL[t.kind]} · {t.trade}</small>
          <div className={styles.foot}><b className={styles.price}>{money(t.price)}</b><span className={styles.pill} data-tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</span></div>
        </div>
      </article>
    </li>
  );
}
