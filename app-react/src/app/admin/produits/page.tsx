'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { TisheProducts } from '@/components/tishe/TisheProducts';
import { useAdmin } from '@/components/admin/AdminContext';
import { payNote, zprice, useZone } from '@/lib/zone';
import { isApp } from '@/lib/app';
import { SHOP_OPTION_LATER_CAD, SHOP_OPTION_LATER_PRICE, buyShopOption, modelBySlug, hasShopOption, isBooking } from '@/lib/models';
import { Empty, PageHead } from '@/components/admin/AdminShell';
import { Button } from '@/components/ui/Button';
import { moneyUnit } from '@/lib/format';
import { CategoryPicker } from '@/components/ui/CategoryPicker';
import { collectionsOf } from '@/lib/collections';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { clip } from '@/lib/account';
import { money, plural } from '@/lib/format';
import { UPLOAD_ERROR, uploadPhoto } from '@/lib/media';
import { newProductId, productPhoto, productsOf, saveFiche, type Fiche, type Product } from '@/lib/stores';
import { myStock, setStock } from '@/lib/stock';
import { VariantEditor, type VariantEditorHandle } from '@/components/admin/VariantEditor';
import { rememberOptions, savedOptions } from '@/lib/optionLibrary';
import { cleanOptions, lowestPrice, syncVariants, variantKey, variantsOf, type ProductOption, type Variant } from '@/lib/variants';
import styles from '../admin.module.css';

const BADGES: { id: string; label: string }[] = [{ id: '', label: 'Aucune' }, { id: 'best', label: 'Meilleure vente' }, { id: 'new', label: 'Nouveau' }, { id: 'promo', label: 'Promo' }];

/** A product has up to 8 photos: the first is the main one (on the cards), the others show on its page.
 *  `photos`: what the sheet shows; `changed`: her photos are saved (images, and image = the first) */
const MAX_PHOTOS = 8;
/** stock: her pieces in stock ('' = not followed); out: « Rupture de stock » marked by hand (available = false) */
interface Draft { id: string | null; name: string; price: string; category: string; description: string; badge: string; photos: string[]; changed?: boolean; stock: string; out: boolean; options: ProductOption[]; variants: Variant[]; vstock: Record<string, string> }
const photosOf = (p: Product): string[] => {
  const list = Array.isArray(p.images) ? (p.images as unknown[]).filter((v): v is string => typeof v === 'string' && /^https:\/\//.test(v)) : [];
  if (list.length) return list.slice(0, MAX_PHOTOS);
  const one = productPhoto(p);
  return one ? [one] : [];
};
const draftOf = (p?: Product, stock: Record<string, number> = {}): Draft => ({ id: p?.id ?? null, name: p?.name ?? '', price: p ? String(p.price ?? '') : '', category: p?.category ?? '', description: p?.description ?? '', badge: typeof p?.badge === 'string' ? p.badge : '', photos: p ? photosOf(p) : [], stock: p && typeof stock[p.id] === 'number' ? String(stock[p.id]) : '', out: p?.available === false, ...variantDraft(p, stock) });
/** her options and variants, and the pieces in stock of each variant (product_stock under `<product>--<variant>`) */
function variantDraft(p: Product | undefined, stock: Record<string, number>) {
  const { options, variants } = variantsOf(p);
  const vstock: Record<string, string> = {};
  if (p) variants.forEach((v) => { const n = stock[variantKey(p.id, v.id)]; if (typeof n === 'number') vstock[v.id] = String(n); });
  return { options, variants, vstock };
}

/** The Ivory Sukundu in view: its own page (its data stays on its site). */
export default function ProductsPageSwitch() {
  const { tishe } = useAdmin();
  return tishe.on ? <TisheProducts /> : <ProductsPage />;
}

function ProductsPage() {
  const z = useZone();
  const { account, store, replaceStore, reload, model } = useAdmin();
  // a booking site sells products only with the option, bought for this store: 35 000 F now (25 000 F with the model)
  const booking = isBooking(store?.slug, model);
  const [optionOk, setOptionOk] = useState<boolean | null>(null);
  const [optBusy, setOptBusy] = useState(false);
  const [optError, setOptError] = useState('');
  // back from the card payment (?option=ok): the payment is written down a moment later, so it is asked again a few times
  const [back, setBack] = useState<'' | 'ok' | 'annule'>('');
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('option'); if (v === 'ok' || v === 'annule') setBack(v); }, []);
  useEffect(() => {
    if (!booking || !store?.id) { setOptionOk(true); return; }
    let on = true, tries = 0, timer = 0;
    const ask = () => void hasShopOption(store.id).then((ok) => {
      if (!on) return;
      if (!ok && back === 'ok' && ++tries < 10) { timer = window.setTimeout(ask, 1500); return; }
      setOptionOk(ok);
    });
    ask();
    return () => { on = false; window.clearTimeout(timer); };
  }, [booking, store?.id, back]);
  const file = useRef<HTMLInputElement>(null);
  const editor = useRef<VariantEditorHandle>(null);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'' | 'network' | 'conflict'>('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // her pieces in stock, product by product (public.product_stock)
  const [stock, setStockMap] = useState<Record<string, number>>({});
  useEffect(() => { if (store?.id) void myStock(store.id).then(setStockMap); }, [store?.id]);

  const products = useMemo(() => (store ? productsOf(store) : []), [store]);
  // her collections (Collections), an empty one too, in the order of her shop
  const categories = useMemo(() => (store ? collectionsOf(store.fiche) : []), [store]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? products.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q)) : products;
  }, [products, query]);

  // from the editor (« Modifier dans Produits »): the product of that card opens at once
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !products.length || !store || !['owner', 'agency', 'editor'].includes(String(store.role))) return;
    const id = new URLSearchParams(window.location.search).get('produit');
    const p = id ? products.find((x) => x.id === id) : undefined;
    if (p) { asked.current = true; setDraft(draftOf(p, stock)); }
  }, [products, store]);   // eslint-disable-line react-hooks/exhaustive-deps
  const close = useCallback(() => { setDraft(null); setErrors({}); setProblem(''); setConfirmDelete(false); setPhotoError(''); }, []);
  // another shop chosen: nothing of the previous one stays on screen (an open form, a search)
  const storeId = store?.id ?? '';
  const lastStore = useRef(storeId);
  useEffect(() => {
    if (lastStore.current === storeId) return;
    lastStore.current = storeId;
    close(); setQuery('');
  }, [storeId, close]);

  if (store && booking && optionOk === null && back === 'ok') return (<><PageHead title="Produits" /><Empty icon="tag" title="Paiement reçu">Votre option s’active. Un instant…</Empty></>);
  if (store && booking && optionOk === false && back === 'ok') return (<><PageHead title="Produits" /><Empty icon="tag" title="Paiement reçu">L’activation prend un peu plus de temps. Rechargez la page dans une minute.</Empty></>);
  if (store && booking && optionOk === false && isApp()) return (<><PageHead title="Produits" /><Empty icon="tag" title="Vente de produits non activée">Cette boutique prend des rendez-vous. La vente de produits n’est pas activée.</Empty></>);
  if (store && booking && optionOk === false) return (<><PageHead title="Produits" />{back === 'annule' ? <Notice tone="info">Paiement annulé. Rien n’a été prélevé.</Notice> : null}<Empty icon="tag" title="Vendre aussi des produits" action={store.role === 'owner' ? <Button busy={optBusy} onClick={async () => { setOptBusy(true); setOptError(''); const r = await buyShopOption(store.id); if (!r.ok) { setOptBusy(false); setOptError(r.message); } }}>Activer pour {zprice(z, SHOP_OPTION_LATER_PRICE, SHOP_OPTION_LATER_CAD)}</Button> : <p className={styles.muted}>Seule la propriétaire peut l’activer.</p>}>Votre site de réservation peut aussi vendre des produits, avec panier et paiement. C’est une option à {zprice(z, SHOP_OPTION_LATER_PRICE, SHOP_OPTION_LATER_CAD)}, payée une seule fois.{payNote(z) ? ` ${payNote(z, SHOP_OPTION_LATER_CAD)}` : ''}</Empty>{optError ? <Notice tone="error">{optError}</Notice> : null}</>);
  if (!store) return (<><PageHead title="Produits" /><Empty icon="tag" title="Pas encore de boutique">Créez votre boutique pour y ajouter vos produits.</Empty></>);
  const canEdit = store.role === 'owner' || store.role === 'agency' || store.role === 'editor';

  // her products; the options of the one she saves join her saved options (page « Options »)
  async function write(next: Product[], options: ProductOption[] = []) {
    if (!store) return false;
    setBusy(true); setProblem('');
    const r = await saveFiche(store, rememberOptions({ ...(store.fiche as Fiche), products: next }, options));
    setBusy(false);
    if (r.ok) { replaceStore(r.store); return true; }
    setProblem(r.conflict ? 'conflict' : 'network');
    return false;
  }

  // one photo or several at once, added after the others (8 at most)
  async function pickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length || !draft) return;
    const room = MAX_PHOTOS - draft.photos.length;
    setPhotoError(room < files.length ? `${MAX_PHOTOS} photos au plus par produit.` : '');
    setUploading(true);
    for (const f of files.slice(0, Math.max(0, room))) {
      const r = await uploadPhoto(f, account.userId);
      if (!r.ok) { setPhotoError(UPLOAD_ERROR[r.error]); break; }
      setDraft((d) => (d ? { ...d, photos: [...d.photos, r.url].slice(0, MAX_PHOTOS), changed: true } : d));
    }
    setUploading(false);
  }
  const setPhotos = (f: (list: string[]) => string[]) => setDraft((d) => (d ? { ...d, photos: f(d.photos), changed: true } : d));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft || busy || uploading) return;
    const name = clip(draft.name, 80);
    const price = Number(draft.price.replace(/[^\d]/g, ''));
    const errs: Record<string, string> = {};
    if (!name) errs.name = 'Donnez un nom au produit.';
    if (!draft.price.trim() || !Number.isFinite(price) || price < 0) errs.price = 'Indiquez un prix, en chiffres.';
    const pieces = draft.stock.trim() === '' ? null : Number(draft.stock.replace(/[^\d]/g, ''));
    if (pieces !== null && (!Number.isFinite(pieces) || pieces > 1000000)) errs.stock = 'Un nombre de pièces, en chiffres.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    // an option is never dropped without a word: a name needs its values, values need a name
    const typed = editor.current?.flush() ?? draft.options;          // the values she typed without Entrée count too
    const lacking = typed.find((o) => o.name.trim() && !o.values.length);
    if (lacking) errs.options = `Ajoutez au moins une valeur à « ${lacking.name.trim()} », ou retirez cette option.`;
    else if (typed.some((o) => !o.name.trim() && o.values.length)) errs.options = 'Donnez un nom à chaque option.';
    const options = cleanOptions(typed);
    const variants = options.length ? syncVariants(options, draft.variants, price) : [];
    if (!errs.options && options.length && !variants.length) errs.options = 'Ajoutez au moins une valeur à chaque option.';
    if (Object.keys(errs).length) { setErrors(errs); return; }
    const fields = { name, price: variants.length ? lowestPrice(variants, price) : price, options: variants.length ? options : undefined, variants: variants.length ? variants : undefined, category: clip(draft.category, 40), description: draft.description.trim().slice(0, 2000), badge: draft.badge, available: !draft.out, ...(draft.changed ? { images: draft.photos, image: draft.photos[0] ?? null, ...(draft.photos.length ? {} : { photo: null }) } : {}) };
    const id = draft.id ?? newProductId(products);
    const next = draft.id
      ? products.map((p) => (p.id === draft.id ? { ...p, ...fields } : p))          // every other field of the product is kept
      : [...products, { id, image: null, photo: null, ...fields }];
    if (!(await write(next, variants.length ? options : []))) return;
    // the pieces in stock: of the product, or of each of its variants (`<product>--<variant>`)
    const wanted: [string, number | null][] = variants.length
      ? variants.map((v) => [variantKey(id, v.id), (draft.vstock[v.id] ?? '') === '' ? null : Number(draft.vstock[v.id])])
      : [[id, pieces]];
    if (variants.length && pieces === null && typeof stock[id] === 'number') wanted.push([id, null]);
    for (const [key, qty] of wanted) {
      const before = typeof stock[key] === 'number' ? stock[key] : null;
      if (!store || qty === before) continue;
      if (!(await setStock(store.id, key, qty))) { setProblem('network'); return; }
      setStockMap((m) => { const n = { ...m }; if (qty === null) delete n[key]; else n[key] = qty; return n; });
    }
    close();
  }

  async function remove() {
    if (!draft?.id || busy) return;
    if (await write(products.filter((p) => p.id !== draft.id))) close();
  }

  return (
    <>
      <PageHead title="Produits" sub={plural(products.length, 'produit', 'produits')}
        action={canEdit ? <Button icon="plus" onClick={() => setDraft(draftOf())}>Ajouter un produit</Button> : null} />

      {products.length === 0
        ? <Empty icon="tag" title="Aucun produit pour le moment" action={canEdit ? <Button icon="plus" onClick={() => setDraft(draftOf())}>Ajouter un produit</Button> : null}>Ajoutez votre premier produit : son nom, son prix, sa catégorie.</Empty>
        : <>
            {products.length > 6 ? <input className={styles.search} type="search" placeholder="Nom, catégorie" aria-label="Chercher un produit" value={query} onChange={(e) => setQuery(e.target.value)} /> : null}
            {shown.length === 0 ? <p className={styles.muted}>Aucun produit ne correspond.</p>
              : <ul className={styles.products}>
                  {shown.map((p) => {
                    const photo = productPhoto(p);
                    return (
                      <li key={p.id}>
                        <button type="button" className={styles.product} onClick={() => canEdit && setDraft(draftOf(p, stock))} disabled={!canEdit}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <span className={styles.thumb}>{photo ? <img src={photo} alt="" loading="lazy" /> : <Icon name="image" size={22} />}</span>
                          <span className={styles.rowMain}><b>{p.name}</b><small>{p.available === false || stock[p.id] === 0 ? <span className={styles.outTag}>Rupture de stock</span> : typeof stock[p.id] === 'number' ? `${stock[p.id]} en stock` : [p.category || 'Sans catégorie', ...(variantsOf(p).variants.length ? [`${variantsOf(p).variants.length} variantes`] : [])].join(' · ')}</small></span>
                          <span className={styles.amount}>{variantsOf(p).variants.length ? 'dès ' : ''}{money(Number(p.price) || 0)}</span>
                          <Icon name="chevron" size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>}
          </>}

      {draft ? (
        <Sheet title={draft.id ? 'Modifier le produit' : 'Nouveau produit'} sub={store.published ? 'Visible dans votre boutique dès l’enregistrement.' : 'Visible quand votre boutique sera en ligne.'} onClose={close} expandable defaultFull>
            <form className={styles.block} style={{ gap: 'var(--sp-4)' }} onSubmit={save} noValidate>
              <div className={styles.block}>
                <span className={styles.label}>Photos <span className={styles.muted}>· {draft.photos.length} sur {MAX_PHOTOS}</span></span>
                <ul className={styles.photos} aria-label="Photos du produit">
                  {draft.photos.map((src, i) => (
                    <li key={src + i}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`Photo ${i + 1}`} />
                      {i === 0 ? <span className={styles.mainTag}>Principale</span> : <button type="button" className={styles.photoBtn} data-pos="left" onClick={() => setPhotos((l) => [l[i]!, ...l.filter((_, k) => k !== i)])} aria-label={`Mettre la photo ${i + 1} en principale`}><Icon name="up" size={14} /></button>}
                      <button type="button" className={styles.photoBtn} onClick={() => setPhotos((l) => l.filter((_, k) => k !== i))} aria-label={`Retirer la photo ${i + 1}`}><Icon name="close" size={14} /></button>
                    </li>
                  ))}
                  {draft.photos.length < MAX_PHOTOS ? (
                    <li><button type="button" className={styles.addPhoto} disabled={uploading} aria-busy={uploading || undefined} onClick={() => file.current?.click()}>{uploading ? <span className={styles.spin} aria-hidden="true" /> : <Icon name="plus" size={20} />}<span>{uploading ? 'Envoi…' : 'Ajouter'}</span></button></li>
                  ) : null}
                </ul>
                <span className={styles.muted}>La première est la photo principale. Les autres s’affichent sur la page du produit.</span>
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void pickPhoto(e)} aria-label="Choisir des photos" />
              </div>
              {photoError ? <Notice tone="error">{photoError}</Notice> : null}
              <Field label="Nom du produit" name="name" maxLength={80} autoFocus value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setErrors(({ name: _n, ...rest }) => rest); }} error={errors.name} />
              <Field label="Prix" unit={moneyUnit((store?.fiche?.store as { currency?: string } | undefined)?.currency)} name="price" inputMode="numeric" placeholder="15 000" value={draft.price} onChange={(e) => { setDraft({ ...draft, price: e.target.value }); setErrors(({ price: _p, ...rest }) => rest); }} error={errors.price}
                hint={draft.variants.length ? 'Le prix donné aux nouvelles variantes. Votre site affiche « à partir de » le plus bas.' : undefined} />
              <CategoryPicker value={draft.category} categories={categories} placeholder="Visage" onChange={(v) => setDraft({ ...draft, category: v })} />
              <div className={styles.block}>
                <label className={styles.label} htmlFor="product-desc">Description <span className={styles.muted}>facultatif</span></label>
                <textarea id="product-desc" className={styles.textarea} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </div>
              <VariantEditor ref={editor} options={draft.options} variants={draft.variants} stock={draft.vstock} saved={savedOptions(store.fiche as Fiche)} unit={moneyUnit((store?.fiche?.store as { currency?: string } | undefined)?.currency)}
                basePrice={Number(draft.price.replace(/[^\d]/g, '')) || 0}
                onChange={(options, variants) => { setDraft((d) => (d ? { ...d, options, variants } : d)); setErrors(({ options: _o, ...rest }) => rest); }}
                onStock={(vid, v) => setDraft((d) => (d ? { ...d, vstock: { ...d.vstock, [vid]: v } } : d))} />
              {errors.options ? <Notice tone="error">{errors.options}</Notice> : null}
              <div className={styles.block}>
                {draft.variants.length ? null : <Field label="Pièces en stock" optional name="stock" inputMode="numeric" placeholder="Sans limite" value={draft.stock}
                  hint="Baisse à chaque commande. À 0, vos clients voient « Épuisé »." error={errors.stock}
                  onChange={(e) => { setDraft({ ...draft, stock: e.target.value.replace(/[^\d]/g, '').slice(0, 7) }); setErrors(({ stock: _s, ...rest }) => rest); }} />}
                {draft.out ? <Notice tone="warn" title="En rupture de stock">{draft.variants.length ? 'Tout le produit : ' : ''}Vos clients voient « Épuisé » et ne peuvent pas le commander.</Notice> : null}
                <Button variant="secondary" icon={draft.out ? 'refresh' : 'close'} onClick={() => setDraft({ ...draft, out: !draft.out })}>{draft.out ? 'Remettre en vente' : 'Marquer en rupture de stock'}</Button>
              </div>
              <div className={styles.block}>
                <span className={styles.label} id="badge-label">Étiquette</span>
                <div className={styles.statusPick} role="group" aria-labelledby="badge-label">
                  {BADGES.map((b) => <button key={b.id} type="button" className={styles.filter} aria-pressed={draft.badge === b.id} onClick={() => setDraft({ ...draft, badge: b.id })}>{b.label}</button>)}
                </div>
              </div>
              {problem === 'conflict' ? <Notice tone="warn" title="Votre boutique a changé entre-temps" action={<Button variant="secondary" onClick={() => void reload().then(close)}>Recharger</Button>}>Elle a été modifiée ailleurs (un autre onglet, une associée). Rechargez, puis refaites votre modification.</Notice> : null}
              {problem === 'network' ? <Notice tone="error">Le produit n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.</Notice> : null}
              <Button type="submit" block busy={busy}>{draft.id ? 'Enregistrer' : 'Ajouter le produit'}</Button>
              {draft.id ? (confirmDelete
                ? <div className={styles.sheetActions}><Button variant="secondary" icon="trash" disabled={busy} onClick={() => void remove()}>Oui, supprimer</Button><Button variant="quiet" onClick={() => setConfirmDelete(false)}>Annuler</Button></div>
                : <Button variant="quiet" block icon="trash" disabled={busy} onClick={() => setConfirmDelete(true)}>Supprimer ce produit</Button>) : null}
            </form>
        </Sheet>
      ) : null}
    </>
  );
}
