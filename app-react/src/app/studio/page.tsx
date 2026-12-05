'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field } from '@/components/ui/Field';
import { Icon, Logo } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { AccessGate, useStudioAccess } from '@/components/studio/Gate';
import { blankDoc, startDoc } from '@/lib/studio/doc';
import { createSite, fetchStoreData, listSites, listStores, since, type StudioSiteRow, type StudioStore } from '@/lib/studio/api';
import { sampleDoc, servicesDoc } from '@/lib/studio/sections';
import s from '@/components/studio/studio.module.css';

/** /studio/: the team's Studio sites, and « Nouveau site ». */
export default function StudioList() {
  const [access, retry] = useStudioAccess();
  const [sites, setSites] = useState<StudioSiteRow[] | null>(null);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    if (access !== 'in') return;
    void listSites().then((l) => { if (l) setSites(l); else setError(true); });
  }, [access]);
  if (access !== 'in') return <AccessGate state={access} retry={retry} />;
  return (
    <div className={s.app}>
      <header className={s.top}>
        <a href="/admin/" className={s.brand} aria-label="Mon tableau de bord"><Logo height={30} rainbow /><b>Studio</b></a>
      </header>
      <main className={s.main}>
        <div className={s.head}>
          <h1>Sites</h1>
          <Button icon="plus" onClick={() => setCreating(true)}>Nouveau site</Button>
        </div>
        {error ? <Notice tone="error">Les sites n’ont pas pu être chargés.</Notice>
          : !sites ? <CloudLoader />
          : !sites.length ? <p className={s.empty}>Aucun site pour l’instant.</p>
          : (
            <nav className={s.list} aria-label="Sites">
              {sites.map((x) => (
                <a key={x.id} className={s.site} href={`/studio/${x.id}/`}>
                  <span className={s.thumb}><Icon name="globe" size={20} /></span>
                  <span className={s.what}><b>{x.name}</b><small>{x.storeName || x.slug} · {x.slug}.store.jehre.com</small></span>
                  <span className={s.pill} data-on={x.publishedAt ? '' : undefined}>{x.publishedAt ? 'En ligne' : 'Brouillon'}</span>
                  <span className={s.when}>Modifié {since(x.updatedAt)}</span>
                </a>
              ))}
            </nav>
          )}
      </main>
      {creating ? <NewSite onClose={() => setCreating(false)} /> : null}
    </div>
  );
}

function NewSite({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [stores, setStores] = useState<StudioStore[] | null>(null);
  const [store, setStore] = useState('');
  const [name, setName] = useState('');
  const [start, setStart] = useState<'vide' | 'depart' | 'services' | 'exemple'>('depart');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { void listStores().then((l) => (l ? setStores(l) : setError('Les boutiques n’ont pas pu être chargées.'))); }, []);
  const chosen = stores?.find((x) => x.id === store);
  async function create() {
    if (!chosen) { setError('Choisissez une boutique.'); return; }
    setBusy(true); setError('');
    const siteName = name.trim() || chosen.name || chosen.slug;
    // « Exemple de site »: three pages bound to her store (read now: her products, codes, services, networks);
    // « Services »: one page for her services (hers when she takes bookings, read now)
    const doc = start === 'vide' ? blankDoc() : start === 'exemple' ? sampleDoc(chosen.name || siteName, await fetchStoreData(chosen.slug, chosen.id))
      : start === 'services' ? servicesDoc(chosen.name || siteName, await fetchStoreData(chosen.slug, chosen.id)) : startDoc(chosen.name || siteName);
    const id = await createSite(chosen.id, siteName, doc);
    if (!id) { setBusy(false); setError('Le site n’a pas pu être créé.'); return; }
    router.push(`/studio/${id}/`);
  }
  return (
    <Sheet title="Nouveau site" onClose={onClose}>
      <div className={s.form}>
        <div>
          <p className={s.legend}>Boutique</p>
          {!stores ? (error ? null : <CloudLoader />) : (
            <div className={s.stores} role="group" aria-label="Boutique">
              {stores.map((x) => (
                <button key={x.id} type="button" className={s.choice} aria-pressed={store === x.id} disabled={x.hasSite} onClick={() => { setStore(x.id); if (!name) setName(x.name || x.slug); }}>
                  <Icon name="store" size={18} />
                  <span><b>{x.name || x.slug}</b><small>{x.hasSite ? 'A déjà un site' : `${x.slug}.store.jehre.com`}</small></span>
                  {store === x.id ? <Icon name="check" size={16} /> : null}
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="Nom du site" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <div>
          <p className={s.legend}>Départ</p>
          <div className={s.starts} role="group" aria-label="Départ">
            <button type="button" className={s.start} aria-pressed={start === 'vide'} onClick={() => setStart('vide')}><span className={s.mini} data-empty=""><Icon name="plus" size={18} /></span>Page vide</button>
            <button type="button" className={s.start} aria-pressed={start === 'depart'} onClick={() => setStart('depart')}><span className={s.mini}><i /><i /><i /><i /></span>Départ</button>
            <button type="button" className={s.start} aria-pressed={start === 'services'} onClick={() => setStart('services')}><span className={s.mini} data-services=""><i /><i /><i /><i /><i /></span>Services</button>
            <button type="button" className={s.start} aria-pressed={start === 'exemple'} onClick={() => setStart('exemple')}><span className={s.mini} data-pages=""><i /><i /><i /></span>Exemple de site</button>
          </div>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button block busy={busy} onClick={() => void create()}>Créer le site</Button>
      </div>
    </Sheet>
  );
}

