'use client';

import { AccountLink } from '@/components/atlas/AccountLink';
import { useState } from 'react';
import { HEARD, OCCUPATIONS, labelOf } from '@/lib/ambassadorQuiz';
import styles from './atlas.module.css';
import own from './quiz-stats.module.css';

/* Atlas › Parrainages: what the ambassadors answered at their welcome (what they do, age, country, how they heard of
   Jehre): a bar per answer with its share, then every answer, newest first. */
export interface AtlasQuiz { id: string; email: string; name: string; occupation: string; occupationOther?: string | null; age: number; country: string; heard: string; heardOther?: string | null; at: string }

const AGES: [string, (n: number) => boolean][] = [
  ['Moins de 18 ans', (n) => n < 18], ['18 à 24 ans', (n) => n >= 18 && n <= 24], ['25 à 34 ans', (n) => n >= 25 && n <= 34],
  ['35 à 44 ans', (n) => n >= 35 && n <= 44], ['45 ans et plus', (n) => n >= 45],
];
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

function Bars({ title, sub, items, total }: { title: string; sub?: string; items: [string, number][]; total: number }) {
  return (
    <div className={own.block}>
      <h3>{title}{sub ? <small>{sub}</small> : null}</h3>
      <ul className={own.bars}>
        {items.filter(([, n]) => n > 0).map(([label, n]) => (
          <li key={label}>
            <span className={own.label}>{label}</span>
            <span className={own.track}><i style={{ width: `${pct(n, total)}%` }} /></span>
            <b>{pct(n, total)} %</b><small>{n}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
function count(list: string[]): [string, number][] {
  const m = new Map<string, number>();
  list.forEach((v) => m.set(v, (m.get(v) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** The countries as typed: « senegal » and « Sénégal » are one (shown with the most frequent spelling). */
function countries(list: string[]): [string, number][] {
  const key = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'-]/g, ' ').replace(/\s+/g, ' ').trim();
  const groups = new Map<string, string[]>();
  list.forEach((v) => { const k = key(v); groups.set(k, [...(groups.get(k) ?? []), v.trim()]); });
  return [...groups.values()].map((g): [string, number] => [count(g)[0]![0], g.length]).sort((a, b) => b[1] - a[1]);
}

export function QuizStats({ list }: { list: AtlasQuiz[] }) {
  const [open, setOpen] = useState(false);
  const total = list.length;
  const ages = list.map((a) => a.age).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const median = ages.length ? ages[Math.floor((ages.length - 1) / 2)] : null;
  const occ = (a: AtlasQuiz) => a.occupation === 'autre' && a.occupationOther ? `Autre : ${a.occupationOther}` : labelOf(OCCUPATIONS, a.occupation) || a.occupation;
  const heard = (a: AtlasQuiz) => a.heard === 'autre' && a.heardOther ? `Autre : ${a.heardOther}` : labelOf(HEARD, a.heard) || a.heard;
  return (
    <section className={styles.card} aria-label="Le quiz des ambassadeurs">
      <h2>Le quiz des ambassadeurs <small>{total} réponse{total > 1 ? 's' : ''}</small></h2>
      {!total ? <p className={styles.muted}>Aucune réponse pour l’instant.</p> : (
        <>
          <div className={own.grid}>
            <Bars title="Ce qu’ils font" items={count(list.map((a) => labelOf(OCCUPATIONS, a.occupation) || a.occupation))} total={total} />
            <Bars title="Âge" sub={median !== null ? `âge médian : ${median} ans` : undefined} items={AGES.map(([label, f]) => [label, ages.filter(f).length])} total={total} />
            <Bars title="Pays" items={countries(list.map((a) => a.country))} total={total} />
            <Bars title="Comment ils ont connu Jehre" items={count(list.map((a) => labelOf(HEARD, a.heard) || a.heard))} total={total} />
          </div>
          <button type="button" className={own.more} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Masquer les réponses' : 'Voir chaque réponse'}</button>
          {open ? (
            <ul className={styles.rows}>
              {list.map((a) => (
                <li key={a.id} className={own.answer}>
                  <span className={styles.rowMain}><b>{a.name || a.email}</b><small><AccountLink id={a.id} email={a.email} /></small></span>
                  <span className={own.facts}>{occ(a)} · {a.age} ans · {a.country} · {heard(a)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}
