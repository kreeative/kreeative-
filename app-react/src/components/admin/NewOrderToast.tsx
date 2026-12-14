'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { kaching, unlockSound } from '@/lib/kaching';
import { RainbowBag } from './RainbowBag';
import s from './NewOrderToast.module.css';

export interface Fresh { id: string; number: string; who: string; detail: string; amount: string; value: number; href: string }

/** The orders that arrived since the page opened (never those already there when it loaded). `clear()` forgets them all. */
export function useFreshOrders<T>(list: T[] | null | undefined, toFresh: (x: T) => Fresh): [Fresh[], () => void] {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Fresh[]>([]);
  useEffect(() => {
    if (!list) return;
    const all = list.map(toFresh);
    if (seen.current === null) { seen.current = new Set(all.map((x) => x.id)); return; }
    const added = all.filter((x) => !seen.current!.has(x.id));
    if (!added.length) return;
    added.forEach((x) => seen.current!.add(x.id));
    setFresh((f) => [...added, ...f]);
  }, [list]);   // eslint-disable-line react-hooks/exhaustive-deps
  return [fresh, () => setFresh([])];
}

/** « Nouvelle commande ! » (or « 2 nouvelles commandes »): a frosted card that drops in from the top, the white bag in
 *  the logo's rainbow, the amount in large; one tap opens the order (or the orders). « Ka-ching ! » at each
 *  arrival. It leaves by itself after 9 s (not while the finger or the mouse is on it). */
export function NewOrderToast({ items, onClose, format, allHref = '/admin/commandes/' }: { items: Fresh[]; onClose: () => void; format: (n: number) => string; allHref?: string }) {
  useEffect(() => unlockSound(), []);
  const count = useRef(0);   // one ka-ching per arrival
  useEffect(() => { if (items.length > count.current) kaching(); count.current = items.length; }, [items.length]);
  const top = items[0];
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (!top || hold) return;
    const t = window.setTimeout(onClose, 9000);
    return () => window.clearTimeout(t);
  }, [top, items.length, hold]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!top) return null;
  const one = items.length === 1;
  const href = one ? top.href : allHref;
  const names = [...new Set(items.map((x) => x.who))];
  return (
    <div className={s.wrap} role="status" aria-live="polite">
      <div key={items.length} className={s.toast} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}>
        <Link className={s.body} href={href} onClick={onClose}>
          <RainbowBag className={s.badge} />
          <span className={s.text}>
            <span className={s.title}>{one ? 'Nouvelle commande !' : `${items.length} nouvelles commandes`}</span>
            <span className={s.amount}>{one ? top.amount : format(items.reduce((t, x) => t + x.value, 0))}</span>
            <span className={s.who}>
              {one ? <><span className={s.num}>N°&nbsp;{top.number}</span>{top.detail ? `${top.who} · ${top.detail}` : top.who}</>
                : names.length > 2 ? `${names.slice(0, 2).join(', ')} et ${names.length - 2} autre${names.length > 3 ? 's' : ''}` : names.join(' et ')}
            </span>
          </span>
        </Link>
        <button type="button" className={s.close} onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}
