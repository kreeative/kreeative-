'use client';

import { useRef, useState } from 'react';
import { ColorField } from '@/components/ui/ColorField';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { uploadPhoto, UPLOAD_ERROR } from '@/lib/media';
import { myUserId } from '@/lib/studio/api';
import {
  PATH_ERROR, setPageMeta, setPagePath, setSite, updatePage, type Lang, type SiteDoc,
} from '@/lib/studio/doc';
import { productsOf, type StoreData } from '@/lib/studio/jehre';
import { collectionOf, itemTitle } from '@/lib/studio/cms';
import { fontsUsed, headFor } from '@/lib/studio/render';
import { sanitizeCss, setCode, TRACKING } from '@/lib/studio/assets';
import { Pick, Row, Switch, Text, kit } from './Kit';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const LANGS = [{ value: 'fr', label: 'Français' }, { value: 'en', label: 'Anglais' }];

/** An image sent to her photos (the share image, the site's icon): its picture, « Envoyer », « Retirer ». */
function ImagePick({ label, value, onChange, fav }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void; fav?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send(f: File) {
    setBusy(true); setErr('');
    const r = await uploadPhoto(f, myUserId());
    setBusy(false);
    if (r.ok) onChange(r.url); else setErr(UPLOAD_ERROR[r.error]);
  }
  return (
    <div className={e.row2}>
      <div className={e.shot}>
        {value ? <img src={value} alt="" className={fav ? e.fav : undefined} /> : null}
        <button type="button" className={kit.btn} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : value ? 'Changer' : 'Envoyer une image'}</button>
        {value ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => onChange(undefined)}>Retirer</button> : null}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={label} onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </div>
      {err ? <p className={e.err} role="alert">{err}</p> : null}
    </div>
  );
}

/** « Réglages de la page »: its name, its address, and what search engines and networks show of it. */
export function PageSettings({ doc, pageId, change, data, siteName, address, onClose }: {
  doc: SiteDoc; pageId: string; change: Change; data: StoreData | null; siteName: string; address: string; onClose: () => void;
}) {
  const page = doc.pages.find((p) => p.id === pageId);
  const [pathErr, setPathErr] = useState('');
  if (!page) return null;
  const m = page.meta ?? {};
  const meta = (patch: Parameters<typeof setPageMeta>[2]) => change((d) => setPageMeta(d, page.id, patch));
  const fixed = page.path === '/' || page.kind === 'product';
  const products = productsOf(data?.fiche ?? null);
  const product = page.kind === 'product' ? (products.find((p) => p.id === page.preview) ?? products[0]) : undefined;
  const coll = page.kind === 'cms' ? collectionOf(doc, page.coll, data) : undefined;
  const citem = coll ? coll.items.find((x) => x.id === page.preview) ?? coll.items[0] : undefined;
  const shownPath = product ? `/produits/${product.id}/` : citem ? `${page.path}${citem.slug}/` : page.path;
  const head = headFor(doc, { title: siteName, pageId: page.id, data, product: product?.id, item: citem?.id });
  const fieldOpts = (kinds: string[]) => [{ value: '', label: 'Automatique' }, ...(coll?.fields ?? []).filter((f) => kinds.includes(f.kind)).map((f) => ({ value: f.id, label: f.name }))];
  const seo = (patch: Partial<NonNullable<typeof page.seo>>) => change((x) => { const s = { ...page.seo, ...patch }; (Object.keys(s) as (keyof typeof s)[]).forEach((k) => { if (!s[k]) delete s[k]; }); return updatePage(x, page.id, { seo: Object.keys(s).length ? s : undefined }); });
  const t = /<title>([^<]*)<\/title>/.exec(head.head)?.[1] ?? '';
  const d = /<meta name="description" content="([^"]*)">/.exec(head.head)?.[1] ?? '';
  const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return (
    <Sheet title="Réglages de la page" sub={page.title} onClose={onClose}>
      <div className={`${kit.root} ${e.settings}`}>
        <Row label="Nom"><Text label="Nom de la page" value={page.title} onChange={(v) => { if (v.trim()) change((x) => updatePage(x, page.id, { title: v.trim().slice(0, 60) })); }} /></Row>
        <Row label="Adresse">
          {fixed ? <span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{page.kind === 'product' ? '/produits/<produit>/' : '/'}</span> : (
            <Text label="Adresse de la page" value={page.path} placeholder="/a-propos/" onChange={(v) => {
              const r = setPagePath(doc, page.id, v);
              if (typeof r === 'string') { setPathErr(PATH_ERROR[r]); return; }
              setPathErr(''); change(() => r);
            }} />
          )}
        </Row>
        {pathErr ? <p className={e.err} role="alert">{pathErr}</p> : null}
        {coll ? (
          <>
            <p className={kit.hint}>Une page par élément publié : {page.path}:slug</p>
            <Row label="Aperçu">
              {coll.items.length
                ? <Pick label="Élément montré" value={citem?.id ?? ''} onChange={(v) => change((x) => updatePage(x, page.id, { preview: v }))} options={coll.items.map((it) => ({ value: it.id, label: itemTitle(it) }))} />
                : <span className={kit.label}>Aucun élément</span>}
            </Row>
            <Row label="Titre"><Pick label="Titre depuis le champ" value={page.seo?.title ?? ''} onChange={(v) => seo({ title: v || undefined })} options={fieldOpts(['text'])} /></Row>
            <Row label="Description"><Pick label="Description depuis le champ" value={page.seo?.description ?? ''} onChange={(v) => seo({ description: v || undefined })} options={fieldOpts(['text', 'rich'])} /></Row>
            <Row label="Image"><Pick label="Image de partage depuis le champ" value={page.seo?.image ?? ''} onChange={(v) => seo({ image: v || undefined })} options={fieldOpts(['image', 'gallery'])} /></Row>
          </>
        ) : null}
        {page.kind === 'product' ? (
          <>
            <Row label="Aperçu">
              {products.length
                ? <Pick label="Produit montré" value={product?.id ?? ''} onChange={(v) => change((x) => updatePage(x, page.id, { preview: v }))} options={products.map((p) => ({ value: p.id, label: p.name }))} />
                : <span className={kit.label}>Aucun produit publié</span>}
            </Row>
            <p className={kit.hint}>Une page par produit. {'{produit}'} : son nom.</p>
          </>
        ) : null}
        {coll ? null : <>
        <Row label="Titre"><Text label="Titre (référencement)" value={m.title ?? ''} placeholder={unesc(t)} onChange={(v) => meta({ title: v.trim() || undefined })} /></Row>
        <Row label="Description"><Text area label="Description (référencement)" value={m.description ?? ''} placeholder={page.kind === 'product' ? 'Celle du produit' : 'Une phrase sur la page'} onChange={(v) => meta({ description: v.trim() || undefined })} /></Row>
        <Row label="Image"><ImagePick label="Image de partage" value={m.image} onChange={(v) => meta({ image: v })} /></Row>
        </>}
        <Row label="Langue"><Pick label="Langue de la page" value={m.lang ?? ''} onChange={(v) => meta({ lang: (v || undefined) as Lang | undefined })} options={[{ value: '', label: 'Celle du site' }, ...LANGS]} /></Row>
        <Row label="Masquer"><div className={e.line}><span>Ne pas référencer</span><Switch label="Ne pas référencer" on={!!m.noindex} onChange={(v) => meta({ noindex: v || undefined })} /></div></Row>
        <div className={e.serp} aria-label="Aperçu Google">
          <small>{address}{shownPath === '/' ? '' : shownPath.replace(/\/$/, '').replace(/\//g, ' › ')}</small>
          <b>{unesc(t)}</b>
          <span>{unesc(d) || 'Pas de description.'}</span>
        </div>
      </div>
    </Sheet>
  );
}

/** « Réglages du site »: its icon, its colour, its language, the fonts it loads. */
export function SiteSettings({ doc, change, onClose }: { doc: SiteDoc; change: Change; onClose: () => void }) {
  const s = doc.site ?? {};
  return (
    <Sheet title="Réglages du site" onClose={onClose}>
      <div className={`${kit.root} ${e.settings}`}>
        <Row label="Favicon"><ImagePick label="Icône de l’onglet" value={s.favicon} fav onChange={(v) => change((d) => setSite(d, { favicon: v }))} /></Row>
        <Row label="Couleur"><div className={e.color}><ColorField label="Couleur du thème" noneLabel="Aucune" value={s.themeColor ?? ''} onChange={(v) => change((d) => setSite(d, { themeColor: v }))} /></div></Row>
        <p className={kit.hint}>La barre du navigateur sur téléphone.</p>
        <Row label="Langue"><Pick label="Langue du site" value={s.lang ?? 'fr'} onChange={(v) => change((d) => setSite(d, { lang: v === 'fr' ? undefined : (v as Lang) }))} options={LANGS} /></Row>
        <Row label="Polices">
          <ul className={e.fonts} aria-label="Polices Google utilisées">{fontsUsed(doc).map((f) => <li key={f.id} className={kit.tag}>{f.name}</li>)}</ul>
        </Row>
        <p className={kit.hint}>Chargées depuis Google Fonts.</p>
        <CustomCode doc={doc} change={change} />
      </div>
    </Sheet>
  );
}

/** « Code personnalisé »: extra CSS (made safe) and three known tracking IDs. Never any JavaScript: the pages are
 *  served on Jehre's store hosts (doc.ts › Code). */
function CustomCode({ doc, change }: { doc: SiteDoc; change: Change }) {
  const c = doc.code ?? {};
  const [removed, setRemoved] = useState<string[]>([]);
  const [bad, setBad] = useState<Record<string, string>>({});
  return (
    <section className={e.codeSite} aria-label="Code personnalisé">
      <h3>Code personnalisé</h3>
      <Row label="CSS"><Text area label="CSS personnalisé" placeholder=".n1abcd { … }" value={c.css ?? ''} onChange={(v) => { setRemoved(sanitizeCss(v).removed); change((d) => setCode(d, { css: v })); }} /></Row>
      {removed.length ? <p className={e.err} role="alert">Retiré : {removed.join(', ')}.</p> : null}
      {TRACKING.map((t) => (
        <div key={t.key} className={e.row2}>
          <Row label={t.label}>
            <Text label={`Identifiant ${t.label}`} placeholder={t.hint} value={c[t.key] ?? ''} onChange={(v) => {
              const id = v.trim().toUpperCase();
              if (id && !t.re.test(id)) { setBad((b) => ({ ...b, [t.key]: `Format attendu : ${t.hint}.` })); return; }
              setBad((b) => ({ ...b, [t.key]: '' }));
              change((d) => setCode(d, { [t.key]: id }));
            }} />
          </Row>
          {bad[t.key] ? <p className={e.err} role="alert">{bad[t.key]}</p> : null}
        </div>
      ))}
      <p className={kit.hint}>Pas de JavaScript : seulement du CSS et ces identifiants.</p>
    </section>
  );
}
