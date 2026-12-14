/* Le guide des ambassadeurs (onglet « Guide » de /parrain/) : ce qu'est Jehre, les 3 options, ce que le commerçant
   gagne, comment trouver des clients, leurs questions et l'agent qui répond aux autres.
   Les prix viennent de models.ts et billing.ts ; les réponses sont celles que Jehre donne déjà à ses clients.
   Même contenu que la consigne de l'agent (supabase/functions/parrain-agent, KNOWLEDGE) : à changer ensemble. */
import { CUSTOM_FROM, INSTALL_EXTRA, INSTALL_PRICE, INSTALL_PRODUCTS, MODELS, modelBySlug, modelDemo, modelThumb } from './models';
import { PLANS } from './billing';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

export const CONTACT_EMAIL = 'contact@jehre.com';
const F = (n: number) => `${n.toLocaleString('fr-FR').replace(/\s/g, ' ')} F`;
const fromPrice = Math.min(...MODELS.map((m) => m.price));
const plan = PLANS[0]!;

export const ABOUT = [
  'Jehre donne aux commerçants leur **boutique en ligne** ou leur **site de réservation**.',
  'Ils le font et le gèrent **depuis leur téléphone**, sans savoir coder.',
  'Leurs clients paient par **Wave, Orange Money, MTN, Moov ou carte**. L’argent arrive directement sur leur numéro.',
];

export interface GuideOption { n: number; title: string; price: string; who: string; text: string; tone: 'lilac' | 'blue' | 'mint' }
export const OPTIONS: GuideOption[] = [
  { n: 1, tone: 'lilac', title: 'Le modèle prêt à remplir', price: `dès ${F(fromPrice)}`, who: 'Pour commencer vite et pas cher.',
    text: 'Le design est déjà fait. Le commerçant ajoute lui-même ses photos, ses produits et ses prix depuis son téléphone.' },
  { n: 2, tone: 'blue', title: 'Installé par l’équipe', price: `modèle + ${F(INSTALL_PRICE)}`, who: 'Pour qui n’a pas le temps.',
    text: `Il envoie ses photos et ses prix, l’équipe Jehre met tout en ligne. Jusqu’à ${INSTALL_PRODUCTS} produits, puis ${F(INSTALL_EXTRA)} par produit en plus.` },
  { n: 3, tone: 'mint', title: 'Le site sur mesure', price: `dès ${F(CUSTOM_FROM)}`, who: 'Pour une marque qui veut un site unique.',
    text: 'Un design créé pour lui, à l’image de sa marque. Aussi pour un restaurant, un artiste ou un projet spécial. Prix sur devis.' },
];
export const AFTER = `Ensuite, l’abonnement commence à **${F(plan.month)} par mois**, et le **1er mois est offert** avec un modèle.`;

/** A model as a card: its picture, its name, what it is for, its price and its demo. */
export interface ModelCard { slug: string; name: string; kind: string; price: string; href: string; thumb: string }
const card = (m: (typeof MODELS)[number]): ModelCard => ({ slug: m.slug, name: m.name, kind: m.kind, price: F(m.price), href: modelDemo(m.slug), thumb: modelThumb(m.slug) });
export const MODEL_LIST: ModelCard[] = MODELS.map(card);
/** The cards of the models the agent recommends (unknown names are left out). */
export const modelCards = (slugs: unknown): ModelCard[] =>
  (Array.isArray(slugs) ? slugs : []).map((s) => modelBySlug(String(s))).filter((m): m is (typeof MODELS)[number] => !!m).filter((m, i, a) => a.indexOf(m) === i).slice(0, 3).map(card);

export const GAINS: { icon: 'bag' | 'wallet' | 'chat' | 'truck' | 'phone' | 'discount'; title: string; text: string }[] = [
  { icon: 'bag', title: 'Il vend même la nuit', text: 'Sa boutique est ouverte jour et nuit. Plus besoin de tout répéter en message.' },
  { icon: 'wallet', title: 'Il est payé tout de suite', text: 'Wave, Orange Money, MTN, Moov ou carte. Jehre ne garde pas son argent.' },
  { icon: 'chat', title: 'Ses clients lui écrivent sur WhatsApp', text: 'Un bouton WhatsApp sur son site, et les commandes arrivent sur son téléphone.' },
  { icon: 'truck', title: 'La livraison est calculée', text: 'Ses prix par commune à Abidjan, et pour les autres villes.' },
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
  `Bonjour ! J’ai vu votre page, vos produits sont top. Avec Jehre, vous pouvez avoir votre boutique en ligne en quelques minutes, depuis votre téléphone. Vos clients paient par Wave ou Orange Money. Et vous avez −10 % avec mon lien : ${link}`;

/** What to say when you don't know: it's normal, and the team answers. */
export const UNSURE = `Ça dépend de son projet. Le mieux : il écrit à ${CONTACT_EMAIL}. Tu peux lui dire « je vérifie et je reviens vers vous ».`;

export interface GuideQuestion { q: string; a: string }
export const QUESTIONS: GuideQuestion[] = [
  { q: 'Combien ça coûte ?', a: `Le site se paie une seule fois : à partir de ${F(fromPrice)} pour un modèle. Ensuite, l’abonnement commence à ${F(plan.month)} par mois, et le 1er mois est offert.` },
  { q: 'Il y a un abonnement ?', a: `Oui, à partir de ${F(plan.month)} par mois. Le 1er mois est offert avec un modèle. Il peut mettre en pause ou arrêter en un clic.` },
  { q: 'J’ai vu 25 000 F, c’est encore possible ?', a: `C’était une offre de lancement, elle est terminée. Le site est maintenant à partir de ${F(fromPrice)}. Avec ton lien, il a −10 %.` },
  { q: 'Comment mes clients vont payer ?', a: 'Par Wave, Orange Money, MTN MoMo, Moov ou carte bancaire. L’argent arrive directement sur son numéro : Jehre ne le garde pas.' },
  { q: 'Je n’ai pas de photos, je fais comment ?', a: `L’option 2 : il envoie ce qu’il a, l’équipe Jehre installe tout. Pour un conseil sur ses photos, il écrit à ${CONTACT_EMAIL}.` },
  { q: 'Je ne sais pas utiliser un ordinateur.', a: 'Pas besoin : tout se fait depuis le téléphone. Et avec l’option 2, l’équipe installe tout pour lui.' },
  { q: 'Je ne suis pas à Abidjan, ça marche ?', a: 'Oui, tout marche depuis n’importe quelle ville : Wave, Orange Money et MTN marchent partout en Côte d’Ivoire, et tout se fait en ligne.' },
  { q: 'Qui livre ?', a: 'C’est lui ou son livreur. Il ajoute ses communes et les autres villes, chacune avec ses frais, qui s’ajoutent toutes seules à la commande. Le retrait en boutique est aussi possible.' },
  { q: 'Pour l’installation, je dois me déplacer ?', a: 'Non. Tout se fait en ligne : il paie par mobile money, et l’équipe Jehre installe sa boutique à distance.' },
  { q: 'Il y a un code promo ?', a: 'La seule réduction, c’est −10 % sur son modèle avec ton lien, pendant 30 jours après son inscription.' },
  { q: 'J’habite en Europe ou en Amérique.', a: `Hors de l’Afrique de l’Ouest et du Centre, le prix est en dollars canadiens : par exemple ${(MODELS[0]!.cad / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} $ CA pour un modèle à ${F(MODELS[0]!.price)}. Tout le reste est pareil.` },
  { q: 'Je peux changer les couleurs ?', a: 'Oui, les couleurs et les polices du modèle se changent. Pour un design unique, c’est le site sur mesure.' },
  { q: 'Je prends des rendez-vous, pas des commandes.', a: 'Il y a des modèles de réservation (cils, ongles, salons) : ses clients choisissent le jour et l’heure, et paient un acompte.' },
  { q: 'Je vends des bijoux (ou autre chose).', a: 'Les modèles SÈVE ou SOYEUSE vont très bien : les couleurs se changent. Pour quelque chose de très différent, le site sur mesure.' },
  { q: 'Je veux un devis pour un site sur mesure.', a: `Ça dépend de son projet : le prix part de ${F(CUSTOM_FROM)}. Pour le devis, il écrit à ${CONTACT_EMAIL}.` },
];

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
export async function askAgent(question: string, history: AgentTurn[]): Promise<AgentAnswer> {
  const j = await call({ action: 'ask', question, history: history.slice(-6) }, true);
  if (j?.ok && typeof j.answer === 'string') return { ok: true, answer: j.answer, sure: j.sure === true, left: Number(j.left ?? 0), models: modelCards(j.models) };
  const code = String(j?.code ?? 'error');
  return { ok: false, code: (['disabled', 'login', 'rate', 'busy'].includes(code) ? code : 'error') as 'disabled' | 'login' | 'rate' | 'busy' | 'error' };
}
