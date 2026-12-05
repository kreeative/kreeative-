'use client';

import { useEffect, useRef, useState } from 'react';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { ButtonLink } from '@/components/ui/Button';
import { readDoc } from '@/lib/studio/doc';
import { fetchStoreData, getSite } from '@/lib/studio/api';
import { AccessGate, Gate, useStudioAccess } from './Gate';
import { drawInto, resolveAddress, type PreviewSource } from './Preview';
import p from './preview.module.css';

/** /studio/<id>/apercu/?p=<address>: the site in a whole tab, as her address will serve it. Opened by the editor, it
 *  shows the editor's own document (not saved yet included); opened from her phone (the QR code), her saved draft. */
export function PreviewTab({ id }: { id: string }) {
  const [src, setSrc] = useState<PreviewSource | null | 'none'>(null);
  const [mode, setMode] = useState<'wait' | 'editor' | 'base'>('wait');
  useEffect(() => {
    let s: PreviewSource | null = null;
    try { s = window.opener?.__jehreStudio?.[id]?.() ?? null; } catch { s = null; }
    if (s) { setSrc(s); setMode('editor'); } else setMode('base');
  }, [id]);
  const [access, retry] = useStudioAccess();
  useEffect(() => {
    if (mode !== 'base' || access !== 'in') return;
    void getSite(id).then(async (s) => {
      if (!s) { setSrc('none'); return; }
      setSrc({ doc: readDoc(s.doc), title: s.name, data: await fetchStoreData(s.slug, s.storeId), site: id });
    }, () => setSrc('none'));
  }, [mode, access, id]);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!src || src === 'none' || !host.current) return;
    const start = new URLSearchParams(window.location.search).get('p') || '/';
    // the tab carries the title of the page shown (kept: the app's own title may come after)
    let want = '';
    const keep = new MutationObserver(() => { if (want && document.title !== want) document.title = want; });
    keep.observe(document.head, { subtree: true, childList: true, characterData: true });
    const show = (address: string) => { want = drawInto(host.current!, src, address, (href, from) => show(resolveAddress(href, from))) || 'Aperçu'; document.title = want; };
    show(start.startsWith('/') ? start : '/');
    return () => keep.disconnect();
  }, [src]);
  if (mode === 'base' && access !== 'in') return <AccessGate state={access} retry={retry} />;
  if (src === 'none') return <Gate text="Ce site est introuvable."><ButtonLink variant="secondary" href="/studio/" icon="back">Les sites</ButtonLink></Gate>;
  if (!src) return <CloudLoader full label="Ouverture de l’aperçu…" />;
  return <div ref={host} className={p.tab} data-m="" />;
}
