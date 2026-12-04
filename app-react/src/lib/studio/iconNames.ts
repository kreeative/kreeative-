/* Jehre Studio — the icons offered for a page (the app's Iconly set, components/ui/icons.ts), with French words to
   find them. The cloud is the Jehre logo, never offered. */

import { ICONS, type IconName } from '../../components/ui/icons';

const WORDS: Partial<Record<IconName, string>> = {
  arrow: 'flèche droite suivant', back: 'flèche gauche retour', check: 'coche valider oui', info: 'information', alert: 'attention alerte',
  lock: 'cadenas sécurité', shield: 'bouclier protection garantie', template: 'modèle page', sparkle: 'étoile brillant nouveau magie',
  dashboard: 'tableau de bord', store: 'boutique magasin', edit: 'crayon modifier', mail: 'courriel e-mail lettre', logout: 'sortie',
  refresh: 'actualiser recommencer', home: 'maison accueil', receipt: 'reçu facture ticket', tag: 'étiquette prix promo', users: 'personnes clientes équipe',
  wallet: 'portefeuille argent paiement', truck: 'camion livraison', gear: 'réglages paramètres', search: 'loupe chercher', external: 'lien externe ouvrir',
  close: 'croix fermer', chevron: 'chevron suivant', down: 'chevron bas', plus: 'plus ajouter', trash: 'poubelle supprimer', eye: 'œil voir',
  image: 'photo image', menu: 'menu', bag: 'sac panier achat', user: 'personne profil compte', call: 'téléphone appel whatsapp', pin: 'lieu adresse carte',
  copy: 'copier', expand: 'agrandir', shrink: 'réduire', desktop: 'ordinateur écran', phone: 'téléphone mobile', undo: 'annuler', redo: 'rétablir',
  eyeOff: 'masquer', grip: 'poignée', chart: 'graphique statistiques', layers: 'calques couches', pages: 'pages', brush: 'pinceau peinture',
  text: 'texte', textSize: 'taille du texte', bold: 'gras', alignText: 'aligner', drop: 'goutte couleur', crop: 'recadrer', link: 'lien chaîne',
  up: 'haut', downArrow: 'flèche bas', minus: 'moins trait', help: 'aide question', more: 'plus points', upload: 'envoyer', globe: 'monde internet site',
  cursor: 'curseur clic', hand: 'main', frame: 'cadre', square: 'carré', stackRows: 'lignes', gridCells: 'grille', type: 'texte lettre', tablet: 'tablette',
  unlock: 'ouvert', alignLeft: 'gauche', alignCenter: 'centre', alignRight: 'droite', arrowRight: 'flèche droite', arrowDown: 'flèche bas',
};
export const PAGE_ICONS: IconName[] = (Object.keys(ICONS) as IconName[]).filter((n) => n !== 'cloud');
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const iconLabel = (n: IconName): string => (WORDS[n] ?? n).split(' ')[0]!;
export function searchIcons(q: string): IconName[] {
  const w = norm(q.trim());
  if (!w) return PAGE_ICONS;
  return PAGE_ICONS.filter((n) => norm(`${n} ${WORDS[n] ?? ''}`).includes(w));
}
