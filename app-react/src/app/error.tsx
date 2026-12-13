'use client';

import { Button, ButtonLink } from '@/components/ui/Button';
import { SadCloud } from '@/components/ui/SadCloud';

// A page that broke: the sad cloud, « Réessayer », and the way home
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <SadCloud full title="Oups, un souci" action={<><Button variant="ink" icon="refresh" onClick={() => reset()}>Réessayer</Button><ButtonLink variant="secondary" href="https://jehre.com/" icon="home">Accueil</ButtonLink></>}>
      Cette page n’a pas pu s’ouvrir. Réessaie dans un instant.
    </SadCloud>
  );
}
