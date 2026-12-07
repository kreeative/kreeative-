'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { TestProgress, TestReport, TestStage, useModelTest } from './useModelTest';
import styles from '../designers.module.css';

/** The test page of a model: its address, then the test (./useModelTest.tsx, shared with the designer's space). */
export function Tester() {
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState('');
  const test = useModelTest();

  async function run(e?: FormEvent) {
    e?.preventDefault();
    setBad('');
    if (!(await test.run(url))) setBad('Collez l’adresse https:// de la page d’accueil de votre modèle.');
  }

  return (
    <div className={styles.test}>
      <section className={styles.side}>
        <h1>Tester un modèle</h1>
        <p>Collez l’adresse de votre modèle en ligne. Jehre l’essaie avec une boutique de 16 produits, sur ordinateur et sur téléphone.</p>
        <form className={styles.form} onSubmit={run}>
          <Field label="Adresse du modèle" type="url" inputMode="url" placeholder="https://mon-modele.netlify.app/" value={url} onChange={(e) => setUrl(e.target.value)} error={bad || undefined} disabled={test.busy} />
          <Button type="submit" busy={test.busy} iconEnd="arrow">Tester</Button>
          <button type="button" className={styles.try} disabled={test.busy} onClick={() => setUrl('https://jehre.com/connect/depart/')}>Essayer avec <b>le modèle de départ</b></button>
        </form>
        <TestProgress steps={test.steps} />
        <TestReport checks={test.checks} />
      </section>
      <TestStage test={test} />
    </div>
  );
}
