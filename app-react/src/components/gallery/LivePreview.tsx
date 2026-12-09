'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './gallery.module.css';

/** A site, live, in a frame scaled to the room: 1 280 px wide (a computer) or 390 px (a phone). Atlas (the review of a
 *  template) and the gallery (the page of a template) show demos with it. */
export function LivePreview({ url, phone, title, height = 620 }: { url: string; phone: boolean; title: string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = phone ? 390 : 1280;
  const scale = Math.min(1, w / (phone ? width + 40 : width));
  return (
    <div className={styles.frame} ref={box} data-phone={phone ? '' : undefined} style={{ height }}>
      <iframe title={title} src={url} width={width} height={Math.round(height / scale)} sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        style={{ transform: phone ? `translateX(-50%) scale(${scale})` : `scale(${scale})`, transformOrigin: phone ? '50% 0' : '0 0' }} />
    </div>
  );
}
