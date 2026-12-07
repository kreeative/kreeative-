import type { Metadata } from 'next';
import { Top } from '../../Top';
import { TemplateForm } from './TemplateForm';
import styles from '../../designers.module.css';

export const metadata: Metadata = { title: 'Mon template', robots: { index: false, follow: false } };

/** jehre.com/designers/espace/template/ (new) or …/template/?id=<template> (open one). */
export default function TemplatePage() {
  return (
    <main className={styles.page}>
      <Top on="espace" />
      <TemplateForm />
    </main>
  );
}
