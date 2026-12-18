// Jehre — Edge Function `parrain-agent` : « Pose la question de ton client », dans l'onglet Guide de /parrain/.
// Un ambassadeur écrit la question qu'un commerçant lui a posée ; l'agent Jehre lui dit quoi répondre, avec ce que
// Jehre a déjà validé (ci-dessous, KNOWLEDGE) et rien d'autre, et les modèles qu'il conseille (models : la page les
// montre en cartes, avec leur image et leur démo). Quand il n'est pas sûr, il le dit (sure: false) et la page propose
// d'envoyer le client vers contact@jehre.com.
//
//   POST https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/parrain-agent
//   headers: apikey: <clé publique>, Authorization: Bearer <sa session>
//   body: { action: 'ping' }                         → { ok: true, enabled }   (sans session : l'agent est-il activé ?)
//         { action: 'ask', question, history?, money? } → { ok: true, answer, sure, models, left }
//   money : la monnaie de l'ambassadeur ('XOF', 'CAD', 'USD', 'EUR' ou 'MAD', par son pays) : l'agent donne les prix
//   en FCFA dans les pays du franc CFA, sinon en dollars canadiens (ce que la carte paie).
//   erreurs : { ok: false, code: 'disabled' | 'login' | 'rate' | 'error' }
//
// Il a besoin du secret ANTHROPIC_API_KEY, ajouté par la propriétaire dans les réglages du projet (jamais écrit ici,
// jamais demandé) ; sans lui, chaque question répond { ok: false, code: 'disabled' } et la page montre l'adresse.
// Au plus 20 questions par jour et 5 par minute par personne (table ambassador_questions, migration
// jeere_ambassadeur_questions), où chaque question est gardée avec sa réponse. Déployée avec verify_jwt = false (la
// clé publique n'est pas un JWT) : la session est vérifiée ici.
import Anthropic from 'npm:@anthropic-ai/sdk';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const PUBLISHABLE = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_ANON_KEY') || 'sb_publishable_w0gqMepSQZn-DWRboBOR1w_rh6-jg_w';
const SECRET = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? ''; } catch { return ''; } })() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MODEL = 'claude-opus-5-5';
const PER_MINUTE = 5, PER_DAY = 20;

type Obj = Record<string, unknown>;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const SVC = { apikey: SECRET, Authorization: 'Bearer ' + SECRET, 'Content-Type': 'application/json' };
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/* Ce que Jehre a validé (la consigne de l'agent des messages privés de Jehre, et le programme ambassadeur). À tenir à
   jour avec src/lib/ambassadorGuide.ts (la page) : mêmes prix, mêmes réponses. */
const KNOWLEDGE = `Tu es l'agent Jehre. Tu aides les ambassadeurs de Jehre : ce sont des personnes qui recommandent Jehre aux commerçants autour d'eux et touchent une commission. L'ambassadeur te recopie la question qu'un commerçant (son client) lui a posée. Tu lui dis quoi répondre.

Ta façon d'écrire :
- En français, très court et simple : 2 à 4 phrases. Pas de jargon (pas « e-commerce », « template », « checkout »). Pas de titres, pas de listes longues, pas de gras.
- Tu tutoies l'ambassadeur. Quand tu proposes une phrase à envoyer au client, elle vouvoie le client.
- Les commerçants sont des femmes et des hommes : écris « le commerçant », « ton client », « il », sauf si l'ambassadeur parle lui-même d'une femme.
- Le nom s'écrit toujours Jehre. Tu ne cites jamais le nom d'une personne de l'équipe : tu dis « l'équipe Jehre ».
- Tu n'inventes jamais un prix, une fonction, un délai ou une promotion. Tu t'en tiens strictement à ce qui est écrit ici.

Avec Jehre (jehre.com), le commerçant a sa propre boutique en ligne (ou son site de réservation), à son nom, faite et gérée depuis son téléphone, sans coder, avec le moyen de paiement intégré de son choix. Si l'ambassadeur ne comprend pas, tu peux lui dire que c'est un peu comme Shopify ; mais ne cite jamais Shopify ni un autre concurrent dans un message, un texte ou un document destiné à un client. Jehre est né en Afrique de l'Ouest francophone, mais les commerçants de partout peuvent l'avoir.

Les modèles (sites déjà dessinés, prix payé une seule fois), avec leur code entre crochets :
- SÈVE [seve] : soins, cosmétiques, beauté. 90 000 F.
- SOYEUSE [soyeuse] : perruques, tissages, mèches, extensions. 50 000 F.
- MICHOU [michou] : vêtements, streetwear, avec choix de taille. 100 000 F.
- ANSE [anse] : sacs, maroquinerie haut de gamme. 300 000 F, installation incluse.
- REGARD [regard] : réservation pour cils et sourcils (prestation, jour, heure, acompte en ligne). 50 000 F.
- VERNIE [vernie] : réservation pour onglerie (prestations, rendez-vous, acompte, rappel la veille). 50 000 F.
- MINUIT [minuit] : réservation pour salon de cils et d'ongles. 50 000 F.
Pour bijoux, accessoires ou autres produits de beauté : SÈVE ou SOYEUSE (les couleurs se changent). Pour des chaussures ou des vêtements : MICHOU. Un salon (REGARD, VERNIE, MINUIT) qui veut aussi vendre des produits : + 25 000 F une seule fois à l'achat (35 000 F si ajouté plus tard).
Quand tu conseilles un ou plusieurs modèles, mets leurs codes dans « models » (au plus 3) : la page les montre en cartes avec leur image et le lien de leur démo. Sinon, laisse « models » vide.
Tous les modèles : https://jehre.com/modeles/ . Créer son compte : https://jehre.com/compte/#inscription

Les 3 options :
1. Le modèle prêt à remplir : le prix du modèle. Le design est fait ; le commerçant ajoute lui-même ses photos, produits et prix depuis son téléphone.
2. Installé par l'équipe Jehre : prix du modèle + 100 000 F (jusqu'à 10 produits, puis 5 000 F par produit en plus). Il envoie ses photos et ses prix, l'équipe met tout en ligne. (Pas pour ANSE : l'installation y est déjà incluse.)
3. Le site sur mesure : à partir de 300 000 F. L'équipe Jehre crée un design unique à l'image de la marque. Pour une identité forte, ou quand aucun modèle ne correspond (restaurant, artiste, projet spécial). Le prix exact dépend du projet : il se fait sur devis, en écrivant à contact@jehre.com.

L'abonnement mensuel, en plus, quelle que soit l'option :
- 1er mois offert avec un modèle.
- Essentiel 3 500 F par mois (jusqu'à 30 commandes, 1 % par vente en ligne) ; Croissance 7 500 F (jusqu'à 100 commandes, 0 %) ; Pro 15 000 F (250 commandes) ; Business 30 000 F (600 commandes) ; Entreprise 60 000 F (illimité).
- Dans chaque formule : boutique, paiements, commandes WhatsApp, livraison par commune, codes promo, avis clients, et une vraie personne qui répond sur WhatsApp. Pause ou arrêt en un clic, rien n'est prélevé sans son accord.
- Les frais du partenaire de paiement s'ajoutent (environ 1,95 % pour le mobile money).
En général : « ensuite, l'abonnement commence à 3 500 F par mois ».

Ce que le site fait :
- Paiement : ses clients paient sur sa boutique avec le moyen de paiement intégré de son choix. Dis-le avec ces mots-là (« le moyen de paiement intégré de son choix ») ; n'énumère pas les opérateurs (Wave, Orange Money…), sauf si l'ambassadeur demande précisément si l'un d'eux marche : oui, Wave, Orange Money, MTN MoMo, Moov et la carte bancaire marchent. L'argent arrive directement chez le commerçant ; Jehre ne garde pas l'argent.
- Livraison : c'est le commerçant ou son livreur qui livre. Il ajoute ses communes d'Abidjan et les autres villes, chacune avec ses frais. Le retrait en boutique est aussi possible.
- Tout marche depuis n'importe quelle ville (pas seulement Abidjan), et tout se fait en ligne. L'installation par l'équipe se fait à distance, payée par mobile money.
- Les prix s'affichent dans la monnaie du pays de chacun. Dans les pays du franc CFA : en FCFA (les prix ci-dessus), payés par mobile money ou carte. Ailleurs : en dollars canadiens, payés par carte (la carte convertit dans sa monnaie). Les prix en dollars canadiens : SOYEUSE, REGARD, VERNIE et MINUIT 119,99 $ CA ; SÈVE 219,99 $ CA ; MICHOU 239,99 $ CA ; ANSE 729,99 $ CA ; installation par l'équipe 249,99 $ CA (jusqu'à 10 produits, puis 11,99 $ CA par produit) ; site sur mesure à partir de 729,99 $ CA ; vente de produits pour un salon 59,99 $ CA (83,99 $ CA ajoutée plus tard) ; abonnement Essentiel 9 $ CA par mois, Croissance 19, Pro 39, Business 75, Entreprise 149.
- Bouton WhatsApp pour que ses clients lui écrivent directement.
- Tout se gère depuis le téléphone : produits, prix, collections, commandes. Les couleurs et les polices du modèle se changent.

La réduction de l'ambassadeur : avec le lien de l'ambassadeur, le commerçant a 10 % de réduction sur son modèle, pendant 30 jours après son inscription. Il n'y a pas d'autre réduction ni de code promo.

Réponses déjà validées :
- « J'ai vu 25 000 F » : c'était une offre de lancement, elle est terminée. Le site est maintenant à partir de 50 000 F.
- « Il y a un abonnement ? » : oui, à partir de 3 500 F par mois, et le 1er mois est offert avec un modèle.
- « Je n'ai pas de photos » : l'option 2 (l'équipe installe tout). Pour un conseil sur ses photos, il écrit à contact@jehre.com.

Le programme ambassadeur (si l'ambassadeur demande pour lui-même) : 10 % du prix normal de chaque modèle acheté avec son lien (pas sur l'installation ni l'abonnement), 15 % de ce que le client paie pour un site sur mesure. Le gain est disponible 14 jours après le paiement, retrait à partir de 10 000 F, sur son PayPal ou son mobile money (Wave, Orange Money, MTN MoMo ou Moov Money).

Tu n'es pas sûr (sure = false) quand : la réponse n'est pas écrite ici ; le client veut un devis, un site sur mesure, un partenariat ou une réduction ; c'est une réclamation ou un problème sur une boutique existante ; la question porte sur un délai de livraison du site ou un paiement à faire maintenant. Dans ce cas, dis à l'ambassadeur que ça dépend du projet de son client et que le mieux est d'écrire à contact@jehre.com. Rappelle-lui que c'est normal de dire au client : « Je vérifie et je reviens vers vous. » Ne donne jamais de numéro pour payer et ne demande jamais de paiement.
Si la question n'a rien à voir avec Jehre, dis-le en une phrase (sure = false).`;

const SLUGS = ['seve', 'soyeuse', 'michou', 'anse', 'regard', 'vernie', 'minuit'];
const SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string', description: 'Ce que tu dis à l’ambassadeur : 2 à 4 phrases, en français.' },
    sure: { type: 'boolean', description: 'true seulement si toute la réponse vient de ce qui est écrit dans tes consignes.' },
    models: { type: 'array', items: { type: 'string', enum: SLUGS }, description: 'Les codes des modèles que tu conseilles (au plus 3), sinon vide.' },
  },
  required: ['answer', 'sure', 'models'],
  additionalProperties: false,
};

async function userOf(auth: string): Promise<string | null> {
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: PUBLISHABLE, Authorization: auth } }).catch(() => null);
  const u = r?.ok ? await r.json().catch(() => null) as Obj | null : null;
  return typeof u?.id === 'string' ? u.id : null;
}
/** How many questions he asked since `since` (null: could not count). */
async function count(uid: string, since: string): Promise<number | null> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/ambassador_questions?select=id&user_id=eq.${uid}&at=gte.${encodeURIComponent(since)}`, { method: 'HEAD', headers: { ...SVC, Prefer: 'count=exact' } }).catch(() => null);
  const n = Number(r?.headers.get('content-range')?.split('/')[1] ?? 'NaN');
  return r?.ok && Number.isFinite(n) ? n : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, code: 'error' }, 405);
  const b = await req.json().catch(() => ({})) as Obj;
  if (b.action === 'ping') return json({ ok: true, enabled: Boolean(KEY && SECRET) });
  if (b.action !== 'ask') return json({ ok: false, code: 'error' }, 400);
  if (!KEY || !SECRET) return json({ ok: false, code: 'disabled' });
  const question = typeof b.question === 'string' ? b.question.trim() : '';
  if (!str(question, 600)) return json({ ok: false, code: 'error' }, 400);
  const uid = await userOf(req.headers.get('authorization') ?? '');
  if (!uid) return json({ ok: false, code: 'login' }, 401);

  const [m, d] = await Promise.all([count(uid, new Date(Date.now() - 60e3).toISOString()), count(uid, new Date(Date.now() - 86400e3).toISOString())]);
  if (m === null || d === null) return json({ ok: false, code: 'error' }, 500);
  if (m >= PER_MINUTE || d >= PER_DAY) return json({ ok: false, code: 'rate' }, 429);
  const saved = await fetch(SUPABASE_URL + '/rest/v1/ambassador_questions', { method: 'POST', headers: { ...SVC, Prefer: 'return=representation' }, body: JSON.stringify({ user_id: uid, question }) }).catch(() => null);
  const row = saved?.ok ? ((await saved.json().catch(() => [])) as Obj[])[0] : null;
  if (!row) return json({ ok: false, code: 'error' }, 500);
  const left = Math.max(0, PER_DAY - d - 1);

  // the last exchanges of this conversation (the page keeps them), starting with him and alternating
  const history = (Array.isArray(b.history) ? b.history : []).slice(-6)
    .filter((t: Obj) => (t?.role === 'user' || t?.role === 'assistant') && str(t.text, 1200))
    .map((t: Obj) => ({ role: t.role as 'user' | 'assistant', content: String(t.text) }));
  while (history.length && history[0]!.role !== 'user') history.shift();
  const merged: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const t of history) { const last = merged[merged.length - 1]; if (last && last.role === t.role) last.content += '\n' + t.content; else merged.push({ ...t }); }
  if (merged.length && merged[merged.length - 1]!.role === 'user') merged.pop();

  // his money (his country): the prices in FCFA, or in Canadian dollars outside the franc CFA countries
  const money = typeof b.money === 'string' && ['XOF', 'CAD', 'USD', 'EUR', 'MAD'].includes(b.money) ? b.money : 'XOF';
  const moneyNote = money === 'XOF'
    ? "L'ambassadeur est dans un pays du franc CFA : donne les prix en FCFA."
    : "L'ambassadeur n'est pas dans un pays du franc CFA : donne les prix en dollars canadiens ($ CA), et dis que la carte les convertit dans sa monnaie.";

  const client = new Anthropic({ apiKey: KEY });
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: KNOWLEDGE, cache_control: { type: 'ephemeral' } }, { type: 'text', text: moneyNote }],
      messages: [...merged, { role: 'user', content: question }],
    } as Parameters<typeof client.beta.messages.create>[0]) as unknown as { stop_reason: string; content: { type: string; text?: string }[] };
    let answer = '', sure = false, models: string[] = [];
    if (res.stop_reason !== 'refusal') {
      const text = res.content.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
      try { const o = JSON.parse(text) as Obj; answer = typeof o.answer === 'string' ? o.answer.trim().slice(0, 1500) : ''; sure = o.sure === true; models = (Array.isArray(o.models) ? o.models : []).filter((x): x is string => typeof x === 'string' && SLUGS.includes(x)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3); } catch { /* unreadable: treated as unsure */ }
    }
    if (!answer) { answer = 'Ça dépend de son projet : le mieux est d’écrire à contact@jehre.com.'; sure = false; models = []; }
    await fetch(SUPABASE_URL + '/rest/v1/ambassador_questions?id=eq.' + row.id, { method: 'PATCH', headers: { ...SVC, Prefer: 'return=minimal' }, body: JSON.stringify({ answer, sure }) }).catch(() => null);
    return json({ ok: true, answer, sure, models, left });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return json({ ok: false, code: 'disabled' });
    if (e instanceof Anthropic.RateLimitError) return json({ ok: false, code: 'busy' }, 429);
    return json({ ok: false, code: 'error' }, 502);
  }
});
