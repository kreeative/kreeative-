/* Le guide des ambassadeurs (onglet « Guide » de /parrain/) : ce qu'est Jehre (comme Shopify), les 3 options, ce que
   le commerçant gagne, comment trouver des clients, leurs questions et l'agent qui répond aux autres.
   Les prix viennent de models.ts et billing.ts et s'affichent dans la monnaie de la personne qui lit (son pays, par
   zone.ts) : FCFA dans les pays du franc CFA, sinon dollars canadiens ou leur équivalent en $ US ou en €.
   Même contenu que la consigne de l'agent (supabase/functions/parrain-agent, KNOWLEDGE) : à changer ensemble. */
import { CUSTOM_FROM, CUSTOM_FROM_CAD, INSTALL_CAD, INSTALL_EXTRA, INSTALL_EXTRA_CAD, INSTALL_PRICE, INSTALL_PRODUCTS, MODELS, modelBySlug, modelDemo, modelThumb } from './models';
import { PLANS } from './billing';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';
import { zprice, type Zone } from './zone';

export const CONTACT_EMAIL = 'contact@jehre.com';
const cheapest = MODELS.reduce((a, m) => (m.price < a.price ? m : a), MODELS[0]!);
const plan = PLANS[0]!;

export interface GuideOption { n: number; title: string; price: string; who: string; text: string; tone: 'grey' | 'blue' | 'mint' }
/** A model as a card: its picture, its name, what it is for, its price and its demo. */
export interface ModelCard { slug: string; name: string; kind: string; price: string; href: string; thumb: string }
export interface GuideQuestion { q: string; a: string }
const card = (z: Zone, m: (typeof MODELS)[number]): ModelCard => ({ slug: m.slug, name: m.name, kind: m.kind, price: zprice(z, m.price, m.cad), href: modelDemo(m.slug), thumb: modelThumb(m.slug) });
/** The cards of the models the agent recommends (unknown names are left out). */
export const modelCards = (slugs: unknown, z: Zone): ModelCard[] =>
  (Array.isArray(slugs) ? slugs : []).map((s) => modelBySlug(String(s))).filter((m): m is (typeof MODELS)[number] => !!m).filter((m, i, a) => a.indexOf(m) === i).slice(0, 3).map((m) => card(z, m));

/** The guide's texts, with every price in the money of the one who reads it. */
export function guideTexts(z: Zone) {
  const P = (xof: number, cad: number) => zprice(z, xof, cad);
  const from = P(cheapest.price, cheapest.cad);
  const month = P(plan.month, plan.cad);
  const cfa = z.show === 'XOF';
  const ABOUT = [
    'Jehre, c’est **comme Shopify** : le commerçant a sa **boutique en ligne** (ou son **site de réservation**), à son nom, avec ses produits et ses prix.',
    'Il le crée et le gère **depuis son téléphone**, sans savoir coder.',
    'Ses clients commandent et paient en ligne, avec **le moyen de paiement intégré de son choix**. L’argent arrive directement chez lui.',
    'Ça marche pour les commerçants **de partout**, pas seulement en Côte d’Ivoire.',
  ];
  const OPTIONS: GuideOption[] = [
    { n: 1, tone: 'grey', title: 'Le modèle prêt à remplir', price: `dès ${from}`, who: 'Pour commencer vite et pas cher.',
      text: 'Le design est déjà fait. Le commerçant ajoute lui-même ses photos, ses produits et ses prix depuis son téléphone.' },
    { n: 2, tone: 'blue', title: 'Installé par l’équipe', price: `modèle + ${P(INSTALL_PRICE, INSTALL_CAD)}`, who: 'Pour qui n’a pas le temps.',
      text: `Il envoie ses photos et ses prix, l’équipe Jehre met tout en ligne. Jusqu’à ${INSTALL_PRODUCTS} produits, puis ${P(INSTALL_EXTRA, INSTALL_EXTRA_CAD)} par produit en plus.` },
    { n: 3, tone: 'mint', title: 'Le site sur mesure', price: `dès ${P(CUSTOM_FROM, CUSTOM_FROM_CAD)}`, who: 'Pour une marque qui veut un site unique.',
      text: 'Un design créé pour lui, à l’image de sa marque. Aussi pour un restaurant, un artiste ou un projet spécial. Prix sur devis.' },
  ];
  const AFTER = `Ensuite, l’abonnement commence à **${month} par mois**, et le **1er mois est offert** avec un modèle.`;
  const MODEL_LIST = MODELS.map((m) => card(z, m));
  const QUESTIONS: GuideQuestion[] = [
    { q: 'C’est quoi, en un mot ?', a: 'C’est comme Shopify : sa propre boutique en ligne, avec le moyen de paiement intégré de son choix, et qui se gère depuis le téléphone.' },
    { q: 'Combien ça coûte ?', a: `Le site se paie une seule fois : à partir de ${from} pour un modèle. Ensuite, l’abonnement commence à ${month} par mois, et le 1er mois est offert.` },
    { q: 'Il y a un abonnement ?', a: `Oui, à partir de ${month} par mois. Le 1er mois est offert avec un modèle. Il peut mettre en pause ou arrêter en un clic.` },
    { q: 'J’ai vu 25 000 F, c’est encore possible ?', a: `C’était une offre de lancement, elle est terminée. Le site est maintenant à partir de ${from}. Avec ton lien, il a −10 %.` },
    { q: 'Comment mes clients vont payer ?', a: 'Avec le moyen de paiement intégré de son choix, directement sur sa boutique. L’argent arrive directement chez lui : Jehre ne le garde pas.' },
    { q: 'Je n’ai pas de photos, je fais comment ?', a: `L’option 2 : il envoie ce qu’il a, l’équipe Jehre installe tout. Pour un conseil sur ses photos, il écrit à ${CONTACT_EMAIL}.` },
    { q: 'Je ne sais pas utiliser un ordinateur.', a: 'Pas besoin : tout se fait depuis le téléphone. Et avec l’option 2, l’équipe installe tout pour lui.' },
    { q: 'Je ne suis pas à Abidjan, ça marche ?', a: 'Oui, tout marche depuis n’importe quelle ville et n’importe quel pays : tout se fait en ligne.' },
    { q: 'Qui livre ?', a: 'C’est lui ou son livreur. Il ajoute ses zones de livraison, chacune avec ses frais, qui s’ajoutent tout seuls à la commande. Le retrait en boutique est aussi possible.' },
    { q: 'Pour l’installation, je dois me déplacer ?', a: 'Non. Tout se fait en ligne : il paie en ligne, et l’équipe Jehre installe sa boutique à distance.' },
    { q: 'Il y a un code promo ?', a: 'La seule réduction, c’est −10 % sur son modèle avec ton lien, pendant 30 jours après son inscription.' },
    cfa
      ? { q: 'J’habite en Europe ou en Amérique.', a: `Ça marche aussi. Hors des pays du franc CFA, il paie par carte, et les prix s’affichent dans sa monnaie (par exemple ${money2(cheapest.cad)} pour un modèle à ${from}).` }
      : { q: 'Les prix sont dans quelle monnaie ?', a: 'Dans la monnaie de son pays. Dans les pays du franc CFA, ils sont en FCFA et se paient aussi par mobile money. Ailleurs, il paie par carte.' },
    { q: 'Je peux changer les couleurs ?', a: 'Oui, les couleurs et les polices du modèle se changent. Pour un design unique, c’est le site sur mesure.' },
    { q: 'Je prends des rendez-vous, pas des commandes.', a: 'Il y a des modèles de réservation (cils, ongles, salons) : ses clients choisissent le jour et l’heure, et paient un acompte.' },
    { q: 'Je vends des bijoux (ou autre chose).', a: 'Les modèles SÈVE ou SOYEUSE vont très bien : les couleurs se changent. Pour quelque chose de très différent, le site sur mesure.' },
    { q: 'Je veux un devis pour un site sur mesure.', a: `Ça dépend de son projet : le prix part de ${P(CUSTOM_FROM, CUSTOM_FROM_CAD)}. Pour le devis, il écrit à ${CONTACT_EMAIL}.` },
  ];
  return { ABOUT, OPTIONS, AFTER, MODEL_LIST, QUESTIONS };
}
const money2 = (cad: number) => `${(cad / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} $ CA`;

export const GAINS: { icon: 'bag' | 'wallet' | 'chat' | 'truck' | 'phone' | 'discount'; title: string; text: string }[] = [
  { icon: 'bag', title: 'Il vend même la nuit', text: 'Sa boutique est ouverte jour et nuit. Plus besoin de tout répéter en message.' },
  { icon: 'wallet', title: 'Il est payé tout de suite', text: 'Avec le moyen de paiement intégré de son choix. Jehre ne garde pas son argent.' },
  { icon: 'chat', title: 'Ses clients lui écrivent sur WhatsApp', text: 'Un bouton WhatsApp sur son site, et les commandes arrivent sur son téléphone.' },
  { icon: 'truck', title: 'La livraison est calculée', text: 'Ses frais par quartier, par ville ou par pays.' },
  { icon: 'phone', title: 'Tout se gère au téléphone', text: 'Produits, prix, commandes, couleurs : sans ordinateur, sans coder.' },
  { icon: 'discount', title: '−10 % avec ton lien', text: 'Sur son modèle, pendant 30 jours après son inscription.' },
];

export const WHERE = [
  'Les commerçants sur **Instagram, TikTok ou WhatsApp** qui vendent en message, sans site.',
  'Les **salons** : cils, ongles, coiffure, barbiers, qui prennent les rendez-vous à la main.',
  'Ton entourage : un ami, une cousine, un voisin qui a un petit commerce.',
];
export const STEPS = [
  'Choisis **5 personnes** que tu connais déjà.',
  'Envoie-leur le message ci-dessous, avec ton lien.',
  'Relance ceux qui se sont inscrits sans acheter : tu les vois dans **Filleuls**.',
];
export const pitch = (link: string) =>
  `Bonjour ! J’ai vu votre page, vos produits sont top. Avec Jehre, c’est comme Shopify : vous avez votre boutique en ligne en quelques minutes, depuis votre téléphone, et vos clients paient avec le moyen de paiement intégré de votre choix. Et vous avez −10 % avec mon lien : ${link}`;

/** What to say when you don't know: it's normal, and the team answers. */
export const UNSURE = `Ça dépend de son projet. Le mieux : il écrit à ${CONTACT_EMAIL}. Tu peux lui dire « je vérifie et je reviens vers vous ».`;

/* ---------------------------------------------------------------- l'agent Jehre */
export type AgentAnswer = { ok: true; answer: string; sure: boolean; left: number; models: ModelCard[] } | { ok: false; code: 'disabled' | 'login' | 'rate' | 'busy' | 'error' };
export interface AgentTurn { role: 'user' | 'assistant'; text: string }

async function call(body: Record<string, unknown>, withSession: boolean): Promise<Record<string, unknown> | null> {
  try {
    const token = withSession ? (await supabase().auth.getSession()).data.session?.access_token : undefined;
    const r = await fetch(`${SUPABASE_URL}/functions/v1/parrain-agent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
    });
    return (await r.json().catch(() => null)) as Record<string, unknown> | null;
  } catch { return null; }
}
/** Is the agent switched on (its key added)? null: could not tell. */
export async function agentEnabled(): Promise<boolean | null> {
  const j = await call({ action: 'ping' }, false);
  return j?.ok ? j.enabled === true : null;
}
export async function askAgent(question: string, history: AgentTurn[], z: Zone): Promise<AgentAnswer> {
  const j = await call({ action: 'ask', question, history: history.slice(-6), money: z.show }, true);
  if (j?.ok && typeof j.answer === 'string') return { ok: true, answer: j.answer, sure: j.sure === true, left: Number(j.left ?? 0), models: modelCards(j.models, z) };
  const code = String(j?.code ?? 'error');
  return { ok: false, code: (['disabled', 'login', 'rate', 'busy'].includes(code) ? code : 'error') as 'disabled' | 'login' | 'rate' | 'busy' | 'error' };
}
