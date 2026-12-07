'use client';

/* Jehre Studio — « Modifier le produit »: a product of her store, opened in the Studio as a page of its own (as an
   item of a CMS in Framer): it comes in front of the canvas, her site stays behind it. Her photos (the first is the
   main one): added, cropped, put first, moved, removed; its name, price, category, description, and its stock when
   the product has one. « Enregistrer » writes the real product, the same way as her dashboard's « Produits »
   (lib/stores saveProducts: the store's fiche, guarded against a change made elsewhere meanwhile); the photos go
   to her storage folder through the same cropping window (ui/useCropper). */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useCropper } from '@/components/ui/useCropper';
import { productPhoto, productsOf, saveProducts, type Product, type Store } from '@/lib/stores';
import { kit } from './Kit';
import p from './product.module.css';

/** as in her dashboard: 8 photos at most, the first is the one on the cards */
const MAX_PHOTOS = 8;
const photosOf = (x: Product): string[] => {
  const list = Array.isArray(x.images) ? (x.images as unknown[]).filter((v): v is string => typeof v === 'string' && /^https:\/\//.test(v)) : [];
  if (list.length) return list.slice(0, MAX_PHOTOS);
  const one = productPhoto(x);
  return one ? [one] : [];
};
/** who may change her products: the same rule as her dashboard */
export const canEditProducts = (s: Store | null | undefined): boolean => !!s && ['owner', 'agency', 'editor'].includes(String(s.role));

interface Draft { name: string; price: string; category: string; description: string; stock: string; photos: string[]; changed: boolean }

export function ProductSheet({ store, productId, userId, onClose, onSaved }: {
  store: Store; productId: string; userId: string; onClose: () => void; onSaved: (s: Store) => void;
}) {
  const product = productsOf(store).find((x) => x.id === productId);
  const hasStock = typeof product?.stock === 'number';
  const [d, setD] = useState<Draft | null>(() => (product ? {
    name: product.name ?? '', price: product.price === null || product.price === undefined ? '' : String(product.price), category: product.category ?? '',
    description: product.description ?? '', stock: hasStock ? String(product.stock) : '', photos: photosOf(product), changed: false,
  } : null));
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [problem, setProblem] = useState<'' | 'conflict' | 'network'>('');
  const [dirty, setDirty] = useState(false);
  const categories = useMemo(() => [...new Set(productsOf(store).map((x) => x.category).filter(Boolean))], [store]);
  const file = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLElement>(null);
  /* the cropping window: a new photo (added after the others), or one of hers cropped again (it takes its place) */
  const target = useRef<number | null>(null);
  const cropper = useCropper(userId, 'photo', (url) => {
    const at = target.current;
    setD((x) => {
      if (!x) return x;
      const photos = at === null ? [...x.photos, url].slice(0, MAX_PHOTOS) : x.photos.map((u, i) => (i === at ? url : u));
      setCur(at === null ? Math.min(photos.length - 1, MAX_PHOTOS - 1) : at);
      return { ...x, photos, changed: true };
    });
    setDirty(true);
  });
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !cropper.node && !document.querySelector('[role="menu"]')) { ev.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose, cropper.node]);

  const set = (patch: Partial<Draft>) => { setD((x) => (x ? { ...x, ...patch } : x)); setDirty(true); };
  const setPhotos = (f: (l: string[]) => string[], next?: number) => {
    setD((x) => (x ? { ...x, photos: f(x.photos), changed: true } : x));
    if (next !== undefined) setCur(next);
    setDirty(true);
  };

  async function save() {
    if (!d || !product || busy) return;
    const name = d.name.trim().slice(0, 80);
    const price = Number(d.price.replace(/[^\d]/g, ''));
    if (!name) { setError('Donnez un nom au produit.'); return; }
    if (!d.price.trim() || !Number.isFinite(price) || price < 0) { setError('Indiquez un prix, en chiffres.'); return; }
    setError(''); setProblem(''); setBusy(true);
    const fields: Partial<Product> = {
      name, price, category: d.category.trim().slice(0, 40), description: d.description.trim().slice(0, 2000),
      ...(hasStock ? { stock: Math.max(0, Number(d.stock.replace(/[^\d]/g, '')) || 0) } : {}),
      ...(d.changed ? { images: d.photos, image: d.photos[0] ?? null, ...(d.photos.length ? {} : { photo: null }) } : {}),
    };
    // every other field of the product, and every other product, is kept as it is
    const next = productsOf(store).map((x) => (x.id === product.id ? { ...x, ...fields } : x));
    const r = await saveProducts(store, next);
    setBusy(false);
    if (!r.ok) { setProblem(r.conflict ? 'conflict' : 'network'); return; }
    setDirty(false);
    onSaved(r.store);
  }

  const shown = d?.photos[Math.min(cur, Math.max(0, (d?.photos.length ?? 1) - 1))];
  const i = d ? Math.min(cur, Math.max(0, d.photos.length - 1)) : 0;
  return (
    <section ref={box} tabIndex={-1} className={`${kit.root} ${p.view}`} role="dialog" aria-modal="false" aria-label={`Produit : ${product?.name ?? ''}`}>
      <div className={p.card}>
        <header className={p.head}>
          <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={onClose}><Icon name="back" size={14} />Retour au site</button>
          <div className={p.title}><small>Produit</small><b>{d?.name.trim() || product?.name || 'Produit'}</b></div>
          <span className={p.state} role="status">{busy ? 'Enregistrement…' : dirty ? 'Modifié' : ''}</span>
          <button type="button" className={`${kit.btn} ${kit.btnRainbow}`} disabled={!d || !dirty} aria-busy={busy || undefined} onClick={() => void save()}><Icon name="check" size={14} /><span>Enregistrer</span></button>
        </header>
        {!d || !product ? <p className={p.none}>Ce produit n’existe plus dans la boutique.</p> : (
          <div className={p.body}>
            <div className={p.media}>
              <div className={p.big}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {shown ? <img src={shown} alt={`Photo ${i + 1} de ${d.name}`} /> : <span className={p.empty}><Icon name="image" size={28} />Aucune photo</span>}
                {shown && i === 0 ? <span className={p.main}>Principale</span> : null}
              </div>
              {shown ? (
                <div className={p.tools} role="group" aria-label="Photo choisie">
                  <button type="button" className={kit.btn} onClick={() => { target.current = i; cropper.openUrl(shown); }}><Icon name="crop" size={14} />Recadrer</button>
                  {i > 0 ? <button type="button" className={kit.btn} onClick={() => setPhotos((l) => [l[i]!, ...l.filter((_, k) => k !== i)], 0)}><Icon name="up" size={14} />Principale</button> : null}
                  <span className={p.grow} />
                  <button type="button" className={kit.iconbtn} aria-label="Avancer la photo" title="Avancer" disabled={i === 0} onClick={() => setPhotos((l) => { const m = [...l]; [m[i - 1], m[i]] = [m[i]!, m[i - 1]!]; return m; }, i - 1)}><Icon name="back" size={14} /></button>
                  <button type="button" className={kit.iconbtn} aria-label="Reculer la photo" title="Reculer" disabled={i >= d.photos.length - 1} onClick={() => setPhotos((l) => { const m = [...l]; [m[i + 1], m[i]] = [m[i]!, m[i + 1]!]; return m; }, i + 1)}><Icon name="arrow" size={14} /></button>
                  <button type="button" className={kit.iconbtn} aria-label="Retirer la photo" title="Retirer" onClick={() => setPhotos((l) => l.filter((_, k) => k !== i), Math.max(0, i - 1))}><Icon name="trash" size={14} /></button>
                </div>
              ) : null}
              <ul className={p.thumbs} aria-label="Photos du produit">
                {d.photos.map((src, k) => (
                  <li key={src + k}>
                    <button type="button" aria-label={`Photo ${k + 1}`} aria-pressed={k === i} onClick={() => setCur(k)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" />
                    </button>
                  </li>
                ))}
                {d.photos.length < MAX_PHOTOS ? (
                  <li><button type="button" className={p.add} onClick={() => { target.current = null; file.current?.click(); }}><Icon name="plus" size={16} /><span>Ajouter une photo</span></button></li>
                ) : null}
              </ul>
              <p className={kit.hint}>{d.photos.length} sur {MAX_PHOTOS}. La première est sur les cartes, les autres sur la page du produit.</p>
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Choisir une photo"
                onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) cropper.openFile(f); }} />
              {cropper.error ? <p className={p.err} role="alert">{cropper.error}</p> : null}
            </div>
            <div className={p.fields}>
              <label className={p.field}><span>Nom</span><input className={kit.input} value={d.name} maxLength={80} onChange={(ev) => set({ name: ev.target.value })} /></label>
              <label className={p.field}><span>Prix</span><input className={kit.input} inputMode="numeric" value={d.price} onChange={(ev) => set({ price: ev.target.value })} /></label>
              <label className={p.field}><span>Catégorie</span><input className={kit.input} list="studio-product-cats" value={d.category} maxLength={40} onChange={(ev) => set({ category: ev.target.value })} /></label>
              <datalist id="studio-product-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              {hasStock ? <label className={p.field}><span>Stock</span><input className={kit.input} inputMode="numeric" value={d.stock} onChange={(ev) => set({ stock: ev.target.value })} /></label> : null}
              <label className={p.field}><span>Description</span><textarea className={`${kit.input} ${p.area}`} value={d.description} maxLength={2000} onChange={(ev) => set({ description: ev.target.value })} /></label>
              {error ? <p className={p.err} role="alert">{error}</p> : null}
              {problem === 'conflict' ? <p className={p.err} role="alert">La boutique a changé ailleurs entre-temps. Rouvrez le produit, puis refaites la modification.</p> : null}
              {problem === 'network' ? <p className={p.err} role="alert">Le produit n’a pas pu être enregistré. Réessayez.</p> : null}
              <p className={kit.hint}>Enregistré dans la boutique : le site et le tableau de bord le montrent aussitôt.</p>
            </div>
          </div>
        )}
      </div>
      {cropper.node}
    </section>
  );
}
