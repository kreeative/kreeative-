/* L'aide du tableau de bord (/admin/aide/) : les questions que posent les vendeuses, et leurs réponses.
   Un seul fichier, à compléter : une question = un id (le lien direct /admin/aide/#<id>), son thème, 2 à 4 étapes
   courtes, une vraie capture (public/aide/<id>.webp, faite par tests/help-shots.mjs) et un bouton vers le bon écran.
   Chaque étape décrit ce que fait l'appli aujourd'hui : rien d'annoncé, rien de promis.
   La recherche est locale (sans IA) : accents, pluriels, petites fautes et synonymes ne gênent pas. */

export type HelpTheme = 'boutique' | 'produits' | 'commandes' | 'rdv' | 'editeur' | 'marque' | 'domaine' | 'abonnement' | 'compte' | 'parrainage';

export const HELP_THEMES: { id: HelpTheme; title: string }[] = [
  { id: 'boutique', title: 'Ma boutique et mon site' },
  { id: 'produits', title: 'Produits' },
  { id: 'commandes', title: 'Commandes et paiements' },
  { id: 'rdv', title: 'Rendez-vous' },
  { id: 'editeur', title: 'Couleurs et textes (éditeur)' },
  { id: 'marque', title: 'Nom et logo' },
  { id: 'domaine', title: 'Domaine' },
  { id: 'abonnement', title: 'Abonnement et facturation' },
  { id: 'compte', title: 'Compte et sécurité' },
  { id: 'parrainage', title: 'Parrainage' },
];

export interface HelpItem {
  /** le lien direct : /admin/aide/#<id> */
  id: string;
  theme: HelpTheme;
  /** la question, comme une vendeuse la pose */
  q: string;
  /** d'autres façons de la dire (cherchées aussi, jamais affichées) */
  also?: string[];
  /** 2 à 4 étapes courtes */
  steps: string[];
  /** la capture de l'écran concerné (public/aide/) et ce qu'elle montre */
  shot: string;
  alt: string;
  /** le bouton qui mène au bon écran */
  action: { label: string; href: string };
}

/** Le contact de Jehre quand l'aide ne suffit pas. `whatsapp` : le numéro de Jehre, chiffres seuls avec l'indicatif
 *  (aucun n'est encore écrit dans le code : tant qu'il est vide, le bouton écrit par e-mail). */
export const JEHRE_CONTACT = { whatsapp: '', email: 'bonjour@jehre.com' };
export function contactLink(question = ''): { label: string; href: string; whatsapp: boolean } {
  const text = question.trim() ? `Bonjour Jehre, j’ai une question : ${question.trim()}` : 'Bonjour Jehre, j’ai une question.';
  if (JEHRE_CONTACT.whatsapp) return { label: 'Écrire à Jehre sur WhatsApp', href: `https://wa.me/${JEHRE_CONTACT.whatsapp}?text=${encodeURIComponent(text)}`, whatsapp: true };
  return { label: 'Écrire à Jehre', href: `mailto:${JEHRE_CONTACT.email}?subject=${encodeURIComponent('Question')}&body=${encodeURIComponent(text)}`, whatsapp: false };
}

const shot = (id: string) => `/aide/${id}.webp`;

export const HELP: HelpItem[] = [
  /* ------------------------------------------------------------ Ma boutique et mon site */
  { id: 'publier', theme: 'boutique', q: 'Comment mettre mon site en ligne ?', also: ['publier mon site', 'mes changements ne s’affichent pas', 'brouillon', 'enregistrer'],
    steps: ['Ouvrez l’éditeur.', 'Faites vos changements.', 'Touchez « Publier » en haut : votre site est en ligne.', '« Enregistrer » garde un brouillon, sans le mettre en ligne.'],
    shot: shot('publier'), alt: 'Le haut de l’éditeur : Enregistrer et Publier', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'pas-en-ligne', theme: 'boutique', q: 'Mes clientes ne voient pas ma boutique', also: ['pas en ligne', 'site invisible', 'boutique cachée', 'hors ligne'],
    steps: ['Tant qu’elle n’est pas publiée, elle reste cachée.', 'Ouvrez l’éditeur et touchez « Publier ».', 'Mois offert terminé ? Choisissez une formule dans Abonnement.'],
    shot: shot('pas-en-ligne'), alt: 'L’accueil : « Votre boutique n’est pas encore en ligne »', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'partager-lien', theme: 'boutique', q: 'Comment partager le lien de ma boutique ?', also: ['adresse de ma boutique', 'url', 'envoyer mon site', 'lien du site'],
    steps: ['Votre adresse gratuite est dans Nom de domaine, « Votre adresse ».', 'Sur ordinateur : Accueil, puis « Partager » copie le lien.', 'Collez-le sur WhatsApp, Instagram ou TikTok.'],
    shot: shot('partager-lien'), alt: 'Votre adresse gratuite, dans Nom de domaine', action: { label: 'Ouvrir Nom de domaine', href: '/admin/domaine/' } },
  { id: 'changer-modele', theme: 'boutique', q: 'Comment changer de modèle ?', also: ['changer de thème', 'autre design', 'autre site'],
    steps: ['Ouvrez Modèles.', 'Un modèle déjà acheté : « Utiliser ». Vos textes et photos sont gardés pour chacun.', 'Un autre : « Choisir », payé une seule fois.'],
    shot: shot('changer-modele'), alt: 'La page Modèles', action: { label: 'Ouvrir Modèles', href: '/admin/modeles/' } },
  { id: 'whatsapp', theme: 'boutique', q: 'Changer le numéro WhatsApp de ma boutique', also: ['numéro de téléphone', 'contact', 'mes coordonnées', 'ville'],
    steps: ['Ouvrez Paramètres.', 'Changez « Numéro WhatsApp », avec l’indicatif (+225…).', 'Touchez « Enregistrer ».'],
    shot: shot('whatsapp'), alt: 'Le numéro WhatsApp, dans Paramètres', action: { label: 'Ouvrir Paramètres', href: '/admin/parametres/' } },
  { id: 'installation', theme: 'boutique', q: 'L’équipe peut-elle installer ma boutique ?', also: ['installation', 'faire mon site', 'mettre mes produits pour moi'],
    steps: ['Ouvrez Modèles et choisissez un modèle.', 'Touchez « Remplir le formulaire » : 10 produits et 2 séries de corrections compris.', 'Lisez, signez, payez. Puis envoyez vos photos et vos textes.'],
    shot: shot('installation'), alt: 'Le formulaire d’installation', action: { label: 'Ouvrir Modèles', href: '/admin/modeles/' } },

  /* ------------------------------------------------------------ Produits */
  { id: 'ajouter-produit', theme: 'produits', q: 'Comment ajouter un produit ?', also: ['nouvel article', 'mettre un produit', 'créer un produit'],
    steps: ['Ouvrez Produits.', 'Touchez « Ajouter un produit ».', 'Photos, nom, prix, catégorie.', 'Touchez « Ajouter le produit ».'],
    shot: shot('ajouter-produit'), alt: 'Le formulaire « Nouveau produit »', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'modifier-produit', theme: 'produits', q: 'Changer le nom, le prix ou la description d’un produit', also: ['modifier un produit', 'changer le prix', 'étiquette', 'nouveau', 'promo', 'meilleure vente'],
    steps: ['Ouvrez Produits et touchez le produit.', 'Changez ce que vous voulez : nom, prix, description, étiquette.', 'Touchez « Enregistrer » : c’est en ligne tout de suite.'],
    shot: shot('modifier-produit'), alt: 'Le formulaire « Modifier le produit »', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'photos-produit', theme: 'produits', q: 'Ajouter ou changer les photos d’un produit', also: ['image du produit', 'photo principale', 'retirer une photo'],
    steps: ['Produits : touchez le produit.', 'Photos, « Ajouter » : 8 photos au plus.', 'La première est la principale. La flèche en fait la principale, la croix la retire.', 'Touchez « Enregistrer ».'],
    shot: shot('photos-produit'), alt: 'Les photos d’un produit', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'supprimer-produit', theme: 'produits', q: 'Comment supprimer un produit ?', also: ['effacer un produit', 'retirer un produit', 'enlever un article'],
    steps: ['Produits : touchez le produit.', 'En bas, « Supprimer ce produit ».', 'Confirmez avec « Oui, supprimer ».'],
    shot: shot('supprimer-produit'), alt: 'Supprimer un produit', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'tailles', theme: 'produits', q: 'Ajouter des tailles ou des couleurs à un produit', also: ['taille', 'pointure', 'variante', 'option', 'déclinaison'],
    steps: ['Produits n’a pas encore de choix de tailles.', 'Écrivez-les dans la description : « Tailles : S, M, L ».', 'Ou créez un produit par couleur.'],
    shot: shot('tailles'), alt: 'La description d’un produit', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'categories', theme: 'produits', q: 'Comment ranger mes produits par catégorie ?', also: ['catégorie', 'collection', 'rayon', 'trier mes produits'],
    steps: ['Produits : touchez le produit.', 'Catégorie : choisissez-en une, ou « + Nouvelle ».', 'Dans l’éditeur, une section de produits peut afficher une catégorie.'],
    shot: shot('categories'), alt: 'Le choix de la catégorie d’un produit', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'page-produit', theme: 'produits', q: 'Je n’arrive pas à modifier la page produit', also: ['page du produit', 'ce n’est pas dans l’éditeur', 'fiche produit'],
    steps: ['La page d’un produit se remplit avec Produits : nom, prix, photos, description.', 'Changez-les dans Produits.', 'Couleurs, polices et boutons : Branding, pour tout le site.'],
    shot: shot('page-produit'), alt: 'Un produit dans Produits', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },
  { id: 'case-produit', theme: 'produits', q: 'Choisir quel produit s’affiche sur mon site', also: ['case', 'produit du modèle', 'produit d’exemple', 'mettre mes produits sur l’accueil'],
    steps: ['Ouvrez l’éditeur et touchez une case de produit.', 'Touchez « Produit » et choisissez le vôtre.', '« Supprimer » cache la case.', 'Touchez « Publier ».'],
    shot: shot('case-produit'), alt: 'Le choix du produit d’une case, dans l’éditeur', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'option-produits', theme: 'produits', q: 'Vendre aussi des produits sur mon site de rendez-vous', also: ['option produits', '25 000', '35 000', 'boutique et rendez-vous'],
    steps: ['25 000 F avec le modèle, 35 000 F plus tard.', 'Plus tard : Produits › « Activer », par carte, une seule fois.', 'Ajoutez ensuite vos produits.'],
    shot: shot('option-produits'), alt: 'L’option « Vendre aussi des produits »', action: { label: 'Ouvrir Produits', href: '/admin/produits/' } },

  /* ------------------------------------------------------------ Commandes et paiements */
  { id: 'recevoir-commande', theme: 'commandes', q: 'Comment je reçois une commande ?', also: ['nouvelle commande', 'achat', 'cliente a commandé', 'notification'],
    steps: ['Elle arrive dans Commandes, et par e-mail.', 'Touchez-la : la cliente, les articles, le total.', '« Écrire sur WhatsApp » pour la joindre.'],
    shot: shot('recevoir-commande'), alt: 'Une commande ouverte', action: { label: 'Ouvrir Commandes', href: '/admin/commandes/' } },
  { id: 'statut-commande', theme: 'commandes', q: 'Changer le statut d’une commande', also: ['commande livrée', 'annuler une commande', 'confirmer une commande', 'expédiée'],
    steps: ['Commandes : touchez la commande.', 'Statut : Confirmée, Préparée, Expédiée, Livrée ou Annulée.', 'C’est enregistré tout de suite.'],
    shot: shot('statut-commande'), alt: 'Le statut d’une commande', action: { label: 'Ouvrir Commandes', href: '/admin/commandes/' } },
  { id: 'paiement-recu', theme: 'commandes', q: 'Comment je reçois un paiement ?', also: ['l’argent de mes ventes', 'payer', 'encaisser', 'argent'],
    steps: ['Vos clientes vous paient directement. Jehre ne garde jamais votre argent.', 'Choisissez vos moyens dans Paiements.', 'Wave avec votre lien : la cliente paie à l’avance.'],
    shot: shot('paiement-recu'), alt: 'La page Paiements', action: { label: 'Ouvrir Paiements', href: '/admin/paiements/' } },
  { id: 'wave', theme: 'commandes', q: 'Comment activer Wave ?', also: ['lien marchand', 'pay.wave.com'],
    steps: ['Paiements : laissez Wave activé.', 'Mettez le numéro qui reçoit Wave.', 'Collez votre lien marchand (https://pay.wave.com/…).', 'Touchez « Enregistrer ».'],
    shot: shot('wave'), alt: 'Wave, dans Paiements', action: { label: 'Ouvrir Paiements', href: '/admin/paiements/' } },
  { id: 'mobile-money', theme: 'commandes', q: 'Orange Money, MTN MoMo, Moov ou paiement à la livraison', also: ['orange', 'mtn', 'momo', 'moov', 'mobile money', 'cash', 'espèces'],
    steps: ['Paiements : activez l’interrupteur.', 'Mettez le numéro qui reçoit l’argent (rien à la livraison).', 'Vous vérifiez chaque paiement vous-même, puis vous confirmez la commande.'],
    shot: shot('mobile-money'), alt: 'Les paiements mobiles, dans Paiements', action: { label: 'Ouvrir Paiements', href: '/admin/paiements/' } },
  { id: 'carte', theme: 'commandes', q: 'Accepter les cartes bancaires', also: ['stripe', 'visa', 'mastercard', 'carte bancaire'],
    steps: ['Paiements : touchez « Connecter Stripe ».', 'Choisissez votre pays, puis « Commencer ».', 'Stripe demande votre identité et votre compte bancaire.'],
    shot: shot('carte'), alt: 'Connecter Stripe', action: { label: 'Ouvrir Paiements', href: '/admin/paiements/' } },
  { id: 'livraison', theme: 'commandes', q: 'Mettre mes frais de livraison par commune', also: ['commune', 'zone', 'frais de port', 'retrait en boutique', 'livreur'],
    steps: ['Ouvrez Livraison.', '« Ajouter une zone » : la commune et ses frais.', 'Retrait en boutique : cochez et mettez l’adresse.', 'Touchez « Enregistrer ».'],
    shot: shot('livraison'), alt: 'Les zones de livraison', action: { label: 'Ouvrir Livraison', href: '/admin/livraison/' } },
  { id: 'code-promo', theme: 'commandes', q: 'Créer un code promo', also: ['réduction', 'remise', 'soldes', 'coupon'],
    steps: ['Ouvrez Codes promo.', 'Le code (ex. BIENVENUE10), un pourcentage ou un montant.', 'Touchez « Créer le code ». La cliente le tape en commandant.'],
    shot: shot('code-promo'), alt: 'Un nouveau code promo', action: { label: 'Ouvrir Codes promo', href: '/admin/promos/' } },
  { id: 'paniers', theme: 'commandes', q: 'Relancer une cliente qui n’a pas fini sa commande', also: ['panier abandonné', 'relance', 'commande pas finie'],
    steps: ['Ouvrez Paniers abandonnés.', 'Touchez « Relancer sur WhatsApp » : le message est prêt.', 'Commande reprise ? Touchez « Traité ».'],
    shot: shot('paniers'), alt: 'Un panier abandonné', action: { label: 'Ouvrir Paniers abandonnés', href: '/admin/paniers/' } },

  /* ------------------------------------------------------------ Rendez-vous */
  { id: 'prestations', theme: 'rdv', q: 'Ajouter une prestation', also: ['service', 'soin', 'forfait', 'tarif d’une prestation'],
    steps: ['Ouvrez Prestations.', 'Touchez « Ajouter une prestation ».', 'Son nom, sa durée, son prix.', 'Touchez « Ajouter la prestation ».'],
    shot: shot('prestations'), alt: 'Une nouvelle prestation', action: { label: 'Ouvrir Prestations', href: '/admin/prestations/' } },
  { id: 'confirmer-rdv', theme: 'rdv', q: 'Confirmer ou refuser une demande de rendez-vous', also: ['réservation', 'demande', 'rendez-vous en attente'],
    steps: ['Ouvrez Rendez-vous.', '« À confirmer » : touchez « Confirmer » ou « Refuser ».', 'Pour tout confirmer seule : « Horaires et règles ».'],
    shot: shot('confirmer-rdv'), alt: 'Une demande à confirmer', action: { label: 'Ouvrir Rendez-vous', href: '/admin/rendez-vous/' } },
  { id: 'horaires', theme: 'rdv', q: 'Changer mes horaires ou fermer un jour', also: ['ouverture', 'fermeture', 'pause', 'bloquer un créneau', 'congé'],
    steps: ['Rendez-vous : touchez « Horaires et règles ».', 'Changez vos horaires d’ouverture.', 'Un seul créneau à fermer : « Bloquer un créneau ».'],
    shot: shot('horaires'), alt: 'Les horaires d’ouverture', action: { label: 'Ouvrir les horaires', href: '/admin/rendez-vous/reglages/' } },

  /* ------------------------------------------------------------ Couleurs et textes (éditeur) */
  { id: 'couleurs', theme: 'editeur', q: 'Comment changer les couleurs de mon site ?', also: ['couleur', 'teinte', 'fond', 'couleur des boutons'],
    steps: ['Ouvrez Branding, carte « Couleurs ».', 'Boutons, fond, textes : touchez une couleur.', 'Touchez « Enregistrer ».', 'Un seul texte ou une section : dans l’éditeur, « Couleur ».'],
    shot: shot('couleurs'), alt: 'Les couleurs, dans Branding', action: { label: 'Ouvrir Branding', href: '/admin/branding/' } },
  { id: 'texte', theme: 'editeur', q: 'Changer le texte d’un titre ou d’un bouton', also: ['modifier un texte', 'titre', 'phrase', 'écrire', 'lien d’un bouton'],
    steps: ['Ouvrez l’éditeur et touchez le texte sur la page.', 'Touchez « Modifier » et écrivez.', 'Un bouton : choisissez aussi où il mène.', 'Touchez « Publier ».'],
    shot: shot('texte'), alt: 'Un titre choisi dans l’éditeur', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'taille-texte', theme: 'editeur', q: 'Agrandir ou réduire un texte', also: ['taille', 'plus gros', 'plus petit', 'grandeur', 'gras'],
    steps: ['Éditeur : touchez le texte.', 'Touchez « Taille », puis − ou +.', '« Remettre la taille du modèle » pour revenir.'],
    shot: shot('taille-texte'), alt: 'La taille d’un texte', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'police', theme: 'editeur', q: 'Changer la police d’écriture', also: ['police', 'écriture', 'font', 'lettres'],
    steps: ['Ouvrez Branding, carte « Polices ».', 'Choisissez celle des titres et celle des textes.', 'Touchez « Enregistrer ».'],
    shot: shot('police'), alt: 'Les polices, dans Branding', action: { label: 'Ouvrir Branding', href: '/admin/branding/' } },
  { id: 'masquer-section', theme: 'editeur', q: 'Masquer une section de mon site', also: ['cacher', 'enlever une partie', 'supprimer une section', 'remettre une section'],
    steps: ['Éditeur : touchez « Sections ».', 'Touchez l’œil de la section : elle est masquée.', 'Elle reste grisée dans la liste, pour la remettre.', 'Touchez « Publier ».'],
    shot: shot('masquer-section'), alt: 'Les sections, dans l’éditeur', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },
  { id: 'photo-site', theme: 'editeur', q: 'Changer une photo de mon site', also: ['image', 'bannière', 'photo d’accueil', 'recadrer'],
    steps: ['Éditeur : touchez la photo sur la page.', '« Remplacer », puis choisissez la vôtre.', '« Recadrer » pour ajuster.', 'Touchez « Publier ».'],
    shot: shot('photo-site'), alt: 'Une photo choisie dans l’éditeur', action: { label: 'Ouvrir l’éditeur', href: '/admin/editeur/' } },

  /* ------------------------------------------------------------ Nom et logo */
  { id: 'nom-modele', theme: 'marque', q: 'Mon nom ne s’affiche pas, le site montre le nom du modèle', also: ['nom de la boutique', 'nom du modèle', 'changer le nom'],
    steps: ['Paramètres : écrivez le « Nom de la boutique », puis « Enregistrer ».', 'Sur ordinateur, éditeur, section « En-tête » : choisissez « Votre nom ».', 'Touchez « Publier ».'],
    shot: shot('nom-modele'), alt: 'Le nom de la boutique, dans Paramètres', action: { label: 'Ouvrir Paramètres', href: '/admin/parametres/' } },
  { id: 'logo', theme: 'marque', q: 'Comment ajouter mon logo ?', also: ['logo', 'image de marque', 'marque'],
    steps: ['Ouvrez Branding, carte « Logo ».', 'Ajoutez votre logo, réglez sa hauteur.', 'Touchez « Enregistrer ».'],
    shot: shot('logo'), alt: 'Le logo, dans Branding', action: { label: 'Ouvrir Branding', href: '/admin/branding/' } },

  /* ------------------------------------------------------------ Domaine */
  { id: 'domaine-relier', theme: 'domaine', q: 'Relier mon propre nom de domaine', also: ['domaine', 'dns', 'mon adresse', '.com', 'godaddy'],
    steps: ['Nom de domaine : « J’ai déjà un nom de domaine », puis « Relier ».', 'Ajoutez les 2 lignes chez votre vendeur de domaine (DNS).', 'Touchez « Vérifier maintenant ». Cela peut prendre 24 h.'],
    shot: shot('domaine-relier'), alt: 'Relier un nom de domaine', action: { label: 'Ouvrir Nom de domaine', href: '/admin/domaine/' } },
  { id: 'domaine-acheter', theme: 'domaine', q: 'Acheter un nom de domaine', also: ['domaine', 'adresse', 'lien', '.com', '.shop'],
    steps: ['Nom de domaine : écrivez le nom voulu, puis « Chercher ».', 'Touchez « Acheter » : paiement par carte.', 'Il est relié à votre boutique tout seul.'],
    shot: shot('domaine-acheter'), alt: 'Chercher un nom de domaine', action: { label: 'Ouvrir Nom de domaine', href: '/admin/domaine/' } },

  /* ------------------------------------------------------------ Abonnement et facturation */
  { id: 'formule', theme: 'abonnement', q: 'Changer de formule', also: ['abonnement', 'forfait', 'plan', 'prix de l’abonnement'],
    steps: ['Ouvrez Abonnement.', 'Touchez « Choisir » sous la formule voulue.', 'Payez par carte : la formule s’active.'],
    shot: shot('formule'), alt: 'Les formules, dans Abonnement', action: { label: 'Ouvrir Abonnement', href: '/admin/abonnement/' } },
  { id: 'gerer-abonnement', theme: 'abonnement', q: 'Changer ma carte ou voir mes factures', also: ['facture', 'carte bancaire', 'arrêter l’abonnement', 'résilier'],
    steps: ['Ouvrez Abonnement.', 'Touchez « Gérer mon abonnement ».', 'Votre espace de paiement Stripe s’ouvre.'],
    shot: shot('gerer-abonnement'), alt: 'Gérer mon abonnement', action: { label: 'Ouvrir Abonnement', href: '/admin/abonnement/' } },
  { id: 'limite-commandes', theme: 'abonnement', q: 'J’ai atteint le nombre de commandes de ma formule', also: ['limite', 'trop de commandes', 'commandes du mois'],
    steps: ['Vos commandes continuent d’arriver.', 'Abonnement montre vos commandes du mois.', 'Pour plus de commandes, choisissez la formule au-dessus.'],
    shot: shot('limite-commandes'), alt: 'Les commandes du mois, dans Abonnement', action: { label: 'Ouvrir Abonnement', href: '/admin/abonnement/' } },

  /* ------------------------------------------------------------ Compte et sécurité */
  { id: 'mot-de-passe-oublie', theme: 'compte', q: 'J’ai oublié mon mot de passe', also: ['mot de passe perdu', 'réinitialiser', 'je ne peux pas me connecter', 'connexion'],
    steps: ['Page de connexion : touchez « Mot de passe ».', 'Sous le champ, touchez « Réinitialiser ».', 'Ouvrez le lien reçu par e-mail et choisissez le nouveau.', 'Ou entrez avec un code reçu par e-mail.'],
    shot: shot('mot-de-passe-oublie'), alt: 'Réinitialiser le mot de passe, à la connexion', action: { label: 'Ouvrir Mon compte', href: '/admin/mon-compte/' } },
  { id: 'changer-mot-de-passe', theme: 'compte', q: 'Changer mon mot de passe', also: ['nouveau mot de passe', 'sécurité'],
    steps: ['Ouvrez Mon compte.', 'Écrivez le nouveau mot de passe : 8 caractères, une majuscule, une minuscule, un chiffre, un symbole.', 'Touchez « Changer le mot de passe ».'],
    shot: shot('changer-mot-de-passe'), alt: 'Le mot de passe, dans Mon compte', action: { label: 'Ouvrir Mon compte', href: '/admin/mon-compte/' } },
  { id: 'double-verification', theme: 'compte', q: 'Activer la double vérification', also: ['double authentification', '2fa', 'code de sécurité', 'protéger mon compte'],
    steps: ['Mon compte : touchez l’interrupteur « Double vérification ».', 'Touchez « Recevoir le code ».', 'Entrez les 6 chiffres reçus par e-mail, puis « Valider ».'],
    shot: shot('double-verification'), alt: 'La double vérification, dans Mon compte', action: { label: 'Ouvrir Mon compte', href: '/admin/mon-compte/' } },
  { id: 'associes', theme: 'compte', q: 'Gérer ma boutique à plusieurs', also: ['associée', 'équipe', 'inviter', 'employée', 'partager mon compte'],
    steps: ['Ouvrez Associés.', 'Écrivez son adresse e-mail, puis « Inviter ».', 'Elle se connecte avec son propre e-mail.'],
    shot: shot('associes'), alt: 'Inviter une associée', action: { label: 'Ouvrir Associés', href: '/admin/equipe/' } },

  /* ------------------------------------------------------------ Parrainage */
  { id: 'parrainer', theme: 'parrainage', q: 'Comment parrainer une amie ?', also: ['parrainage', 'inviter une amie', 'lien de parrainage', 'crédit'],
    steps: ['Ouvrez Parrainage.', 'Touchez « Partager mon lien » ou « Copier ».', 'Votre amie a 10 % sur son modèle, vous 10 % en crédit Jehre.'],
    shot: shot('parrainer'), alt: 'Votre lien de parrainage', action: { label: 'Ouvrir Parrainage', href: '/admin/parrainage/' } },
];

/* ------------------------------------------------------------------------------------------------ la recherche */

/** Les mots qui se valent (écrits sans accent, au singulier). Le premier n'a pas de rôle particulier. */
export const SYNONYMS: string[][] = [
  ['couleur', 'teinte', 'colori', 'nuance'],
  ['produit', 'article', 'item'],
  ['prix', 'tarif', 'cout', 'montant'],
  ['logo', 'marque', 'nom', 'enseigne'],
  ['commande', 'achat', 'vente'],
  ['paiement', 'payer', 'paye', 'argent', 'encaisser'],
  ['mobile', 'money', 'momo', 'orange', 'om', 'mtn', 'moov'],
  ['domaine', 'adresse', 'lien', 'url', 'dns'],
  ['photo', 'image', 'visuel', 'banniere'],
  ['texte', 'ecrit', 'phrase', 'titre', 'mot'],
  ['taille', 'grandeur', 'agrandir', 'reduire', 'gros', 'petit'],
  ['supprimer', 'effacer', 'retirer', 'enlever'],
  ['masquer', 'cacher', 'invisible'],
  ['modifier', 'changer', 'mettre', 'jour', 'corriger'],
  ['ajouter', 'creer', 'nouveau', 'nouvelle', 'mettre'],
  ['publier', 'ligne', 'publication', 'visible'],
  ['livraison', 'livrer', 'livreur', 'commune', 'zone', 'expedition'],
  ['categorie', 'collection', 'rayon', 'ranger', 'trier'],
  ['abonnement', 'formule', 'forfait', 'plan', 'facture', 'facturation'],
  ['carte', 'stripe', 'visa', 'mastercard', 'bancaire'],
  ['mot', 'passe', 'motdepasse', 'password'],
  ['site', 'boutique', 'page', 'magasin'],
  ['police', 'ecriture', 'font'],
  ['promo', 'reduction', 'remise', 'solde', 'coupon'],
  ['rendez', 'rdv', 'reservation', 'reserver', 'creneau'],
  ['prestation', 'service', 'soin', 'forfait'],
  ['parrainage', 'parrainer', 'amie', 'inviter', 'invitation'],
  ['associe', 'equipe', 'collaboratrice', 'employee'],
  ['verification', 'authentification', '2fa', 'securite'],
  ['whatsapp', 'telephone', 'numero', 'contact'],
  ['modele', 'theme', 'design', 'template'],
  ['editeur', 'personnaliser'],
];

const STOP = new Set(('a au aux avec ce ces c ca cela comment d dans de des du elle en est et faire fait il j je l la le les leur lui m ma me mes mon n ne on ou par pas peut pour qu que quel quelle qui s sa se ses si son sur t ta te tes ton tu un une vos votre vous y est-ce '
  + 'comment pourquoi ou quand je veux voudrais aimerais arrive arriver peux faut dois svp stp bonjour merci aide moi').split(/\s+/));

/** Minuscules, sans accent ni ponctuation. */
export const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** Un mot au singulier, sans les terminaisons qui changent peu le sens. */
const stem = (w: string): string => {
  let x = w;
  if (x.length > 4 && /(aux)$/.test(x)) x = `${x.slice(0, -3)}al`;
  if (x.length > 3 && /[sx]$/.test(x)) x = x.slice(0, -1);
  if (x.length > 5 && /(er|ez|ee|es)$/.test(x)) x = x.slice(0, -2);
  else if (x.length > 4 && /e$/.test(x)) x = x.slice(0, -1);
  return x;
};
const words = (s: string): string[] => plain(s).split(' ').filter((w) => w && !STOP.has(w));

const GROUPS: string[][] = SYNONYMS.map((g) => [...new Set(g.map(stem))]);
/** Le mot et ses synonymes (racines). */
function expand(w: string): string[] {
  const s = stem(w), out = new Set([s]);
  for (const g of GROUPS) if (g.includes(s)) g.forEach((x) => out.add(x));
  return [...out];
}

/** Deux mots presque pareils : une faute de frappe (une lettre de trop, de moins, changée ou inversée). */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  const max = Math.min(a.length, b.length) >= 7 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0;
  if (!max || Math.abs(a.length - b.length) > max) return false;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[a.length]![b.length]! <= max;
}

interface Indexed { item: HelpItem; fields: { words: string[]; weight: number }[] }
const INDEX: Indexed[] = HELP.map((item) => ({
  item,
  fields: [
    { words: words(item.q).map(stem), weight: 4 },
    { words: words((item.also ?? []).join(' ')).map(stem), weight: 3 },
    { words: words(`${HELP_THEMES.find((t) => t.id === item.theme)?.title ?? ''} ${item.action.label}`).map(stem), weight: 1.5 },
    { words: words(item.steps.join(' ')).map(stem), weight: 1 },
  ],
}));

/** How well one word of her question matches one word of an answer: exact, a synonym, the start of a word, a typo. */
function match(w: string, alts: string[], target: string): number {
  if (target === alts[0]) return 1;
  if (alts.includes(target)) return 0.9;
  if (w.length >= 3 && target.length >= 4 && (target.startsWith(w) || (w.length >= 4 && w.startsWith(target)))) return 0.75;
  if (alts.some((a) => near(a, target))) return 0.7;
  return 0;
}

/** The answers to her question, the best first. Every meaningful word is looked for (with its synonyms); an answer must
 *  match at least half of them. */
export function searchHelp(query: string, list: HelpItem[] = HELP): HelpItem[] {
  const qs = [...new Set(words(query))];
  if (!qs.length) return [];
  const asked = qs.map((w) => ({ w: stem(w), alts: expand(w) }));
  const need = Math.max(1, Math.ceil(asked.length / 2));
  const ids = new Set(list.map((x) => x.id));
  const scored: { item: HelpItem; hits: number; score: number }[] = [];
  for (const { item, fields } of INDEX) {
    if (!ids.has(item.id)) continue;
    let hits = 0, score = 0;
    const covered = new Set<string>();
    for (const a of asked) {
      let best = 0, all = 0;
      for (const f of fields) { let top = 0; for (const t of f.words) { const m = match(a.w, a.alts, t) * f.weight; if (m > top) top = m; } all += top; if (top > best) best = top; }
      for (const t of fields[0]!.words) if (match(a.w, [a.w], t)) covered.add(t);      // her own word, not a synonym
      if (best > 0) { hits++; score += best + 0.25 * (all - best); }      // found in several places: a little more
    }
    // the question that is most about her words comes first (« couleurs » : the colours, before the sizes and colours)
    const q = fields[0]!.words;
    if (q.length) score += (2 * covered.size) / new Set(q).size;
    if (hits >= need) scored.push({ item, hits, score });
  }
  scored.sort((a, b) => b.hits - a.hits || b.score - a.score);
  // only what is close to the best: a word met once in a step of another answer does not make a list of twenty
  const top = scored[0];
  return scored.filter((x) => x.hits === top!.hits && x.score >= top!.score * 0.3).map((x) => x.item);
}

/* ------------------------------------------------------------------------------------- les questions de la page */

/** Les questions proposées dans l'aide du tableau de bord, selon la page où elle est (le début de l'adresse). */
const BY_PAGE: [RegExp, string[]][] = [
  [/^\/admin\/produits/, ['ajouter-produit', 'modifier-produit', 'photos-produit', 'categories']],
  [/^\/admin\/commandes/, ['recevoir-commande', 'statut-commande', 'paiement-recu', 'livraison']],
  [/^\/admin\/(editeur|le-site)/, ['couleurs', 'texte', 'police', 'photo-site']],
  [/^\/admin\/branding/, ['logo', 'nom-modele', 'couleurs', 'police']],
  [/^\/admin\/modeles/, ['changer-modele', 'installation', 'publier', 'couleurs']],
  [/^\/admin\/paiements/, ['wave', 'mobile-money', 'carte', 'paiement-recu']],
  [/^\/admin\/livraison/, ['livraison', 'recevoir-commande', 'statut-commande']],
  [/^\/admin\/promos/, ['code-promo', 'modifier-produit']],
  [/^\/admin\/paniers/, ['paniers', 'recevoir-commande']],
  [/^\/admin\/(rendez-vous|prestations)/, ['prestations', 'confirmer-rdv', 'horaires']],
  [/^\/admin\/domaine/, ['domaine-relier', 'domaine-acheter', 'partager-lien']],
  [/^\/admin\/abonnement/, ['formule', 'gerer-abonnement', 'limite-commandes']],
  [/^\/admin\/(mon-compte|equipe)/, ['changer-mot-de-passe', 'double-verification', 'associes', 'mot-de-passe-oublie']],
  [/^\/admin\/parrainage/, ['parrainer']],
  [/^\/admin\/parametres/, ['whatsapp', 'nom-modele', 'logo']],
];
const HOME = ['publier', 'ajouter-produit', 'partager-lien', 'recevoir-commande'];

/** Les 3 ou 4 questions de la page où elle est (l'accueil, ou une page sans questions à elle : les plus courantes). */
export function helpForPage(path: string): HelpItem[] {
  const ids = BY_PAGE.find(([re]) => re.test(path))?.[1] ?? HOME;
  const out = ids.map((id) => HELP.find((x) => x.id === id)).filter((x): x is HelpItem => !!x);
  for (const id of HOME) { if (out.length >= 3) break; const x = HELP.find((h) => h.id === id); if (x && !out.includes(x)) out.push(x); }
  return out.slice(0, 4);
}
