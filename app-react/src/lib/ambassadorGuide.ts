/* Le guide des ambassadeurs (onglet « Guide » de /parrain/) : ce qu'est Jehre, les 3 options, ce que la commerçante
   gagne, comment trouver des clientes, les questions des clientes et l'agent qui répond aux autres.
   Les prix viennent de models.ts et billing.ts ; les réponses sont celles que Jehre donne déjà à ses clientes.
   Même contenu que la consigne de l'agent (supabase/functions/parrain-agent, KNOWLEDGE) : à changer ensemble. */
import { CUSTOM_FROM, INSTALL_EXTRA, INSTALL_PRICE, INSTALL_PRODUCTS, MODELS } from './models';
import { PLANS } from './billing';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase';

export const CONTACT_EMAIL = 'contact@jehre.com';
const F = (n: number) => `${n.toLocaleString('fr-FR').replace(/\s/g, ' ')} F`;
const fromPrice = Math.min(...MODELS.map((m) => m.price));
const plan = PLANS[0]!;

export const ABOUT = [
  'Jehre donne aux commerçantes leur **boutique en ligne** ou leur **site de réservation**.',
  'Elles le font et le gèrent **depuis leur téléphone**, sans savoir coder.',
  'Leurs clientes paient par **Wave, Orange Money, MTN, Moov ou carte**. L’argent arrive directement sur leur numéro.',
];

export interface GuideOption { n: number; title: string; price: string; who: string; text: string; tone: 'lilac' | 'blue' | 'mint' }
export const OPTIONS: GuideOption[] = [
  { n: 1, tone: 'lilac', title: 'Le modèle prêt à remplir', price: `dès ${F(fromPrice)}`, who: 'Pour celle qui veut commencer vite et pas cher.',
    text: 'Le design est déjà fait. Elle ajoute elle-même ses photos, ses produits et ses prix depuis son téléphone.' },
  { n: 2, tone: 'blue', title: 'Installé par l’équipe', price: `modèle + ${F(INSTALL_PRICE)}`, who: 'Pour celle qui n’a pas le temps.',
    text: `Elle envoie ses photos et ses prix, l’équipe Jehre met tout en ligne. Jusqu’à ${INSTALL_PRODUCTS} produits, puis ${F(INSTALL_EXTRA)} par produit en plus.` },
  { n: 3, tone: 'mint', title: 'Le site sur mesure', price: `dès ${F(CUSTOM_FROM)}`, who: 'Pour une marque qui veut un site unique.',
    text: 'Un design créé pour elle, à l’image de sa marque. Aussi pour un restaurant, une artiste ou un projet spécial. Prix sur devis.' },
];
export const AFTER = `Ensuite, l’abonnement commence à **${F(plan.month)} par mois**, et le **1er mois est offert** avec un modèle.`;

export const MODEL_LIST = MODELS.map((m) => ({ name: m.name, kind: m.kind, price: F(m.price), href: `https://jehre.com/modeles/${m.slug}/` }));

export const GAINS: { icon: 'bag' | 'wallet' | 'chat' | 'truck' | 'phone' | 'discount'; title: string; text: string }[] = [
  { icon: 'bag', title: 'Elle vend même quand elle dort', text: 'Sa boutique est ouverte jour et nuit. Plus besoin de tout répéter en message.' },
  { icon: 'wallet', title: 'Elle est payée tout de suite', text: 'Wave, Orange Money, MTN, Moov ou carte. Jehre ne garde pas son argent.' },
  { icon: 'chat', title: 'Ses clientes lui écrivent sur WhatsApp', text: 'Un bouton WhatsApp sur son site, et les commandes arrivent sur son téléphone.' },
  { icon: 'truck', title: 'La livraison est calculée', text: 'Ses prix par commune à Abidjan, et pour les autres villes.' },
  { icon: 'phone', title: 'Tout se gère au téléphone', text: 'Produits, prix, commandes, couleurs : sans ordinateur, sans coder.' },
  { icon: 'discount', title: '−10 % avec ton lien', text: 'Sur son modèle, pendant 30 jours après son inscription.' },
];

export const WHERE = [
  'Les vendeuses sur **Instagram, TikTok ou WhatsApp** qui vendent en message, sans site.',
  'Les **salons** : cils, ongles, coiffure, qui prennent les rendez-vous à la main.',
  'Ton entourage : une amie, une cousine, une voisine qui a un petit commerce.',
];
export const STEPS = [
  'Choisis **5 personnes** que tu connais déjà.',
  'Envoie-leur le message ci-dessous, avec ton lien.',
  'Relance celles qui se sont inscrites sans acheter : tu les vois dans **Filleuls**.',
];
export const pitch = (link: string) =>
  `Bonjour ! J’ai vu votre page, vos produits sont top. Avec Jehre, vous pouvez avoir votre boutique en ligne en quelques minutes, depuis votre téléphone. Vos clientes paient par Wave ou Orange Money. Et vous avez −10 % avec mon lien : ${link}`;

export interface GuideQuestion { q: string; a: string }
export const QUESTIONS: GuideQuestion[] = [
  { q: 'Combien ça coûte ?', a: `Le site se paie une seule fois : à partir de ${F(fromPrice)} pour un modèle. Ensuite, l’abonnement commence à ${F(plan.month)} par mois, et le 1er mois est offert.` },
  { q: 'Il y a un abonnement ?', a: `Oui, à partir de ${F(plan.month)} par mois. Le 1er mois est offert avec un modèle. Elle peut mettre en pause ou arrêter en un clic.` },
  { q: 'J’ai vu 25 000 F, c’est encore possible ?', a: `C’était une offre de lancement, elle est terminée. Le site est maintenant à partir de ${F(fromPrice)}. Avec ton lien, elle a −10 %.` },
  { q: 'Comment mes clientes vont payer ?', a: 'Par Wave, Orange Money, MTN MoMo, Moov ou carte bancaire. L’argent arrive directement sur son numéro : Jehre ne le garde pas.' },
  { q: 'Je n’ai pas de photos, je fais comment ?', a: 'L’option 2 : elle envoie ce qu’elle a, l’équipe Jehre installe tout. Kelly peut aussi la conseiller.' },
  { q: 'Je ne sais pas utiliser un ordinateur.', a: 'Pas besoin : tout se fait depuis le téléphone. Et avec l’option 2, l’équipe installe tout pour elle.' },
  { q: 'Je ne suis pas à Abidjan, ça marche ?', a: 'Oui, tout marche depuis n’importe quelle ville : Wave, Orange Money et MTN marchent partout en Côte d’Ivoire, et tout se fait en ligne.' },
  { q: 'Qui livre ?', a: 'C’est elle ou son livreur. Elle ajoute ses communes et les autres villes, chacune avec ses frais, qui s’ajoutent tout seuls à la commande. Le retrait en boutique est aussi possible.' },
  { q: 'Pour l’installation, je dois me déplacer ?', a: 'Non. Tout se fait en ligne : elle paie par mobile money, et l’équipe Jehre installe sa boutique à distance.' },
  { q: 'Il y a un code promo ?', a: 'La seule réduction, c’est −10 % sur son modèle avec ton lien, pendant 30 jours après son inscription.' },
  { q: 'Elle habite en Europe ou en Amérique.', a: `Hors de l’Afrique de l’Ouest et du Centre, le prix est en dollars canadiens : par exemple ${(MODELS[0]!.cad / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} $ CA pour un modèle à ${F(MODELS[0]!.price)}. Tout le reste est pareil.` },
  { q: 'Je peux changer les couleurs ?', a: 'Oui, les couleurs et les polices du modèle se changent. Pour un design unique, c’est le site sur mesure.' },
  { q: 'Je prends des rendez-vous, pas des commandes.', a: 'Il y a des modèles de réservation (cils, ongles, salons) : ses clientes choisissent le jour et l’heure, et paient un acompte.' },
  { q: 'Je vends des bijoux (ou autre chose).', a: 'Les modèles SÈVE ou SOYEUSE vont très bien : les couleurs se changent. Pour quelque chose de très différent, le site sur mesure.' },
  { q: 'Je veux un devis pour un site sur mesure.', a: `C’est Kelly qui fait le devis elle-même. La cliente écrit à ${CONTACT_EMAIL}.` },
];

/* ---------------------------------------------------------------- l'agent Jehre */
export type AgentAnswer = { ok: true; answer: string; sure: boolean; left: number } | { ok: false; code: 'disabled' | 'login' | 'rate' | 'busy' | 'error' };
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
  if (j?.ok && typeof j.answer === 'string') return { ok: true, answer: j.answer, sure: j.sure === true, left: Number(j.left ?? 0) };
  const code = String(j?.code ?? 'error');
  return { ok: false, code: (['disabled', 'login', 'rate', 'busy'].includes(code) ? code : 'error') as 'disabled' | 'login' | 'rate' | 'busy' | 'error' };
}
