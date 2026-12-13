'use client';

import { createContext, useContext, useEffect, useState } from 'react';

/* English for the pages a visitor reaches from the English site (jehre.com with « EN »): the account page for now.
   The site keeps her choice in localStorage 'jeere-lang' (site.js); '?lang=en' works too. French is the default and
   the source: each English text is found by its French one, so a French text without English simply stays French. */

export type Lang = 'fr' | 'en';

export function readLang(): Lang {
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'en' || q === 'fr') return q;
    return localStorage.getItem('jeere-lang') === 'en' ? 'en' : 'fr';
  } catch { return 'fr'; }
}

/** Her language, read once the page is in the browser (the page is drawn in French first). */
export function useReadLang(): Lang {
  const [lang, setLang] = useState<Lang>('fr');
  useEffect(() => {
    const l = readLang();
    setLang(l);
    document.documentElement.lang = l;
  }, []);
  return lang;
}

export const LangContext = createContext<Lang>('fr');
export const useLang = (): Lang => useContext(LangContext);

const EN: Record<string, string> = {
  // the page
  'Jehre, retour au site': 'Jehre, back to the site',
  'Retour à Jehre': 'Back to Jehre',
  'Un instant…': 'One moment…',
  'Créer un compte': 'Create an account',
  'Connexion': 'Log in',
  'Étape': 'Step',
  'sur': 'of',
  'Créez votre compte': 'Create your account',
  'Votre boutique en ligne en quelques minutes.': 'Your online store in a few minutes.',
  'Rejoignez le parrainage': 'Join the referral program',
  'Gagnez de l’argent en invitant vos proches sur Jehre.': 'Earn money by inviting your friends to Jehre.',
  'Ouverture de votre espace…': 'Opening your space…',
  't’offre 10 % sur ton modèle': 'gives you 10% off your template',
  'Votre prénom': 'Your first name',
  'Adresse e-mail': 'Email address',
  'vous@exemple.com': 'you@example.com',
  'Vous recevrez un code pour la confirmer.': 'You’ll get a code to confirm it.',
  'Numéro WhatsApp': 'WhatsApp number',
  'Indicatif du pays': 'Country code',
  'Celui où vous recevez vos commandes. Vous pourrez l’ajouter plus tard.': 'Where you get your orders. You can add it later.',
  'J’ai lu et j’accepte la': 'I have read and accept Jehre’s',
  'politique de confidentialité': 'privacy policy',
  'et les': 'and',
  'conditions d’utilisation': 'terms of use',
  'de Jehre.': '(in French).',
  'Créer mon compte': 'Create my account',
  'Déjà un compte ?': 'Already have an account?',
  'Se connecter': 'Log in',
  'Code de parrainage': 'Your friend’s code',
  'Valider': 'Confirm',
  'Tu as un code de parrainage ?': 'Got a referral code?',
  'Connectez-vous': 'Log in',
  'Recevez un code par e-mail pour entrer.': 'Get a code by email to log in.',
  'Mot de passe': 'Password',
  'E-mail envoyé.': 'Email sent.',
  'Mot de passe oublié ?': 'Forgot your password?',
  'Réinitialiser': 'Reset',
  'Aucun compte avec cette adresse': 'No account with this address',
  'Vérifiez l’adresse, ou créez votre compte : c’est gratuit.': 'Check the address, or create your account: it’s free.',
  'Recevoir mon code': 'Get my code',
  'Recevoir un code': 'Get a code',
  'Pas encore de compte ?': 'No account yet?',
  'Retour': 'Back',
  'Changer d’adresse': 'Change address',
  'Double vérification': 'Two-step check',
  'Confirmez votre e-mail': 'Confirm your email',
  'Entrez le code': 'Enter the code',
  'Mot de passe correct. Entrez le code reçu par e-mail à ': 'Password correct. Enter the code sent by email to ',
  'Dernière étape : le code envoyé à ': 'Last step: the code sent to ',
  'Code envoyé à ': 'Code sent to ',
  'Code reçu par e-mail': 'Code received by email',
  'Renvoyer dans': 'Resend in',
  'Renvoyer le code': 'Resend the code',
  'Créez votre mot de passe': 'Create your password',
  'Il protège votre compte.': 'It protects your account.',
  'Enregistrer': 'Save',
  'Se déconnecter': 'Log out',
  'Le nom de votre boutique': 'Your store’s name',
  'Modifiable à tout moment.': 'You can change it anytime.',
  'Nom de la boutique': 'Store name',
  'Votre adresse gratuite': 'Your free address',
  'Je ne veux pas de boutique': 'I don’t want a store',
  'Compte créé': 'Account created',
  'Bienvenue': 'Welcome',
  'Comment voulez-vous commencer ?': 'How do you want to start?',
  'Choisir un modèle': 'Choose a template',
  'Installer Jehre': 'Install Jehre',
  'Une icône sur votre écran d’accueil, avec une notification à chaque commande.': 'An icon on your home screen, with a notification for every order.',
  'Des boutiques déjà dessinées. Changez les textes et les photos.': 'Stores already designed. Change the texts and photos.',
  'Aller au tableau de bord': 'Go to the dashboard',
  'Commandes, produits, paiements, livraison et réglages.': 'Orders, products, payments, delivery and settings.',
  'Ouverture de votre tableau de bord…': 'Opening your dashboard…',
  'Jehre pour les vendeurs': 'Jehre for sellers',
  'Tout votre commerce, au même endroit.': 'Your whole business, in one place.',
  'Une boutique en ligne, les commandes WhatsApp, le paiement mobile money et la livraison par commune. Depuis votre téléphone.':
    'An online store, WhatsApp orders, mobile money payments and delivery by area. From your phone.',
  'Un modèle de designer, payé une seule fois': 'A designer template, paid once',
  'Jehre ne garde jamais votre argent': 'Jehre never holds your money',
  'Une vraie personne vous répond sur WhatsApp, en français': 'A real person answers you on WhatsApp',
  '© 2026 Jehre™. Tous droits réservés.': '© 2026 Jehre™. All rights reserved.',
  'Créez votre compte pour choisir le modèle': 'Create your account to choose the template',
  'Connectez-vous pour choisir le modèle': 'Log in to choose the template',
  // the fields
  'facultatif': 'optional',
  'Solide': 'Strong',
  'Presque': 'Almost',
  'Trop faible': 'Too weak',
  'Masquer le mot de passe': 'Hide password',
  'Afficher le mot de passe': 'Show password',
  'Votre mot de passe doit avoir': 'Your password needs',
  ' : fait': ': done',
  ' : à faire': ': to do',
  '8 caractères': '8 characters',
  'Une majuscule': 'A capital letter',
  'Une minuscule': 'A small letter',
  'Un chiffre': 'A number',
  'Un symbole': 'A symbol',
  // the messages
  'Il manque encore un critère.': 'One rule is still missing.',
  'Vérifiez votre e-mail : recevez un code.': 'Check your email: get a code.',
  'Entrez le code.': 'Enter the code.',
  'Vérifiez votre connexion, puis réessayez.': 'Check your connection, then try again.',
  'Code introuvable': 'Code not found',
  'Indiquez votre prénom.': 'Enter your first name.',
  'Indiquez une adresse e-mail valide, comme vous@exemple.com.': 'Enter a valid email address, like you@example.com.',
  'Ce numéro ne semble pas complet. Vous pouvez aussi laisser ce champ vide.': 'This number looks incomplete. You can also leave it empty.',
  'Choisissez votre mot de passe.': 'Choose your password.',
  'Cochez la case pour continuer.': 'Tick the box to continue.',
  'Entrez les 6 chiffres du code.': 'Enter the 6 digits of the code.',
  'Votre code est bon, mais votre compte n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.':
    'Your code is right, but your account couldn’t open. Check your connection, then try again.',
  'Entrez une adresse e-mail valide.': 'Enter a valid email address.',
  'Entrez votre mot de passe.': 'Enter your password.',
  'Votre mot de passe est bon, mais votre compte n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.':
    'Your password is right, but your account couldn’t open. Check your connection, then try again.',
  'Donnez un nom à votre boutique. Vous pourrez le changer plus tard.': 'Give your store a name. You can change it later.',
  'Le nom n’a pas pu être enregistré. Vérifiez votre connexion, puis réessayez.': 'The name couldn’t be saved. Check your connection, then try again.',
  'Aucun compte avec cette adresse.': 'No account with this address.',
  'Trop de demandes en peu de temps. Patientez une minute, puis réessayez.': 'Too many requests. Wait a minute, then try again.',
  'Adresse ou mot de passe incorrect.': 'Wrong address or password.',
  'Ce mot de passe est trop simple. Mettez au moins 8 caractères, avec des lettres et des chiffres.':
    'This password is too simple. Use at least 8 characters, with letters and numbers.',
  'C’est déjà votre mot de passe.': 'That’s already your password.',
  'Pour changer de mot de passe, déconnectez-vous puis reconnectez-vous avec un code.': 'To change your password, log out, then log back in with a code.',
  'Ce code n’est pas le bon, ou il a expiré. Vérifiez-le ou demandez-en un nouveau.': 'This code is wrong or has expired. Check it or ask for a new one.',
  'Cette adresse e-mail ne semble pas valide.': 'This email address doesn’t look valid.',
  'Pas de connexion avec Jehre. Vérifiez votre connexion Internet, puis réessayez.': 'Can’t reach Jehre. Check your Internet connection, then try again.',
  'Quelque chose n’a pas marché. Réessayez dans un instant.': 'Something went wrong. Try again in a moment.',
  // the launch offer (launch.ts)
  'À l’achat d’un modèle.': 'When you buy a template.',
  'Inscris-toi vite avant que les places finissent': 'Sign up fast before the spots run out',
};

/** The text in her language: its English when there is one, else the French. */
export function tr(fr: string, lang: Lang): string {
  if (lang === 'fr') return fr;
  return EN[fr] ?? enLaunch(fr) ?? fr;
}

/** The launch offer's texts carry numbers: translated by their shape. */
function enLaunch(raw: string): string | null {
  const fr = raw.replace(/[\u00a0\u202f]/g, ' ');
  if (fr === 'Ton 1er mois offert d’Essentiel avec ton modèle.') return 'Your 1st month of Essentiel free with your template.';
  let m = /^Ton (\d+) mois offerts d’Essentiel avec ton modèle\.$/.exec(fr);
  if (m) return `${m[1]} months of Essentiel free with your template.`;
  m = /^Gagne plus de 10 000 F : (\d+) mois de pack Essentiel offerts\.$/.exec(fr);
  if (m) return `Save over 10,000 F: ${m[1]} months of the Essentiel pack free.`;
  m = /^Pour les (\d+) premières\. Ensuite, 1er mois offert\.$/.exec(fr);
  if (m) return `For the first ${m[1]}. After that, 1st month free.`;
  m = /^Plus que (\d+) places?$/.exec(fr);
  if (m) return `Only ${m[1]} spot${m[1] === '1' ? '' : 's'} left`;
  return null;
}

/** For a component inside a page in her language. */
export function useTr(): (fr: string) => string {
  const lang = useLang();
  return (fr: string) => tr(fr, lang);
}
