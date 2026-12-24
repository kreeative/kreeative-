'use client';

import { isApp } from '@/lib/app';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Icon } from '@/components/ui/Icon';
import { usePresence, DUR } from '@/lib/motion';
import { cmsTemplates, isPlain, productTemplate, type SiteDoc } from '@/lib/studio/doc';
import { pageAt } from '@/lib/studio/render';
import { siteLangs, localePath } from '@/lib/studio/i18n';
import { collectionOf, publishedItems } from '@/lib/studio/cms';
import type { StoreData } from '@/lib/studio/jehre';
import { IconBtn, Num, Pick, Seg, kit } from './Kit';
import p from './preview.module.css';

/* Jehre Studio — « Aperçu ». The site drawn as her address will serve it (render.ts › pageAt), its links between
   pages followed here, an address of the web opened in another tab. Two ways:
   - the preview bar, over the editor (the chrome slides away, the page comes in; closing plays it back): its page, its
     size (Ordinateur, Tablette, Téléphone, or a width of her own), « Actualiser », « Nouvel onglet » (a page of Jehre,
     /studio/<id>/apercu/), « Sur mon téléphone » (a QR code of that page);
   - that page itself (PreviewTab): the document of the editor that opened it, else her saved draft. */

export interface PreviewSource { doc: SiteDoc; title: string; data: StoreData | null; site: string }
/** the editors of this tab, for the preview pages they open (same origin): their live document */
type Hook = Record<string, () => PreviewSource>;
declare global { interface Window { __jehreStudio?: Hook } }
export function exposeDoc(id: string, get: () => PreviewSource): () => void {
  const w = window as Window;
  w.__jehreStudio = { ...(w.__jehreStudio ?? {}), [id]: get };
  return () => { if (w.__jehreStudio) delete w.__jehreStudio[id]; };
}
export const previewUrl = (id: string, path: string): string => `/studio/${id}/apercu/?p=${encodeURIComponent(path)}`;

/** the addresses she can pick: her pages, an item of each collection page, her product page; in each language */
export function previewPages(doc: SiteDoc, data: StoreData | null): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  const langs = siteLangs(doc);
  for (const l of langs) {
    const tag = langs.length > 1 ? ` · ${l.code.toUpperCase()}` : '';
    for (const pg of doc.pages.filter(isPlain)) out.push({ value: localePath(doc, l.code, pg.path), label: pg.title + tag });
    for (const t of cmsTemplates(doc)) {
      const c = collectionOf(doc, t.coll, data); const it = c ? publishedItems(c)[0] ?? c.items[0] : undefined;
      if (it) out.push({ value: localePath(doc, l.code, `${t.path}${it.slug}/`), label: `${t.title} › ${it.slug}${tag}` });
    }
  }
  if (productTemplate(doc)) out.push({ value: '/produits/', label: productTemplate(doc)!.title });
  return out;
}

/** Draws `address` in a fresh frame inside `host` (replacing the one there); its links are followed by `go`. Returns
 *  the page's title. */
export function drawInto(host: HTMLElement, src: PreviewSource, address: string, go: (address: string, from: string) => void): string {
  const doc = host.ownerDocument;
  const win = doc.defaultView!;
  const o = { title: src.title, data: src.data ?? { slug: '', fiche: null, promos: [], serviceCats: [] }, withStore: true, site: src.site };
  let u: URL;
  try { u = new URL(address, 'https://site.invalid/'); } catch { u = new URL('https://site.invalid/'); }
  const found = pageAt(src.doc, u.pathname + u.search, o);
  const html = found ?? pageAt(src.doc, '/', o)!;
  const path = found ? u.pathname : '/';
  const t = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';
  const title = t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const old = host.querySelector('iframe');
  const fr = doc.createElement('iframe');
  fr.title = 'Aperçu';
  fr.srcdoc = html;
  // its links are followed here as soon as the page is read (not at its load: a map or a video may take long)
  let bound: Document | null = null;
  const bind = () => {
    const cd = fr.contentDocument;
    if (!cd || cd === bound || cd.readyState === 'loading' || cd.URL !== 'about:srcdoc') return;
    bound = cd;
    // no scroll bar in the preview (the page still scrolls): the published page keeps the visitor's own
    try { const st = cd.createElement('style'); st.textContent = 'html,body{scrollbar-width:none}html::-webkit-scrollbar,body::-webkit-scrollbar{display:none;width:0;height:0}'; cd.head.appendChild(st); } catch { /* the bar stays */ }
    if (u.hash) cd.getElementById(u.hash.slice(1))?.scrollIntoView();
    cd.addEventListener('click', (ev) => {
      const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || ev.defaultPrevented) return;
      const href = a.getAttribute('href') ?? '';
      if (href.startsWith('#')) return;
      ev.preventDefault();
      if (/^(https?:|mailto:|tel:)/i.test(href)) { win.open(href, '_blank', 'noopener'); return; }
      const to = new URL(href, 'https://site.invalid' + path);
      if (to.pathname === path && !to.search && to.hash) { cd.getElementById(to.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); return; }
      go(href, path);
    });
  };
  fr.addEventListener('load', bind);
  const poll = win.setInterval(() => { bind(); if (bound || !fr.isConnected) win.clearInterval(poll); }, 40);
  win.setTimeout(() => win.clearInterval(poll), 15000);
  host.appendChild(fr);
  old?.remove();
  return title;
}
/** an address followed from `from` → the path to draw */
export const resolveAddress = (href: string, from: string): string => { const x = new URL(href, 'https://site.invalid' + from); return x.pathname + x.search + x.hash; };

type Size = 'base' | 'tablet' | 'phone' | 'custom';
const WIDTH: Record<Exclude<Size, 'custom'>, number> = { base: 1200, tablet: 810, phone: 390 };

/** The preview bar over the editor. `version`: a published version shown (its words in the bar). */
export function PreviewBar({ open, src, start, siteId, version, onClose }: { open: boolean; src: PreviewSource; start: string; siteId: string; version?: string; onClose: () => void }) {
  const shown = usePresence(open, DUR.panel);
  const [path, setPath] = useState(start);
  const [size, setSize] = useState<Size>('base');
  const [custom, setCustom] = useState(1024);
  const [n, setN] = useState(0);
  const [qr, setQr] = useState<string>('');
  const [qrOpen, setQrOpen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => { if (open) { setPath(start); setQrOpen(false); } }, [open, start]);
  const pages = useMemo(() => previewPages(src.doc, src.data), [src.doc, src.data]);
  const width = size === 'custom' ? custom : WIDTH[size];
  // the page drawn: again when its address, its document or « Actualiser » change
  const srcRef = useRef(src); srcRef.current = src;
  const draw = useCallback((address: string) => {
    if (!host.current) return;
    drawInto(host.current, srcRef.current, address, (href, from) => setPath(resolveAddress(href, from)));
  }, []);
  useEffect(() => { if (shown.mounted) draw(path); }, [shown.mounted, path, n, src.doc, draw]);
  // a size wider than the room: drawn smaller (its true width kept)
  useEffect(() => {
    if (!shown.mounted) return;
    const fit = () => { const w = stage.current?.clientWidth ?? width; setFitScale(Math.min(1, (w - 48) / width)); };
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [shown.mounted, width]);
  // « Sur mon téléphone »: this page of Jehre, as a QR code
  const tabUrl = typeof window === 'undefined' ? '' : window.location.origin + previewUrl(siteId, path);
  useEffect(() => {
    if (!qrOpen) return;
    let on = true;
    void QRCode.toString(tabUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } })
      .then((svg) => { if (on) setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`); }).catch(() => setQr(''));
    return () => { on = false; };
  }, [qrOpen, tabUrl]);
  // Échap closes it (the QR card first)
  useEffect(() => {
    if (!open) return;
    const key = (ev: KeyboardEvent) => { if (ev.key !== 'Escape' || document.querySelector('[role="listbox"]')) return; ev.preventDefault(); if (qrOpen) setQrOpen(false); else onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, qrOpen, onClose]);
  if (!shown.mounted) return null;
  const pageOpts = pages.some((x) => x.value === path) ? pages : [{ value: path, label: path }, ...pages];
  return (
    <div className={`${kit.root} ${p.wrap}`} data-m="" data-closing={shown.closing || undefined} role="region" aria-label="Aperçu du site">
      <div className={p.bar} role="toolbar" aria-label="Barre d’aperçu">
        <div className={p.group}>
          {version ? <span className={p.version}><Icon name="refresh" size={14} />{version}</span> : null}
          <div className={p.page}><Pick label="Page" value={path} options={pageOpts} onChange={setPath} /></div>
        </div>
        <div className={p.group}>
          <div className={p.sizes}>
            <Seg label="Taille" value={size} onChange={setSize} options={[
              { value: 'base', label: 'Ordinateur', icon: 'desktop' }, { value: 'tablet', label: 'Tablette', icon: 'tablet' },
              { value: 'phone', label: 'Téléphone', icon: 'phone' }, { value: 'custom', label: 'Libre' },
            ]} />
          </div>
          {size === 'custom' ? <div className={p.width}><Num label="Largeur" unit="px" value={custom} min={320} max={2560} onChange={(v) => setCustom(v ?? 1024)} /></div> : <span className={p.px}>{width} px</span>}
        </div>
        <div className={p.group}>
          <IconBtn icon="refresh" label="Actualiser" onClick={() => setN((x) => x + 1)} />
          {isApp() ? null : <button type="button" className={kit.btn} onClick={() => window.open(previewUrl(siteId, path), '_blank')}><Icon name="external" size={14} />Nouvel onglet</button>}
          <span className={p.qrWrap}>
            <button type="button" className={kit.btn} aria-expanded={qrOpen} onClick={() => setQrOpen((v) => !v)}><Icon name="phone" size={14} />Sur mon téléphone</button>
            {qrOpen ? (
              <span className={p.qr} role="dialog" aria-label="Ouvrir sur mon téléphone" data-m-pop="">
                {qr ? <img src={qr} alt="Code QR de l’aperçu" width={168} height={168} /> : <span className={p.qrWait} />}
                <small>Scannez avec l’appareil photo.</small>
              </span>
            ) : null}
          </span>
          <span className={p.sep} />
          <button type="button" className={`${kit.btn} ${kit.btnPrimary}`} onClick={onClose}><Icon name="close" size={14} />Fermer</button>
        </div>
      </div>
      <div ref={stage} className={p.stage}>
        <div className={p.frame} style={{ width, transform: fitScale < 1 ? `scale(${fitScale})` : undefined, height: fitScale < 1 ? `calc((100% - 24px) / ${fitScale})` : undefined }} ref={host} data-size={size} />
      </div>
    </div>
  );
}
