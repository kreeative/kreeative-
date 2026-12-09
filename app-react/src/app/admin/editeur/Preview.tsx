'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { nobarWidth } from '@/lib/nobar';
import type { Fiche } from '@/lib/stores';
import styles from './editeur.module.css';

type Device = 'phone' | 'desktop';
const WIDTH: Record<Device, number> = { phone: 390, desktop: 1280 };

/** « Aperçu »: her site with the changes not yet published, exactly as her clients will see it (no frames, no
 *  « Case vide », the empty cases hidden), on a computer or a phone. Nothing is saved; « Fermer » goes back. */
export function DraftPreview({ site, path, modelKey, store, fiche, onClose }: { site: string; path: string; modelKey: string; store: string; fiche: Fiche; onClose: () => void }) {
  const [device, setDevice] = useState<Device>(() => (typeof window !== 'undefined' && window.matchMedia('(max-width: 820px)').matches ? 'phone' : 'desktop'));
  const [room, setRoom] = useState({ w: 1000, h: 700 });
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const origin = new URL(site).origin;

  // the page says it is ready: it gets her draft, shown as a client sees it (edit: false)
  const send = useCallback(() => {
    try { frame.current?.contentWindow?.postMessage({ jeerePreview: modelKey, fiche, edit: false, store }, origin); } catch { /* the page shows the published site */ }
  }, [modelKey, fiche, store, origin]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      if ((e.data as { jeereConnect?: unknown } | null)?.jeereConnect === 'ready') send();
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [origin, send]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { const c = getComputedStyle(el); setRoom({ w: Math.max(240, el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)), h: Math.max(320, el.clientHeight - parseFloat(c.paddingTop)) }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = Math.min(1, room.w / WIDTH[device]);
  return (
    <div className={styles.preview} role="dialog" aria-label="Aperçu de votre site">
      <header className={styles.pvBar}>
        <button type="button" className={styles.pvIcon} onClick={onClose} aria-label="Fermer l’aperçu"><Icon name="close" size={18} /></button>
        <div className={styles.pvSizes} role="group" aria-label="Taille de l’aperçu">
          <button type="button" className={styles.pvIcon} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} aria-label="Ordinateur"><Icon name="desktop" size={18} /></button>
          <button type="button" className={styles.pvIcon} aria-pressed={device === 'phone'} onClick={() => setDevice('phone')} aria-label="Téléphone"><Icon name="phone" size={18} /></button>
        </div>
        <span className={styles.pvNote}>Comme vos clientes le verront</span>
      </header>
      <div className={styles.pvStage} ref={stage}>
        <div className={styles.frameBox} style={{ width: Math.round(WIDTH[device] * scale), height: room.h }} data-device={device}>
          <iframe ref={frame} key={device} title="Aperçu de votre site" src={site + path} width={WIDTH[device]} height={Math.round(room.h / scale)} data-nobar="" style={{ ...nobarWidth(WIDTH[device]), transform: `scale(${scale})` }} />
        </div>
      </div>
    </div>
  );
}
