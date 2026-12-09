import type { Metadata } from 'next';
import { Gallery } from './Gallery';

export const metadata: Metadata = {
  title: 'Templates de sites pour votre boutique',
  description: 'Les templates de Jehre : des sites prêts pour votre boutique en ligne, dessinés par des designers.',
};

export default function GalleryPage() {
  return <Gallery />;
}
