import { ButtonLink } from '@/components/ui/Button';
import { SadCloud } from '@/components/ui/SadCloud';

// A page that does not exist: the sad cloud, and the way home
export default function NotFound() {
  return (
    <SadCloud full title="Cette page n’existe pas" action={<ButtonLink href="https://jehre.com/" variant="ink" icon="home">Retour à l’accueil</ButtonLink>}>
      Le lien est peut-être ancien, ou mal recopié.
    </SadCloud>
  );
}
