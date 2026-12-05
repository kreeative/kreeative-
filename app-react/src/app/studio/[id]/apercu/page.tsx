import { notFound } from 'next/navigation';
import { PreviewTab } from '@/components/studio/PreviewTab';

/* /studio/<id>/apercu/: the preview of a Studio site in a tab of its own (and on her phone, by its QR code). */
export default async function StudioPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <PreviewTab id={id.toLowerCase()} />;
}
