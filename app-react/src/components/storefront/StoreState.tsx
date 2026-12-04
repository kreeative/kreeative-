'use client';

import { Cloud } from './parts';

/* « Boutique introuvable » and « Connexion impossible », as the current site's b.js says them. */
// b.js's texts keep plain spaces
const fr = (s: string): string => s;

export function StoreState({ kind, slug }: { kind: 'notfound' | 'network'; slug: string }) {
  if (kind === 'network') {
    return (
      <div className="jb-state" role="alert"><Cloud cls="jb-cloud" /><h1 className="jb-title" tabIndex={-1}>Connexion impossible</h1>
        <p>{fr('Nous n’avons pas pu charger la boutique. Vérifiez votre connexion internet, puis réessayez.')}</p>
        <div className="jb-actions"><button className="jb-btn jb-btn--primary" type="button" id="jb-retry" onClick={() => window.location.reload()}>Réessayer</button></div></div>
    );
  }
  const asked = slug ? String(slug).toLowerCase() + '.store.jehre.com' : '';
  return (
    <div className="jb-state"><Cloud cls="jb-cloud" /><h1 className="jb-title" tabIndex={-1}>Boutique introuvable</h1>
      <p>{asked && <>{fr('Aucune boutique en ligne à l’adresse ')}<span className="jb-code">{asked}</span>. </>}{fr('Vérifiez l’adresse, ou demandez le bon lien à la boutique : elle n’est peut-être pas encore publiée.')}</p>
      <div className="jb-actions"><a className="jb-btn jb-btn--primary" href="https://jehre.com/">Créer ma boutique avec Jehre</a></div></div>
  );
}
