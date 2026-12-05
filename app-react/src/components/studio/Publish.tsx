'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { cmsTemplates, readDoc, type SiteDoc } from '@/lib/studio/doc';
import { renderSite } from '@/lib/studio/render';
import { publishWarnings, type Warning } from '@/lib/studio/checks';
import type { StoreData } from '@/lib/studio/jehre';
import { getVersion, publishHistory, publishSite, since, siteAddress, unpublishSite, type Published } from '@/lib/studio/api';
import { kit } from './Kit';
import e from './editor.module.css';

export interface SiteMeta { name: string; slug: string; storeId: string; customDomain: string | null; publishedAt: string | null }

/** « Publier »: a whole panel. Her address, what is worth a look first (each with « Voir »), « Publier » and its
 *  rainbow bar, « Dépublier », and every publication (« Voir », « Revenir à cette version »). */
export function PublishSheet({ id, doc, meta, data, onPublished, onClose, onSee, onPreview, onRestore }: {
  id: string; doc: SiteDoc; meta: SiteMeta; data: StoreData | null; onPublished: (at: string | null) => void; onClose: () => void;
  onSee: (w: Warning) => void; onPreview: (d: SiteDoc, label: string) => void; onRestore: (d: SiteDoc) => void;
}) {
  const [state, setState] = useState<'ask' | 'busy' | 'ok' | 'done' | 'error'>('ask');
  const [progress, setProgress] = useState(0);
  const address = siteAddress(meta);
  const site = useMemo(() => renderSite(doc, { title: meta.name, data: data ?? { slug: meta.slug, fiche: null, promos: [], serviceCats: [] }, origin: `https://${address}`, site: id }), [doc, meta.name, meta.slug, data, address, id]);
  const warnings = useMemo(() => publishWarnings(doc, site, data), [doc, site, data]);
  const count = Object.keys(site.pages).length;
  const products = Object.keys(site.pages).filter((p) => p.startsWith('/produits/') && p !== '/produits/').length;
  const items = cmsTemplates(doc).reduce((n, t) => n + Object.keys(site.pages).filter((p) => p.startsWith(t.path) && p !== t.path && !doc.pages.some((x) => !x.kind && x.path === p)).length, 0);
  const langs = (doc.locales ?? []).length;
  const limited = site.overflow.length || site.tooBig.length || site.taken.length || site.langOverflow.length;
  // the rainbow bar: it fills while the pages are sent (eased toward 90 %), then to the end
  const timer = useRef(0);
  useEffect(() => () => window.clearInterval(timer.current), []);
  async function go() {
    setState('busy'); setProgress(8);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => setProgress((v) => Math.min(90, v + (90 - v) * 0.18)), 120);
    const at = await publishSite(id, doc, site.pages);
    window.clearInterval(timer.current);
    if (!at) { setState('error'); setProgress(0); return; }
    setProgress(100);
    // the button shows its check (the bouncy spring), held 900 ms, then the result
    onPublished(at); setState('ok');
    window.setTimeout(() => setState('done'), 900);
    setHistKey((k) => k + 1);
  }
  const [asking, setAsking] = useState(false);
  const [offBusy, setOffBusy] = useState(false);
  async function off() {
    setOffBusy(true);
    const ok = await unpublishSite(id);
    setOffBusy(false); setAsking(false);
    if (ok) { onPublished(null); setState('ask'); setProgress(0); }
  }
  const [histKey, setHistKey] = useState(0);
  const bar = (
    <div className={e.progress} role="progressbar" aria-label="Publication" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} data-on={progress > 0 || undefined}>
      <i style={{ transform: `scaleX(${progress / 100})` }} />
    </div>
  );
  return (
    <Sheet title="Publier" onClose={onClose} expandable>
      <div className={`${kit.root} ${e.pub}`}>
        <div className={e.pubAddress}>
          <Icon name="globe" size={18} />
          <span><b>{address}</b><small>{meta.customDomain ? 'Domaine relié' : 'Adresse Jehre'}</small></span>
          <span className={e.pubState} data-on={meta.publishedAt ? '' : undefined}>{meta.publishedAt ? 'En ligne' : 'Brouillon'}</span>
        </div>
        {state === 'done' ? (
          <>
            {bar}
            <Notice tone="ok" title="Site publié.">Il est en ligne à son adresse.</Notice>
            <ButtonLink variant="secondary" href={`https://${address}/`} target="_blank" rel="noopener" icon="external">Voir le site</ButtonLink>
          </>
        ) : (
          <>
            <p className={e.pubLead}>Ce site remplacera le modèle de la boutique à son adresse.</p>
            <p className={e.muted}>{count} page{count > 1 ? 's' : ''}{products ? `, dont ${products} page${products > 1 ? 's' : ''} produit` : ''}{items ? `, ${items} page${items > 1 ? 's' : ''} de collection` : ''}{langs ? `, en ${langs + 1} langues` : ''}.{site.mode === 'one' ? ' Plus de 40 : les produits partagent une page.' : ''}</p>
            {limited ? (
              <Notice tone="warn" title="Des pages ne seront pas publiées.">40 pages au plus, 2 Mo chacune : voir ci-dessous.</Notice>
            ) : null}
            <section className={e.pubSec} aria-label="Avant de publier">
              <h3>Avant de publier <span>{warnings.length || ''}</span></h3>
              {warnings.length ? (
                <ul className={e.warns}>
                  {warnings.map((w) => (
                    <li key={w.key}>
                      <Icon name="alert" size={14} />
                      <span>{w.text}</span>
                      {w.node || w.page || w.where ? <button type="button" className={kit.btn} aria-label={`Voir : ${w.text}`} onClick={() => onSee(w)}>Voir</button> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className={e.muted}>Tout est prêt.</p>}
            </section>
            <p className={e.muted}>Plan du site : {site.sitemap.length} adresse{site.sitemap.length > 1 ? 's' : ''}.</p>
            {meta.publishedAt ? <p className={e.muted}>Publié {since(meta.publishedAt)}.</p> : null}
            {state === 'error' ? <Notice tone="error">La publication n’a pas pu se faire. Réessayez.</Notice> : null}
            <div className={e.pubGo}>
              <Button block busy={state === 'busy'} done={state === 'ok'} disabled={site.tooBig.includes('/')} onClick={() => { if (state !== 'ok') void go(); }}>{limited ? 'Publier quand même' : 'Publier maintenant'}</Button>
              {bar}
            </div>
            {meta.publishedAt ? (
              asking ? (
                <div className={e.pubOff} role="group" aria-label="Dépublier">
                  <span>Le modèle de la boutique revient à son adresse.</span>
                  <button type="button" className={`${kit.btn} ${kit.btnDanger}`} disabled={offBusy} aria-busy={offBusy || undefined} onClick={() => void off()}><span>Dépublier</span></button>
                  <button type="button" className={kit.btn} onClick={() => setAsking(false)}>Annuler</button>
                </div>
              ) : <button type="button" className={`${kit.btn} ${kit.btnGhost} ${e.pubOffBtn}`} onClick={() => setAsking(true)}><Icon name="eyeOff" size={14} />Dépublier</button>
            ) : null}
          </>
        )}
        <History key={histKey} id={id} onPreview={onPreview} onRestore={onRestore} />
      </div>
    </Sheet>
  );
}

/** « Historique »: every publication (when, who), seen again or brought back as the draft. */
function History({ id, onPreview, onRestore }: { id: string; onPreview: (d: SiteDoc, label: string) => void; onRestore: (d: SiteDoc) => void }) {
  const [list, setList] = useState<Published[] | null | 'error'>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { void publishHistory(id).then((l) => setList(l ?? 'error')); }, [id]);
  useEffect(load, [load]);
  const when = (v: string) => new Date(v).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  async function open(v: Published, then: (d: SiteDoc) => void) {
    setBusy(v.id); setMsg('');
    const d = await getVersion(v.id);
    setBusy('');
    if (!d) { setMsg('Cette version n’a pas pu être ouverte.'); return; }
    then(readDoc(d));
  }
  return (
    <section className={e.pubSec} aria-label="Historique">
      <h3>Historique</h3>
      {list === null ? <CloudLoader /> : list === 'error' ? <p className={e.muted}>L’historique n’a pas pu être chargé.</p> : !list.length ? <p className={e.muted}>Aucune publication pour l’instant.</p> : (
        <ul className={e.history}>
          {list.map((v, i) => (
            <li key={v.id}>
              <span><b>{when(v.createdAt)}{i === 0 ? <em>Dernière</em> : null}</b><small>{v.by ?? 'L’équipe'}</small></span>
              <button type="button" className={kit.btn} disabled={busy === v.id} onClick={() => void open(v, (d) => onPreview(d, `Publié le ${when(v.createdAt)}`))}><Icon name="eye" size={14} />Voir</button>
              <button type="button" className={kit.btn} disabled={busy === v.id} aria-busy={busy === v.id || undefined} onClick={() => void open(v, (d) => { onRestore(d); setMsg('Version remise en brouillon. Publiez pour la mettre en ligne.'); })}><span>Revenir à cette version</span></button>
            </li>
          ))}
        </ul>
      )}
      {msg ? <p className={e.muted} role="status">{msg}</p> : null}
    </section>
  );
}
