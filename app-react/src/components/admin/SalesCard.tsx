'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { plate } from '@/components/ui/Plate';
import { plural } from '@/lib/format';
import s from './SalesCard.module.css';

/* The home's greeting, by the hour, its words appearing one after the other (« text reveal »): early in the morning
   a question, late at night another. Without motion (reduced motion), the words are simply there. */
export function greeting(name: string | null | undefined, now = new Date()): string {
  const h = now.getHours(), n = name ? `, ${name}` : '', b = name ? ` ${name}` : '';
  if (h >= 5 && h < 8) return `Debout de bonne heure${n} ?`;
  if (h >= 8 && h < 12) return `Bonjour${b}`;
  if (h >= 12 && h < 18) return `Bon après-midi${n}`;
  if (h >= 18 && h < 22) return `Bonsoir${b}`;
  return `Encore au travail${n} ?`;
}
export function Reveal({ text }: { text: string }) {
  // « ? » stays with the word before it (a non-breaking space), as French writes it
  const words = text.replace(/ \?/g, ' ?').split(' ');
  return <span className={s.reveal}>{words.map((w, i) => <span key={`${i}-${w}`} className={s.word} style={{ animationDelay: `${i * 90}ms` }}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}</span>;
}

/* An amount that counts to its new value; `pop` changes when a sale arrives: it swells a moment and flashes green. */
function Count({ value, format, instant, pop }: { value: number; format: (n: number) => string; instant: boolean; pop: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || still) { from.current = value; setShown(value); first.current = false; return; }
    const a = first.current ? 0 : from.current, t0 = performance.now(), dur = first.current ? 1100 : 900;
    first.current = false;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      from.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, instant]);
  const text = format(shown);
  // a long amount gets smaller so it always stays in its card (the width of the card ÷ the number of characters)
  return <span key={pop} className={s.big} data-pop={pop ? '' : undefined} style={{ ['--chars' as string]: Math.max(8, format(value).length) }} aria-live="polite">{text}</span>;
}

interface Point { at: Date; amount: number }
interface Bucket { from: Date; to: Date; label: string; sum: number; n: number }
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const PERIODS = [['7j', '1S', '7 derniers jours'], ['30j', '1M', '30 derniers jours'], ['3m', '3M', '3 derniers mois'], ['6m', '6M', '6 derniers mois'], ['1a', '1A', '12 derniers mois'], ['tout', 'Tout', 'Depuis le début']] as const;
type Key = typeof PERIODS[number][0];
const dayLabel = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** The buckets of a period (days, weeks or months, the current one last) and those of the period before (for the change). */
function periodOf(key: Key, points: Point[], back = 0): Bucket[] {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), out: Bucket[] = [];
  const days = (n: number, per: number) => {
    const end = new Date(today.getTime() + 864e5 - back * n * per * 864e5);
    for (let i = n - 1; i >= 0; i--) {
      const to = new Date(end.getTime() - i * per * 864e5), from = new Date(to.getTime() - per * 864e5);
      out.push({ from, to, label: per === 1 ? dayLabel(from) : `semaine du ${dayLabel(from)}`, sum: 0, n: 0 });
    }
  };
  const months = (n: number) => {
    for (let i = n - 1; i >= 0; i--) {
      const a = new Date(now.getFullYear(), now.getMonth() - i - back * n, 1), b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
      out.push({ from: a, to: b, label: `${MONTHS[a.getMonth()]} ${a.getFullYear()}`, sum: 0, n: 0 });
    }
  };
  if (key === '7j') days(7, 1);
  else if (key === '30j') days(30, 1);
  else if (key === '3m') days(13, 7);
  else if (key === '6m') days(26, 7);
  else if (key === '1a') months(12);
  else {
    if (back) return [];
    const first = points.reduce((d, x) => (x.at < d ? x.at : d), now);
    months(Math.max(2, (now.getFullYear() - first.getFullYear()) * 12 + now.getMonth() - first.getMonth() + 1));
  }
  for (const b of out) for (const p of points) if (p.at >= b.from && p.at < b.to) { b.sum += p.amount; b.n += 1; }
  return out;
}

/** A smooth line through the points that never dips below the lowest one (monotone cubic). */
function smooth(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n < 2) return `M${xs[0] ?? 0},${ys[0] ?? 0}`;
  const d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!));
  m.push(d[0]!);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2);
  m.push(d[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i]! / d[i]!, b = m[i + 1]! / d[i]!, h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]!; m[i + 1] = t * b * d[i]!; }
  }
  let p = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1]! - xs[i]!) / 3;
    p += ` C${xs[i]! + h},${ys[i]! + m[i]! * h} ${xs[i + 1]! - h},${ys[i + 1]! - m[i + 1]! * h} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return p;
}

const W = 600, H = 170, TOP = 14, BOTTOM = 6;

/** « Vos ventes »: one card — the total of the period in large (it counts, and pops when a sale arrives), its change
 *  against the period before, a smooth curve one can slide a finger on, and the periods. */
export function SalesCard({ points, format, note }: { points: Point[]; format: (n: number) => string; note?: string }) {
  const [key, setKey] = useState<Key>('30j');
  const [hover, setHover] = useState<number | null>(null);
  const [pop, setPop] = useState(0);
  const seen = useRef<number | null>(null);
  // a new sale (one more order than before) makes the amount pop; the first load only counts up
  useEffect(() => { if (seen.current !== null && points.length > seen.current) setPop((n) => n + 1); seen.current = points.length; }, [points.length]);

  const bk = useMemo(() => periodOf(key, points), [key, points]);
  const before = useMemo(() => periodOf(key, points, 1), [key, points]);
  const total = bk.reduce((n, b) => n + b.sum, 0), count = bk.reduce((n, b) => n + b.n, 0);
  const prev = before.reduce((n, b) => n + b.sum, 0);
  const change = prev > 0 ? Math.round(((total - prev) / prev) * 100) : null;
  // the curve adds the sales up over the period (it climbs with each sale and ends on the large amount), from 0
  const run: { sum: number; n: number }[] = [];
  bk.forEach((b, i) => run.push({ sum: (run[i - 1]?.sum ?? 0) + b.sum, n: (run[i - 1]?.n ?? 0) + b.n }));
  const max = total;
  const xs = [0, ...bk.map((_, i) => ((i + 1) / bk.length) * W)];
  const ys = [H - BOTTOM, ...run.map((r) => H - BOTTOM - (max > 0 ? (r.sum / max) * (H - TOP - BOTTOM) : 0))];
  const line = smooth(xs, ys), area = `${line} L${W},${H} L0,${H} Z`;
  const label = PERIODS.find((p) => p[0] === key)![2];
  const h = hover !== null ? { label: `jusqu’au ${dayLabel(new Date(bk[hover]!.to.getTime() - 1))}`, sum: run[hover]!.sum, n: run[hover]!.n } : null;

  function move(e: RPointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * bk.length) - 1;
    setHover(Math.max(0, Math.min(bk.length - 1, i)));
  }

  return (
    <section className={`${plate.plate} ${s.card}`} aria-labelledby="h-sales">
      <div className={s.top}>
        <h2 id="h-sales" className={s.label}>{h ? `Vos ventes ${h.label}` : `Vos ventes · ${label}`}</h2>
        <Count value={h ? h.sum : total} format={format} instant={!!h} pop={pop} />
        <p className={s.sub}>
          <span>{plural(h ? h.n : count, 'commande', 'commandes')}</span>
          {!h && change !== null ? <span className={s.change} data-down={change < 0 ? '' : undefined}>{change >= 0 ? '+' : '−'}{Math.abs(change)} %</span> : null}
          {!h && note ? <span className={s.note}>{note}</span> : null}
        </p>
      </div>
      <div className={s.chart} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)}
        role="img" aria-label={`Courbe des ventes, ${label}`}>
        <svg key={key} className={s.svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#22C97E" stopOpacity=".22" />
              <stop offset="1" stopColor="#22C97E" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#sales-fill)" />
          <path d={line} fill="none" stroke="#1FB873" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {hover !== null ? <>
          <span className={s.rule} style={{ left: `${(xs[hover + 1]! / W) * 100}%` }} />
          <span className={s.dot} style={{ left: `${(xs[hover + 1]! / W) * 100}%`, top: `${(ys[hover + 1]! / H) * 100}%` }} />
        </> : <span className={s.dot} data-end="" style={{ left: `${(xs[xs.length - 1]! / W) * 100}%`, top: `${(ys[ys.length - 1]! / H) * 100}%` }} />}
      </div>
      <div className={s.periods} role="group" aria-label="Période">
        {PERIODS.map(([k, short, long]) => <button key={k} type="button" aria-pressed={key === k} aria-label={long} title={long} onClick={() => { setKey(k); setHover(null); }}>{short}</button>)}
      </div>
    </section>
  );
}
