'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon, Logo } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { AccessGate, useStudioAccess } from '@/components/studio/Gate';
import { blankDoc } from '@/lib/studio/doc';
import { createSite, listSites, listStores, since, type StudioSiteRow, type StudioStore } from '@/lib/studio/api';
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

/** « Nouveau site »: made at once, « Sans titre », on an empty page, and opened (its name is changed in the editor's
 *  top bar). The only question: which store, when several have no site yet. */
function NewSite({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [stores, setStores] = useState<StudioStore[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const make = async (store: StudioStore) => {
    setBusy(store.id); setError('');
    const id = await createSite(store.id, 'Sans titre', blankDoc());
    if (!id) { setBusy(''); setError('Le site n’a pas pu être créé.'); return; }
    router.push(`/studio/${id}/`);
  };
  useEffect(() => {
    void listStores().then((l) => {
      if (!l) { setError('Les boutiques n’ont pas pu être chargées.'); setStores([]); return; }
      const free = l.filter((x) => !x.hasSite);
      setStores(free);
      if (free.length === 1) void make(free[0]!);
    });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // one store: no question, the editor opens
  if (stores && stores.length === 1 && !error) return <div className={s.making} role="status" aria-label="Création du site"><CloudLoader /></div>;
  return (
    <Sheet title="Nouveau site" onClose={onClose}>
      <div className={s.form}>
        {!stores ? <CloudLoader />
          : !stores.length ? (error ? null : <Notice>Chaque boutique a déjà son site.</Notice>)
          : (
            <div>
              <p className={s.legend}>Pour quelle boutique ?</p>
              <div className={s.stores} role="group" aria-label="Boutique">
                {stores.map((x) => (
                  <button key={x.id} type="button" className={s.choice} disabled={!!busy} aria-busy={busy === x.id || undefined} onClick={() => void make(x)}>
                    <Icon name="store" size={18} />
                    <span><b>{x.name || x.slug}</b><small>{x.slug}.store.jehre.com</small></span>
                    <Icon name="arrowRight" size={16} />
                  </button>
                ))}
              </div>
            </div>
          )}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </div>
    </Sheet>
  );
}
