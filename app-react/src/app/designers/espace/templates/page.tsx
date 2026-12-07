'use client';

import { PageHead } from '@/components/admin/AdminShell';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Notice } from '@/components/ui/Notice';
import { useDesignerSpace } from '../DesignerContext';
import { TemplateCards } from '../TemplateCards';
import { useTemplates } from '../useTemplates';

/** jehre.com/designers/espace/templates/ — all her templates, each in its own card. */
export default function MyTemplates() {
  const { designer } = useDesignerSpace();
  const { list, error, reload } = useTemplates(designer.id);
  return (
    <>
      <PageHead title="Mes templates" sub="Envoyez-les quand le test passe : Jehre les valide." />
      {error ? <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={reload}>Réessayer</Button>}>Vos templates n’ont pas pu s’afficher.</Notice>
        : !list ? <CloudLoader /> : <TemplateCards list={list} onChange={reload} />}
    </>
  );
}
