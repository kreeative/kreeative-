'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Notice } from '@/components/ui/Notice';
import { Sheet } from '@/components/ui/Sheet';
import { siteStats, type SiteStats } from '@/lib/studio/api';
import type { SiteDoc } from '@/lib/studio/doc';
import { Seg, kit } from './Kit';
import e from './editor.module.css';

/** every day of the period, oldest first ('2026-12-04'), each with its visits (0 when none) */
export function fillDays(days: { d: string; n: number }[], count: number, today = new Date()): { d: string; n: number }[] {
  const by = new Map(days.map((x) => [String(x.d).slice(0, 10), Number(x.n) || 0]));
  const out: { d: string; n: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const t = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const k = t.toISOString().slice(0, 10);
    out.push({ d: k, n: by.get(k) ?? 0 });
  }
  return out;
}
const day = (k: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(k + 'T12:00:00Z').toLocaleDateString('fr-FR', o);
const COUNTRY = (c: string) => { try { return new Intl.DisplayNames(['fr'], { type: 'region' }).of(c) ?? c; } catch { return c; } };

/** « Statistiques »: the visits of her store's address (the visits Jehre already counts), by day, by page, by
 *  country; where they come from and on which device are not counted yet. */
export function StatsSheet({ id, doc, onClose }: { id: string; doc: SiteDoc; onClose: () => void }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [s, setS] = useState<SiteStats | null | 'error'>(null);
  const load = useCallback(() => { setS(null); void siteStats(id, days).then((x) => setS(x ?? 'error')); }, [id, days]);
  useEffect(load, [load]);
  const title = (path: string) => doc.pages.find((p) => p.path === path)?.title ?? path;
  return (
    <Sheet title="Statistiques" onClose={onClose} expandable defaultFull wide>
      <div className={`${kit.root} ${e.stats}`}>
        <div className={e.statsBar}>
          <div className={e.statsSeg}><Seg label="Période" value={String(days) as '7' | '30' | '90'} onChange={(v) => setDays(Number(v) as 7 | 30 | 90)} options={[{ value: '7', label: '7 jours' }, { value: '30', label: '30 jours' }, { value: '90', label: '90 jours' }]} /></div>
          {s && s !== 'error' && days > s.kept ? <span className={kit.hint}>Les visites sont gardées {s.kept} jours.</span> : null}
        </div>
        {s === null ? <CloudLoader /> : s === 'error' ? (
          <Notice tone="error" action={<Button variant="ink" icon="refresh" onClick={load}>Réessayer</Button>}>Les statistiques n’ont pas pu être chargées.</Notice>
        ) : !s.total ? (
          <div className={e.statsEmpty}>
            <svg viewBox="0 0 120 64" aria-hidden="true"><defs><linearGradient id="st-rb" x1="0" x2="1"><stop offset="0" stopColor="#D63A6E" /><stop offset=".17" stopColor="#DD6A1F" /><stop offset=".33" stopColor="#B98500" /><stop offset=".5" stopColor="#10955A" /><stop offset=".67" stopColor="#1479BA" /><stop offset=".83" stopColor="#5B3EF0" /><stop offset="1" stopColor="#A62BC8" /></linearGradient></defs>{[10, 30, 50, 70, 90].map((x, i) => <rect key={x} x={x} y={52 - [10, 18, 14, 24, 30][i]!} width="12" height={[10, 18, 14, 24, 30][i]} rx="3" fill="url(#st-rb)" opacity=".35" />)}</svg>
            <b>Aucune visite sur cette période.</b>
            <span>Les visites comptent dès que le site est en ligne.</span>
          </div>
        ) : (
          <>
            <div className={e.kpis}>
              <div><small>Visites</small><b>{s.total.toLocaleString('fr-FR')}</b></div>
              <div><small>Par jour</small><b>{(Math.round((s.total / days) * 10) / 10).toLocaleString('fr-FR')}</b></div>
              <div><small>Pages visitées</small><b>{s.pages.length}</b></div>
            </div>
            <Chart data={fillDays(s.days, days)} />
            <div className={e.statsCols}>
              <List title="Pages" rows={s.pages.map((x) => ({ k: x.path, label: title(x.path), sub: x.path, n: x.n }))} />
              <List title="Pays" rows={s.countries.map((x) => ({ k: x.country, label: COUNTRY(x.country), n: x.n }))} />
              <List title="Provenance" rows={s.sources.map((x) => ({ k: x.source, label: x.source, n: x.n }))} empty="Pas encore mesurée." />
              <List title="Appareils" rows={s.devices.map((x) => ({ k: x.device, label: x.device, n: x.n }))} empty="Pas encore mesurés." />
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** the visits by day: bars in the logo's rainbow, the day's figure on hover (and read by screen readers) */
function Chart({ data }: { data: { d: string; n: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((x) => x.n));
  const W = 720, H = 180, gap = data.length > 40 ? 2 : 4, bw = (W - gap * (data.length - 1)) / data.length;
  const ticks = [0, Math.round(max / 2), max];
  const h = hover !== null ? data[hover] : null;
  return (
    <figure className={e.chart} aria-label="Visites par jour">
      <div className={e.chartHead}><b>Visites par jour</b><span role="status">{h ? `${day(h.d, { weekday: 'long', day: 'numeric', month: 'long' })} : ${h.n} visite${h.n > 1 ? 's' : ''}` : ''}</span></div>
      <svg viewBox={`0 0 ${W} ${H + 22}`} preserveAspectRatio="none" role="img" aria-label={data.map((x) => `${day(x.d)} : ${x.n}`).join(', ')} onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id="chart-rb" x1="0" x2={W} y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#D63A6E" /><stop offset=".17" stopColor="#DD6A1F" /><stop offset=".33" stopColor="#B98500" /><stop offset=".5" stopColor="#10955A" /><stop offset=".67" stopColor="#1479BA" /><stop offset=".83" stopColor="#5B3EF0" /><stop offset="1" stopColor="#A62BC8" /></linearGradient></defs>
        {ticks.map((t) => <line key={t} x1="0" x2={W} y1={H - (t / max) * H} y2={H - (t / max) * H} stroke="#E6E6E6" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {data.map((x, i) => {
          const bh = x.n ? Math.max(3, (x.n / max) * H) : 0;
          return (
            <g key={x.d} onMouseEnter={() => setHover(i)}>
              <rect x={i * (bw + gap)} y={0} width={bw} height={H} fill="transparent" />
              <rect x={i * (bw + gap)} y={H - bh} width={bw} height={bh} rx={Math.min(3, bw / 2)} fill="url(#chart-rb)" opacity={hover === null || hover === i ? 1 : .45} />
            </g>
          );
        })}
      </svg>
      <div className={e.chartAxis}><span>{day(data[0]!.d)}</span><span>{day(data[data.length - 1]!.d)}</span></div>
    </figure>
  );
}

function List({ title, rows, empty }: { title: string; rows: { k: string; label: string; sub?: string; n: number }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <section className={e.statList} aria-label={title}>
      <h3>{title}</h3>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.k}>
              <i style={{ transform: `scaleX(${r.n / max})` }} aria-hidden="true" />
              <span><b>{r.label}</b>{r.sub && r.sub !== r.label ? <small>{r.sub}</small> : null}</span>
              <em>{r.n.toLocaleString('fr-FR')}</em>
            </li>
          ))}
        </ul>
      ) : <p className={kit.hint}>{empty ?? 'Rien sur cette période.'}</p>}
    </section>
  );
}
