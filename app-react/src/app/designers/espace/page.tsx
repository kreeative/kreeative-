'use client';

import Link from 'next/link';
import { PageHead } from '@/components/admin/AdminShell';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Icon } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { money } from '@/lib/format';
import { designerHref } from '@/lib/gallery';
import { useDesignerSpace } from './DesignerContext';
import { TemplateCards } from './TemplateCards';
import { useTemplates } from './useTemplates';
import admin from '../../admin/admin.module.css';
import home from '../../admin/home.module.css';
import own from './espace.module.css';

/** jehre.com/designers/espace/ — her home: her sales on top (as the sellers' home), then her templates. */
export default function DesignerHome() {
  const { designer } = useDesignerSpace();
  const { list, error, reload } = useTemplates(designer.id);
  // the gallery sells nothing yet: sales and earnings stay at 0 until it opens
  const sales = 0, earned = 0;
  const live = list?.filter((t) => t.status === 'valide').length ?? 0;
  const waiting = list?.filter((t) => t.status === 'en_attente').length ?? 0;
  return (
    <>
      <PageHead title={`Bonjour, ${designer.public_name}`} sub="70 % de chaque vente vous revient." action={<div className={own.acts}>{designer.handle ? <ButtonLink variant="secondary" href={designerHref(designer.handle)} icon="eye">Voir ma page publique</ButtonLink> : null}<ButtonLink href="/designers/espace/template/" icon="plus">Nouveau template</ButtonLink></div>} />
      {designer.status === 'suspendu' ? <Notice tone="error">Votre espace est suspendu. Écrivez à contact@jehre.com.</Notice> : null}
      <h2 className={home.section}>Vos ventes</h2>
      <dl className={admin.kpis} aria-label="Vos ventes" aria-busy={list === null || undefined}>
        <div><span className={home.chip} data-tone="green" aria-hidden="true"><Icon name="wallet" size={22} /></span><dt>Ventes</dt><dd>{sales}</dd><small>templates vendus</small></div>
        <div><span className={home.chip} data-tone="violet" aria-hidden="true"><Icon name="chart" size={22} /></span><dt>Gains</dt><dd>{money(earned)}</dd><small>vos 70 %</small></div>
        <div><span className={home.chip} data-tone="blue" aria-hidden="true"><Icon name="check" size={22} /></span><dt>Templates en ligne</dt><dd>{live}</dd><small>validés par Jehre</small></div>
        <div><span className={home.chip} data-tone="orange" aria-hidden="true"><Icon name="refresh" size={22} /></span><dt>En attente</dt><dd>{waiting}</dd><small>de validation</small></div>
      </dl>
      <h2 className={home.section}>Mes templates {list?.length ? <Link href="/designers/espace/templates/" className={admin.muted}>Tout voir</Link> : null}</h2>
      {error ? <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={reload}>Réessayer</Button>}>Vos templates n’ont pas pu s’afficher.</Notice>
        : !list ? <CloudLoader /> : <TemplateCards list={list} onChange={reload} />}
    </>
  );
}
