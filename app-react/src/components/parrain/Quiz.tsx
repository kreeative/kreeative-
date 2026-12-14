'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Frame } from './Frame';
import { ALL_COUNTRIES, HEARD, OCCUPATIONS, saveQuiz, type Heard, type Occupation } from '@/lib/ambassadorQuiz';
import styles from './quiz.module.css';

/* The ambassadors' little quiz: one question a screen, big choices to touch; a touch goes on to the next question.
   The age and the country are typed (the country suggests itself as he types); « Autre » asks to write. The answers are saved together at the end. */

const QUESTIONS = ['Tu fais quoi dans la vie ?', 'Tu as quel âge ?', 'Tu vis où ?', 'Comment tu as connu Jehre ?'];
const fold = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').trim();

export function Quiz({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState(0);
  const [occupation, setOccupation] = useState<Occupation | ''>('');
  const [occupationOther, setOccupationOther] = useState('');
  const [ageText, setAgeText] = useState('');
  const [country, setCountry] = useState('');
  const [heard, setHeard] = useState<Heard | ''>('');
  const [heardOther, setHeardOther] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const age = Number(ageText);
  const ageOk = /^\d{1,2}$/.test(ageText) && age >= 10 && age <= 99;

  const go = (n: number) => { setError(''); setQ(n); };
  // what he typed; a country of the list written his way (« cote d'ivoire ») takes the list's spelling
  function nextCountry() {
    const v = country.trim();
    if (v.length < 2) { setError('Ton pays.'); return; }
    const same = ALL_COUNTRIES.find((c) => fold(c) === fold(v));
    if (same) setCountry(same);
    go(3);
  }
  async function finish(h: Heard, ho: string) {
    if (!occupation) { go(0); return; }
    setBusy(true); setError('');
    const r = await saveQuiz({ occupation, occupationOther, age, country, heard: h, heardOther: ho });
    setBusy(false);
    if (r.ok) onDone(); else setError(r.message);
  }

  const chip = (key: string, label: string, on: boolean, pick: () => void) => (
    <button key={key} type="button" className={styles.chip} data-on={on || undefined} aria-pressed={on} onClick={pick} disabled={busy}>{label}</button>
  );
  const matches = country.trim() ? ALL_COUNTRIES.filter((c) => fold(c).includes(fold(country))).slice(0, 6) : [];

  return (
    <div className={styles.quiz} key={q}>
      <div className={styles.head}>
        {q > 0 ? <button type="button" className={styles.back} onClick={() => go(q - 1)} aria-label="Question précédente" disabled={busy}><Icon name="back" size={18} /></button> : null}
        <small className={styles.count}>Question {q + 1} sur 4</small>
      </div>
      <h3 className={styles.title}>{QUESTIONS[q]}</h3>

      {q === 0 ? (
        <>
          <div className={styles.chips}>
            {OCCUPATIONS.map(([k, label]) => chip(k, label, occupation === k, () => { setOccupation(k); setError(''); if (k !== 'autre') setQ(1); }))}
          </div>
          {occupation === 'autre' ? (
            <>
              <Field label="Ce que tu fais" value={occupationOther} maxLength={60} autoFocus onChange={(e) => { setOccupationOther(e.target.value); setError(''); }} />
              <Button variant="ink" block iconEnd="arrow" onClick={() => (occupationOther.trim().length < 2 ? setError('Écris ce que tu fais.') : go(1))}>Continuer</Button>
            </>
          ) : null}
        </>
      ) : q === 1 ? (
        <>
          <Field label="Ton âge" inputMode="numeric" autoFocus placeholder="21" maxLength={2} value={ageText} unit="ans"
            onChange={(e) => { setAgeText(e.target.value.replace(/\D/g, '').slice(0, 2)); setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && ageOk) go(2); }} />
          {ageOk && age < 18 ? <p className={styles.note}>Pour retirer tes gains, tu auras besoin du PayPal d’un parent.</p> : null}
          <Button variant="ink" block iconEnd="arrow" onClick={() => (ageOk ? go(2) : setError('Ton âge, en chiffres.'))}>Continuer</Button>
        </>
      ) : q === 2 ? (
        <>
          <Field label="Ton pays" value={country} maxLength={60} autoFocus autoComplete="country-name" placeholder="Côte d’Ivoire"
            onChange={(e) => { setCountry(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') nextCountry(); }} />
          {matches.length && !(matches.length === 1 && matches[0] === country) ? (
            <div className={styles.chips}>{matches.map((c) => chip(c, c, false, () => { setCountry(c); go(3); }))}</div>
          ) : null}
          <Button variant="ink" block iconEnd="arrow" onClick={nextCountry}>Continuer</Button>
        </>
      ) : (
        <>
          <div className={styles.chips}>
            {HEARD.map(([k, label]) => chip(k, label, heard === k, () => { setHeard(k); setError(''); if (k !== 'autre') void finish(k, ''); }))}
          </div>
          {heard === 'autre' ? (
            <>
              <Field label="Comment ?" value={heardOther} maxLength={60} autoFocus onChange={(e) => { setHeardOther(e.target.value); setError(''); }} />
              <Button variant="ink" block busy={busy} onClick={() => (heardOther.trim().length < 2 ? setError('Écris comment tu as connu Jehre.') : void finish('autre', heardOther))}>Terminer</Button>
            </>
          ) : busy ? <p className={styles.note}>Un instant…</p> : null}
        </>
      )}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
    </div>
  );
}

/** For an ambassador who was welcomed before the quiz existed: the quiz alone, once (closed, it comes back at his next visit). */
export function QuizSheet({ page, onClose, onDone }: { /** a page of its own, not a sheet */ page?: boolean; onClose: () => void; onDone: () => void }) {
  return (
    <Frame page={page} title="Fais-toi connaître" sub="4 questions, 10 secondes" onClose={onClose}>
      <Quiz onDone={onDone} />
      {page ? <Button variant="quiet" block onClick={onClose}>Plus tard</Button> : null}
    </Frame>
  );
}
