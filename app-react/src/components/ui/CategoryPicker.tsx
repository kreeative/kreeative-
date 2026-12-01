'use client';

import { useState } from 'react';
import { Field } from './Field';
import styles from './CategoryPicker.module.css';

/** A category to choose: her categories as buttons, « Aucune », and « + Nouvelle » to type one. */
export function CategoryPicker({ value, categories, onChange, placeholder = 'Cils' }: { value: string; categories: string[]; onChange: (v: string) => void; placeholder?: string }) {
  const cats = Array.from(new Set(categories.map((c) => c.trim()).filter(Boolean)));
  const [newOne, setNewOne] = useState(!!value && !cats.includes(value));
  const typing = newOne || (!!value && !cats.includes(value));
  return (
    <div className={styles.pick}>
      <span className={styles.title} id="cat-pick">Catégorie <small>(facultatif)</small></span>
      <div className={styles.chips} role="group" aria-label="Catégorie">
        {cats.map((c) => <button key={c} type="button" aria-pressed={!typing && value === c} onClick={() => { setNewOne(false); onChange(c); }}>{c}</button>)}
        <button type="button" aria-pressed={!typing && !value} onClick={() => { setNewOne(false); onChange(''); }}>Aucune</button>
        <button type="button" aria-pressed={typing} onClick={() => { setNewOne(true); if (cats.includes(value)) onChange(''); }}>+ Nouvelle</button>
      </div>
      {typing ? <Field label="Nouvelle catégorie" maxLength={40} autoFocus={!value} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} /> : null}
    </div>
  );
}
