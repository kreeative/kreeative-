'use client';

import { useRef, useState } from 'react';
import { useFlip, usePill } from '@/lib/motion';
import { Icon, type IconName } from '@/components/ui/Icon';
import {
  addPage, MAX_PAGES, movePage, productTemplate, removePage, setHome, updatePage, type SiteDoc, type SitePage,
} from '@/lib/studio/doc';
import { bookingPageNodes, cmsPageNodes, linkCards, productPageNodes } from '@/lib/studio/blocks';
import { publishedItems, templateOf, userCollections } from '@/lib/studio/cms';
import { productsOf, type StoreData } from '@/lib/studio/jehre';
import { ActionMenu, kit } from './Kit';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const iconOf = (p: SitePage): IconName => (p.path === '/' ? 'home' : p.kind === 'product' ? 'tag' : p.kind === 'cms' ? 'layers' : 'pages');
/** what « Pages » shows of an address: a template's pattern */
const shownPath = (p: SitePage): string => (p.kind === 'product' ? '/produits/…' : p.kind === 'cms' ? `${p.path}:slug` : p.path);

/** « Pages »: her pages and their addresses. A click opens one in the canvas, a double click renames it; « + » adds
 *  one (empty, a copy, her products' page, a booking page); each has its settings and its menu (duplicate, home
 *  page, up, down, delete). */
export function Pages({ doc, pageId, setPage, change, data, onSettings, onSite }: {
  doc: SiteDoc; pageId: string; setPage: (id: string) => void; change: Change; data: StoreData | null;
  onSettings: (id: string) => void; onSite: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const tpl = productTemplate(doc);
  const full = doc.pages.filter((p) => !p.kind).length >= MAX_PAGES - (tpl ? 1 : 0);
  /** a change that makes a page: done, then that page opened */
  const make = (fn: (d: SiteDoc) => { doc: SiteDoc; id: string }) => {
    const r = fn(doc);
    change(() => r.doc);
    setPage(r.id);
  };
  const cur = doc.pages.find((p) => p.id === pageId);
  // the current page's mark: one pill that moves in the list; a page moved up or down glides to its place
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  usePill(box, 'li[aria-current="page"]', `${pageId}|${doc.pages.map((p) => p.id).join(',')}|${renaming ?? ''}`);
  useFlip(list);
  const add = [
    { label: 'Page vide', icon: 'pages' as const, disabled: full, onSelect: () => make((d) => addPage(d)) },
    { label: 'Dupliquer cette page', icon: 'copy' as const, disabled: full || !cur || !!cur.kind, onSelect: () => make((d) => addPage(d, { from: pageId })) },
    { label: 'Page produit', icon: 'tag' as const, disabled: !!tpl || full, onSelect: () => make((d) => {
      const r = addPage(d, { title: 'Page produit', root: productPageNodes(d.nodes), path: '/produits/', kind: 'product' });
      const first = productsOf(data?.fiche ?? null)[0];
      return first ? { doc: updatePage(r.doc, r.id, { preview: first.id }), id: r.id } : r;
    }) },
    { label: 'Page réservation', icon: 'check' as const, disabled: full, onSelect: () => make((d) => addPage(d, { title: 'Réservation', root: bookingPageNodes(d.nodes, data) })) },
    // « Page de collection »: one per collection, drawn once per published item
    ...userCollections(doc).filter((c) => !templateOf(doc, c.id)).map((c) => ({ label: `Page de collection · ${c.name}`, icon: 'layers' as const, onSelect: () => make((d) => {
      const r = addPage(d, { title: c.name, root: cmsPageNodes(d.nodes, c), kind: 'cms', coll: c.id });
      const first = publishedItems(c)[0] ?? c.items[0];
      return { doc: linkCards(first ? updatePage(r.doc, r.id, { preview: first.id }) : r.doc, c.id), id: r.id };
    }) })),
  ];
  return (
    <div className={e.pagesPanel}>
      <div className={e.pagesHead}>
        <span>{doc.pages.length} page{doc.pages.length > 1 ? 's' : ''}</span>
        <ActionMenu label="Ajouter une page" icon="plus" items={add} />
      </div>
      <div ref={box} className={e.pagesBox}>
      <span data-pill="" className={e.pagePill} aria-hidden="true" />
      <ul ref={list} className={e.pages} aria-label="Pages">
        {doc.pages.map((p, i) => {
          const on = p.id === pageId;
          const items = [
            { label: 'Renommer', icon: 'edit' as const, onSelect: () => setRenaming(p.id) },
            { label: 'Réglages de la page', icon: 'gear' as const, onSelect: () => onSettings(p.id) },
            { label: 'Dupliquer', icon: 'copy' as const, disabled: full || !!p.kind, onSelect: () => make((d) => addPage(d, { from: p.id })) },
            { label: 'Définir comme accueil', icon: 'home' as const, disabled: p.path === '/' || !!p.kind, onSelect: () => change((d) => setHome(d, p.id)) },
            { label: 'Monter', icon: 'up' as const, disabled: i === 0, onSelect: () => change((d) => movePage(d, p.id, -1)) },
            { label: 'Descendre', icon: 'down' as const, disabled: i === doc.pages.length - 1, onSelect: () => change((d) => movePage(d, p.id, 1)) },
            { label: 'Supprimer', icon: 'trash' as const, danger: true, disabled: p.path === '/', onSelect: () => { change((d) => removePage(d, p.id)); if (on) setPage(doc.pages.find((x) => x.path === '/')!.id); } },
          ];
          return (
            <li key={p.id} data-flip={p.id} className={e.pageItem} aria-current={on ? 'page' : undefined} onClick={() => setPage(p.id)} onDoubleClick={() => setRenaming(p.id)}>
              <Icon name={iconOf(p)} size={14} />
              {renaming === p.id ? (
                <input className={e.rename} autoFocus defaultValue={p.title} aria-label="Nom de la page" maxLength={60} onClick={(ev) => ev.stopPropagation()}
                  onBlur={(ev) => { const v = ev.target.value.trim(); if (v && v !== p.title) change((d) => updatePage(d, p.id, { title: v })); setRenaming(null); }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); if (ev.key === 'Escape') setRenaming(null); }} />
              ) : (
                <button type="button" className={e.pageName} aria-label={`${p.title}, ${shownPath(p)}`}>
                  <b>{p.title}</b><small>{shownPath(p)}</small>
                </button>
              )}
              <span className={e.pageTools} data-keep={on || undefined} onDoubleClick={(ev) => ev.stopPropagation()}>
                <ActionMenu label={`Actions : ${p.title}`} items={items} className={e.pageTool} />
              </span>
            </li>
          );
        })}
      </ul>
      </div>
      <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.siteBtn}`} onClick={onSite}><Icon name="globe" size={14} />Réglages du site</button>
    </div>
  );
}
