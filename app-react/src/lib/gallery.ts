import type { Check } from './designerKit';
import { supabase } from './supabase';

/* The gallery of templates: graphic designers sell their sites to Jehre's sellers. Jehre keeps 30 % of each sale,
   the designer 70 %; the designer sets the price within the range below; nothing is published before Jehre's team
   validates it (Atlas, « Templates »). The database holds the same rules (private.gallery_rules() in the migration
   20261212100000_jeere_designers.sql): change them in both places. */
export const GALLERY_JEHRE_SHARE = 0.30;
export const TEMPLATE_MIN = 25000;
export const TEMPLATE_MAX = 300000;
export const MAX_SHOTS = 6;
const BUCKET = 'designer-files';
/** The designer's space; her Jehre account (sign-up, or login) brings her back to it. */
export const SPACE = '/designers/espace/';
export const SPACE_SIGNUP = `/compte/?retour=${encodeURIComponent(SPACE)}`;
export const SPACE_LOGIN = `${SPACE_SIGNUP}#connexion`;

export type TemplateStatus = 'brouillon' | 'en_attente' | 'valide' | 'refuse';
export type TemplateKind = 'boutique' | 'rendez-vous';
export const STATUS_LABEL: Record<TemplateStatus, string> = { brouillon: 'Brouillon', en_attente: 'En attente', valide: 'Validé', refuse: 'Refusé' };
export const STATUS_TONE: Record<TemplateStatus, 'ok' | 'warn' | 'err' | undefined> = { brouillon: undefined, en_attente: 'warn', valide: 'ok', refuse: 'err' };
export const KIND_LABEL: Record<TemplateKind, string> = { boutique: 'Boutique', 'rendez-vous': 'Rendez-vous' };

/** What the designer receives for a sale at this price (70 %). */
export const designerShare = (price: number): number => Math.round(price * (1 - GALLERY_JEHRE_SHARE));
/** The price, read from what she typed (« 45 000 », « 45000 F »); NaN when it is not a whole number. */
export const readPrice = (raw: string): number => { const v = raw.replace(/[\s  ]/g, '').replace(/f(cfa)?$/i, ''); return /^\d{1,9}$/.test(v) ? Number(v) : NaN; };
export const priceOk = (n: number): boolean => Number.isInteger(n) && n >= TEMPLATE_MIN && n <= TEMPLATE_MAX;
export const httpsOk = (v: string): boolean => /^https:\/\/[^\s<>"]{3,}$/.test(v.trim()) && v.trim().length <= 500;

export interface Designer { id: string; public_name: string; country: string; portfolio: string; bio: string | null; status: 'actif' | 'suspendu'; /** her public address jehre.com/designers/<handle>/ */ handle: string | null; photo: string | null }
/** Words a handle may not be (pages of /designers/ and of Jehre). The database checks the same list. */
export const RESERVED_HANDLES = ['kit', 'test', 'espace', 'admin', 'jehre', 'kreeative', 'modeles', 'galerie', 'api', 'compte'];
/** « Studio Awa » → « studio-awa »: lower case, letters, digits and hyphens, 3 to 30. */
export const toHandle = (raw: string): string => raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
export const handleOk = (h: string): boolean => /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(h) && !RESERVED_HANDLES.includes(h);
export const designerHref = (handle: string): string => `/designers/${handle}/`;
/** The styles a template can be (the gallery's filter). */
export const STYLES = ['Minimal', 'Doux', 'Coloré', 'Luxe', 'Audacieux'] as const;
/** The result of the test of its demo, kept with it (the server requires 0 fault, on that very address, < 24 h). */
export interface TestResult { url: string; fail: number; warn: number; ok: number; checks: Check[] }
export interface Template {
  id: string; designer_id: string; name: string; trade: string; kind: TemplateKind; style: string | null; price: number;
  demo_url: string | null; files_path: string | null; pages: { path: string; name: string; role?: string }[]; shots: string[];
  status: TemplateStatus; refusal_reason: string | null; test_result: TestResult | null; tested_at: string | null;
  submitted_at: string | null; reviewed_at: string | null; created_at: string; updated_at: string;
}
const COLS = 'id, designer_id, name, trade, kind, style, price, demo_url, files_path, pages, shots, status, refusal_reason, test_result, tested_at, submitted_at, reviewed_at, created_at, updated_at';

/** Her designer profile, or null (none yet); undefined when the server did not answer. */
export async function loadDesigner(userId: string): Promise<Designer | null | undefined> {
  const { data, error } = await supabase().from('designers').select('id, public_name, country, portfolio, bio, status, handle, photo').eq('id', userId).maybeSingle();
  return error ? undefined : (data as Designer | null);
}
/** Her profile, written; 'taken' when another designer has this handle already. */
export async function saveDesigner(d: Omit<Designer, 'status'>, isNew: boolean): Promise<'ok' | 'taken' | 'error'> {
  const row = { id: d.id, public_name: d.public_name.trim(), country: d.country, portfolio: d.portfolio.trim(), bio: d.bio?.trim() || null, handle: d.handle || null, photo: d.photo || null };
  const q = isNew ? supabase().from('designers').insert(row) : supabase().from('designers').update(row).eq('id', d.id);
  const { error } = await q;
  return !error ? 'ok' : error.code === '23505' ? 'taken' : 'error';
}

export async function listTemplates(designerId: string): Promise<Template[] | null> {
  const { data, error } = await supabase().from('designer_templates').select(COLS).eq('designer_id', designerId).order('updated_at', { ascending: false });
  return error ? null : (data ?? []) as Template[];
}
export async function getTemplate(id: string): Promise<Template | null | undefined> {
  const { data, error } = await supabase().from('designer_templates').select(COLS).eq('id', id).maybeSingle();
  return error ? undefined : (data as Template | null);
}

/** The server's refusals, in her words. */
const SAY: [RegExp, string][] = [
  [/designer_price/, `Le prix va de ${TEMPLATE_MIN.toLocaleString('fr-FR')} à ${TEMPLATE_MAX.toLocaleString('fr-FR')} F.`],
  [/designer_test/, 'Testez la démo à nouveau : le test doit passer sans faute.'],
  [/designer_locked/, 'Ce template est envoyé : il ne se modifie plus.'],
  [/designer_limit/, 'Vous avez atteint 50 templates.'],
  [/designer_shots/, `${MAX_SHOTS} captures au plus.`],
];
const say = (msg: string) => SAY.find(([re]) => re.test(msg))?.[1] ?? 'L’enregistrement n’a pas marché. Réessayez.';

export type Draft = Pick<Template, 'id' | 'designer_id' | 'name' | 'trade' | 'kind' | 'style' | 'price' | 'demo_url' | 'files_path' | 'pages' | 'shots' | 'test_result' | 'tested_at'>;
/** Written as a draft (new or changed). */
export async function saveTemplate(t: Draft, isNew: boolean): Promise<{ ok: true; template: Template } | { ok: false; message: string }> {
  const row = { ...t, status: 'brouillon' as const };
  const sb = supabase().from('designer_templates');
  const { data, error } = await (isNew ? sb.insert(row) : sb.update(row).eq('id', t.id)).select(COLS);
  const got = (data ?? [])[0] as Template | undefined;
  if (error || !got) return { ok: false, message: say(error?.message ?? '') };
  return { ok: true, template: got };
}
async function setStatus(id: string, status: TemplateStatus): Promise<{ ok: true; template: Template } | { ok: false; message: string }> {
  const { data, error } = await supabase().from('designer_templates').update({ status }).eq('id', id).select(COLS);
  const got = (data ?? [])[0] as Template | undefined;
  if (error || !got) return { ok: false, message: say(error?.message ?? '') };
  return { ok: true, template: got };
}
/** « Envoyer pour validation »: the server checks the test again (0 fault, this demo, less than 24 h). */
export const submitTemplate = (id: string) => setStatus(id, 'en_attente');
/** « Retirer »: back to a draft (out of the review, or out of the gallery). */
export const withdrawTemplate = (id: string) => setStatus(id, 'brouillon');
export async function deleteTemplate(id: string): Promise<boolean> {
  return !(await supabase().from('designer_templates').delete().eq('id', id)).error;
}

/** A file of the template, under <her id>/<template id>/ in the private bucket. */
export async function uploadFile(userId: string, templateId: string, file: File, name: string): Promise<string | null> {
  const path = `${userId}/${templateId}/${name}`;
  const { error } = await supabase().storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type || undefined });
  return error ? null : path;
}
export async function removeFiles(paths: string[]): Promise<void> {
  if (paths.length) await supabase().storage.from(BUCKET).remove(paths);
}
/** Links of one hour to her own files (the bucket is private). */
export async function fileLinks(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase().storage.from(BUCKET).createSignedUrls(paths, 3600);
  return Object.fromEntries((data ?? []).filter((x) => x.path && x.signedUrl).map((x) => [x.path as string, x.signedUrl as string]));
}
/** A short random name for a file (its type kept). */
export const fileName = (file: File, stem: string): string => {
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type.startsWith('image/') ? 'jpg' : 'zip';
  return `${stem}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
};

/** The countries offered first (West Africa, francophone), then the others. */
export const DESIGNER_COUNTRIES = ['Côte d’Ivoire', 'Sénégal', 'Mali', 'Burkina Faso', 'Togo', 'Bénin', 'Niger', 'Guinée', 'Cameroun', 'Gabon', 'Congo', 'RD Congo', 'Maroc', 'Tunisie', 'Algérie', 'Ghana', 'Nigeria', 'France', 'Belgique', 'Suisse', 'Canada', 'Autre pays'];

/* ---------------------------------------------------------------- her Jehre subscription (Studio) */
/** The Studio plans (billing's STUDIO, studio/plans.js): what a designer needs to make stores and use the editor. */
export const STUDIO_NAMES: Record<string, string> = { solo: 'Studio Solo', pro: 'Studio Pro', agence: 'Studio Agence' };
/** The page that sells them (the current site): no other payment here. */
export const STUDIO_PAGE = '/abonnements/';
const GRACE_DAYS = 7;
export interface StudioState { status: 'none' | 'trial' | 'active' | 'canceling' | 'due'; plan: string; name: string; period: 'mois' | 'an'; endsAt: string | null }
/** Her subscription, read from profiles.studio the way studio/plans.js reads it (state()): a trial still running, a
 *  paid period (or the week of grace after it), else none. */
export function studioState(raw: unknown, now = Date.now()): StudioState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const plan = typeof s.plan === 'string' && STUDIO_NAMES[s.plan] ? s.plan : '';
  const period = s.period === 'an' ? 'an' : 'mois';
  const none: StudioState = { status: 'none', plan: '', name: '', period, endsAt: null };
  if (s.status === 'trial') {
    const te = Date.parse(String(s.trialEndsAt ?? ''));
    return isFinite(te) && now < te ? { status: 'trial', plan: 'pro', name: 'Studio Pro (essai)', period, endsAt: new Date(te).toISOString() } : none;
  }
  if (s.status === 'active' && plan) {
    const pe = Date.parse(String(s.periodEnd ?? ''));
    if (isFinite(pe) && now < pe) return { status: s.cancelAtPeriodEnd === true ? 'canceling' : 'active', plan, name: STUDIO_NAMES[plan]!, period, endsAt: new Date(pe).toISOString() };
    if (isFinite(pe) && s.cancelAtPeriodEnd !== true && now < pe + GRACE_DAYS * 864e5) return { status: 'due', plan, name: STUDIO_NAMES[plan]!, period, endsAt: new Date(pe + GRACE_DAYS * 864e5).toISOString() };
  }
  return none;
}

/* ---------------------------------------------------------------- her gains (sales, referrals, payouts) */
/** A referral: 20 % of the FIRST payment of the person who came by her link, once; ready 14 days after it. */
export const REFERRAL_SHARE = 0.20;
export const REFERRAL_HOLD_DAYS = 14;
/** The smallest payout, in F CFA. The database holds the same rules (private.gains_rules()). */
export const PAYOUT_MIN = 10000;
export type PayoutMethod = 'wave' | 'orange' | 'mtn' | 'moov' | 'interac';
export const PAYOUT_METHODS: [PayoutMethod, string][] = [['wave', 'Wave'], ['orange', 'Orange Money'], ['mtn', 'MTN Mobile Money'], ['moov', 'Moov Money'], ['interac', 'Interac (Canada)']];
export interface Balance { available: number; pending: number; next_at: string | null; paid: number; asked: number }
export interface Earning { id: string; kind: 'vente' | 'commission'; amount: number; base_amount: number; template_id: string | null; status: 'en_attente' | 'disponible' | 'annule'; available_at: string; created_at: string }
export interface Payout { id: string; amount: number; method: PayoutMethod; account: string; status: 'demande' | 'paye' | 'annule'; requested_at: string; paid_at: string | null; cancel_reason: string | null }

/** Her balance, computed by the server (null when it did not answer). */
export async function myBalance(): Promise<Balance | null> {
  const { data, error } = await supabase().rpc('my_designer_balance');
  return error || !data ? null : (data as Balance);
}
export async function myEarnings(): Promise<{ earnings: Earning[]; payouts: Payout[] } | null> {
  const sb = supabase();
  const [e, p] = await Promise.all([
    sb.from('designer_earnings').select('id, kind, amount, base_amount, template_id, status, available_at, created_at').order('created_at', { ascending: false }).limit(200),
    sb.from('designer_payouts').select('id, amount, method, account, status, requested_at, paid_at, cancel_reason').order('requested_at', { ascending: false }).limit(200),
  ]);
  return e.error || p.error ? null : { earnings: (e.data ?? []) as Earning[], payouts: (p.data ?? []) as Payout[] };
}
const PAYOUT_SAY: Record<string, string> = {
  min: `${PAYOUT_MIN.toLocaleString('fr-FR')} F au moins.`, balance: 'C’est plus que votre disponible.', open: 'Une demande est déjà en cours.',
  method: 'Choisissez un moyen de paiement.', account: 'Le numéro (ou l’e-mail Interac) qui reçoit l’argent.', designer: 'Votre espace est suspendu.', login: 'Connectez-vous.',
};
/** « Retirer »: a request; the server checks the amount against what is really available. */
export async function requestPayout(amount: number, method: PayoutMethod, account: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data, error } = await supabase().rpc('request_designer_payout', { p_amount: amount, p_method: method, p_account: account });
  const r = (data ?? null) as { ok?: boolean; reason?: string } | null;
  if (error || !r) return { ok: false, message: 'La demande n’est pas partie. Réessayez.' };
  return r.ok ? { ok: true } : { ok: false, message: PAYOUT_SAY[r.reason ?? ''] ?? 'La demande n’est pas partie. Réessayez.' };
}
