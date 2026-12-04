import { notFound } from 'next/navigation';
import { Editor } from '@/components/studio/Editor';

/* /studio/<id>/: the editor of one Studio site (computer only). */
export default async function StudioSitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <Editor id={id.toLowerCase()} />;
}
