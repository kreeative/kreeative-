'use client';

import { useEffect, useRef, useState } from 'react';
import type { Fiche } from '@/lib/stores';

/** Her site as a computer shows it, drawn small in a box (« Ma boutique »): online, her address; not online yet, the
 *  model's page given her store (as the editor's « Aperçu » does), never the model's own picture. The page is laid
 *  out 1280 px wide and scaled to the box, so it reads as a screenshot. `thumb`: the model's picture, shown only
 *  while nothing else can be. */
export function SiteShot({ url, published, draft, slug, fiche, thumb, name }: { url: string; published: boolean; draft: { key: string; url: string } | null; slug: string; fiche: Fiche; thumb: string; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [ready, setReady] = useState(false);
  const W = 1280;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const src = published ? url : draft?.url ?? '';
  const origin = !published && draft ? new URL(draft.url).origin : '';
  useEffect(() => {
    if (published || !draft) return;
    const on = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { jeereConnect?: unknown } | null)?.jeereConnect !== 'ready') return;
      try { frame.current?.contentWindow?.postMessage({ jeerePreview: draft.key, fiche, edit: false, store: slug }, origin); } catch { /* the model shows */ }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [published, draft?.key, origin, fiche, slug]);   // eslint-disable-line react-hooks/exhaustive-deps
  const k = size.w ? size.w / W : 0;
  return (
    <div ref={box} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#fff' }}>
      {/* the model's picture under the page while it loads (and alone if there is no page to show) */}
      {thumb && !ready ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top center' }} />
      ) : null}
      {src && k ? (
        <iframe ref={frame} data-nobar="" title={`Aperçu de ${name}`} src={src} tabIndex={-1} aria-hidden="true" onLoad={() => window.setTimeout(() => setReady(true), 700)}
          style={{ position: 'absolute', top: 0, left: 0, width: W, height: Math.ceil(size.h / k), border: 0, transform: `scale(${k})`, transformOrigin: '0 0', pointerEvents: 'none', opacity: ready ? 1 : 0, transition: 'opacity .3s' }} />
      ) : null}
    </div>
  );
}
