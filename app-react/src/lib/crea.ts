'use client';

import { supabase, SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase';

/* Jehre Créa: the creatives' own space (their details, their clients, their quotes), apart from the stores. The same
   Jehre account; its tables are crea_* (migration jeere_crea). The totals, the number and the status of a quote are
   the base's: the browser sends the lines, never a total. A client opens, signs and pays a quote by its link
   (/devis/<token>/), through the `crea-devis` function. */

export type Currency = 'XOF' | 'CAD' | 'EUR' | 'USD';
export const CURRENCIES: { id: Currency; label: string; short: string; minor: number }[] = [
  { id: 'XOF', label: 'Franc CFA (FCFA)', short: 'FCFA', minor: 1 },
  { id: 'CAD', label: 'Dollar canadien ($ CA)', short: '$ CA', minor: 100 },
  { id: 'EUR', label: 'Euro (€)', short: '€', minor: 100 },
  { id: 'USD', label: 'Dollar américain ($ US)', short: '$ US', minor: 100 },
];
export const curOf = (c: string | undefined) => CURRENCIES.find((x) => x.id === c) ?? CURRENCIES[0]!;
const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** 150000 (XOF) → « 150 000 FCFA »; 2499 (CAD) → « 24,99 $ CA » (amounts in the smallest unit) */
export function money(n: number, cur?: string): string {
  const c = curOf(cur), x = Math.round(Number(n) || 0);
  if (c.minor === 1) return `${group(x)} ${c.short}`;
  const a = Math.abs(x), whole = Math.floor(a / c.minor), cents = a % c.minor;
  return `${x < 0 ? '-' : ''}${group(whole)}${cents ? ',' + String(cents).padStart(2, '0') : ''} ${c.short}`;
}
/** what she types (« 24,99 ») → the smallest unit (2499) */
export const toMinor = (typed: string | number, cur?: string): number => {
  const v = Number(String(typed).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? Math.round(v * curOf(cur).minor) : 0;
};
/** the smallest unit → what she reads in a field (2499 → « 24,99 », 150000 → « 150000 ») */
export const fromMinor = (n: number, cur?: string): string => {
  const c = curOf(cur);
  if (!n) return '';
  return c.minor === 1 ? String(n) : (n / c.minor).toFixed(2).replace('.', ',').replace(/,00$/, '');
};

export interface Pay { wave?: string; wavePhone?: string; orange?: string; mtn?: string; moov?: string }
export interface Profile {
  user_id: string; name: string; job: string; logo: string; email: string; phone: string; address: string;
  currency: Currency; pay: Pay; terms: string;
}
export interface Client { id: string; name: string; company: string; whatsapp: string; email: string; note: string; created_at?: string }
export interface Line { label: string; detail?: string; qty: number; price: number }
export type Status = 'brouillon' | 'envoye' | 'vu' | 'signe' | 'acompte' | 'solde' | 'refuse' | 'expire';
export interface Quote {
  id: string; number: number; client_id: string | null; client: Partial<Client>; title: string; lines: Line[];
  discount: number; currency: Currency; deposit_percent: number; delay: string; revisions: number | null; terms: string;
  valid_until: string | null; layout: Layout | Record<string, never>; subtotal: number; total: number; deposit: number;
  token: string; status: Status; sent_at: string | null; viewed_at: string | null; signed_at: string | null;
  signer_name: string | null; signature: string | null; deposit_paid_at: string | null; balance_asked_at: string | null;
  balance_paid_at: string | null; refused_at: string | null; created_at: string; updated_at: string;
}
export interface Payment { id: string; quote_id: string; kind: 'acompte' | 'solde'; method: string; amount: number; currency: string; status: 'a_verifier' | 'paye' | 'refuse'; proof: string | null; created_at: string }
export interface Template { id: string; name: string; layout: Layout; is_default: boolean }

export const STATUS: Record<Status, { label: string; tone: 'grey' | 'blue' | 'violet' | 'green' | 'yellow' | 'red' }> = {
  brouillon: { label: 'Brouillon', tone: 'grey' },
  envoye: { label: 'Envoyé', tone: 'blue' },
  vu: { label: 'Vu', tone: 'violet' },
  signe: { label: 'Signé', tone: 'yellow' },
  acompte: { label: 'Acompte payé', tone: 'green' },
  solde: { label: 'Soldé', tone: 'green' },
  refuse: { label: 'Refusé', tone: 'red' },
  expire: { label: 'Expiré', tone: 'grey' },
};
export const METHODS: Record<string, string> = { wave: 'Wave', orange: 'Orange Money', mtn: 'MTN MoMo', moov: 'Moov Money', carte: 'Carte', especes: 'Espèces', virement: 'Virement' };

/* ---------------------------------------------------------------- the page of a quote (A4, drawn block by block) */
export const A4 = { w: 794, h: 1123 };
export type BlockKind = 'logo' | 'title' | 'from' | 'client' | 'meta' | 'lines' | 'totals' | 'terms' | 'signature' | 'text' | 'image' | 'shape';
export interface Block {
  id: string; kind: BlockKind; x: number; y: number; w: number; h: number;
  text?: string; src?: string; color?: string; bg?: string; size?: number; weight?: 400 | 500 | 600 | 700;
  align?: 'left' | 'center' | 'right'; radius?: number;
}
export interface Layout { v: 1; accent: string; font: string; ink: string; blocks: Block[] }
/** the fonts a quote may wear (the client's document: not the interface's own rule) */
export const QUOTE_FONTS = ['Poppins', 'Montserrat', 'DM Sans', 'Playfair Display', 'DM Serif Display', 'Space Grotesk', 'Cormorant Garamond'];
export const BLOCK_NAMES: Record<BlockKind, string> = {
  logo: 'Logo', title: 'Titre', from: 'Vos coordonnées', client: 'Le client', meta: 'Dates et conditions', lines: 'Prestations',
  totals: 'Totaux', terms: 'Conditions', signature: 'Signature', text: 'Texte', image: 'Image', shape: 'Forme',
};
export const DATA_KINDS: BlockKind[] = ['logo', 'title', 'from', 'client', 'meta', 'lines', 'totals', 'terms', 'signature'];
const uid = () => Math.random().toString(36).slice(2, 10);
export const newBlockId = uid;

export function defaultLayout(): Layout {
  return {
    v: 1, accent: '#111111', font: 'Poppins', ink: '#111111',
    blocks: [
      { id: 'logo', kind: 'logo', x: 56, y: 52, w: 160, h: 64 },
      { id: 'title', kind: 'title', x: 434, y: 52, w: 304, h: 64, align: 'right', size: 30, weight: 600 },
      { id: 'from', kind: 'from', x: 56, y: 150, w: 320, h: 120, size: 13 },
      { id: 'client', kind: 'client', x: 418, y: 150, w: 320, h: 120, size: 13 },
      { id: 'meta', kind: 'meta', x: 56, y: 290, w: 682, h: 56, size: 12 },
      { id: 'lines', kind: 'lines', x: 56, y: 370, w: 682, h: 300, size: 13 },
      { id: 'totals', kind: 'totals', x: 438, y: 690, w: 300, h: 150, size: 14 },
      { id: 'terms', kind: 'terms', x: 56, y: 870, w: 400, h: 160, size: 11 },
      { id: 'signature', kind: 'signature', x: 478, y: 870, w: 260, h: 160, size: 12 },
    ],
  };
}
/** a layout from the base, made safe: unknown kinds dropped, every block inside the page */
export function cleanLayout(raw: unknown): Layout {
  const d = defaultLayout();
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Layout).blocks)) return d;
  const r = raw as Layout;
  const kinds = new Set(Object.keys(BLOCK_NAMES));
  const num = (v: unknown, min: number, max: number, def: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def; };
  const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const blocks = r.blocks.filter((b) => b && kinds.has(b.kind)).slice(0, 60).map((b) => ({
    id: String(b.id || uid()).slice(0, 20), kind: b.kind,
    x: num(b.x, -200, A4.w, 0), y: num(b.y, -200, A4.h * 3, 0), w: num(b.w, 12, A4.w, 200), h: num(b.h, 8, A4.h * 2, 60),
    ...(typeof b.text === 'string' ? { text: b.text.slice(0, 2000) } : {}),
    ...(typeof b.src === 'string' && /^https:\/\//.test(b.src) ? { src: b.src.slice(0, 500) } : {}),
    ...(color(b.color) ? { color: color(b.color) } : {}), ...(color(b.bg) ? { bg: color(b.bg) } : {}),
    ...(b.size ? { size: num(b.size, 8, 96, 13) } : {}), ...([400, 500, 600, 700].includes(Number(b.weight)) ? { weight: Number(b.weight) as Block['weight'] } : {}),
    ...(['left', 'center', 'right'].includes(String(b.align)) ? { align: b.align } : {}),
    ...(b.radius !== undefined ? { radius: num(b.radius, 0, 400, 0) } : {}),
  })) as Block[];
  return { v: 1, accent: color(r.accent) ?? d.accent, ink: color(r.ink) ?? d.ink, font: QUOTE_FONTS.includes(r.font) ? r.font : d.font, blocks };
}

/* ---------------------------------------------------------------- the base (her own rows only: the rules of each table) */
const db = () => supabase();
async function uidOf(): Promise<string | null> { const { data } = await db().auth.getUser(); return data.user?.id ?? null; }

export async function loadProfile(): Promise<Profile | null> {
  const id = await uidOf(); if (!id) return null;
  const { data } = await db().from('crea_profiles').select('*').eq('user_id', id).maybeSingle();
  return (data as Profile | null) ?? null;
}
export async function saveProfile(p: Omit<Profile, 'user_id'>): Promise<{ ok: boolean; message?: string; profile?: Profile }> {
  const id = await uidOf(); if (!id) return { ok: false, message: 'Connectez-vous.' };
  const { data, error } = await db().from('crea_profiles').upsert({ ...p, user_id: id, updated_at: new Date().toISOString() }).select('*').single();
  return error ? { ok: false, message: 'L’enregistrement n’a pas abouti. Réessayez.' } : { ok: true, profile: data as Profile };
}

export async function listClients(): Promise<Client[]> {
  const { data } = await db().from('crea_clients').select('*').order('created_at', { ascending: false });
  return (data as Client[] | null) ?? [];
}
export async function saveClient(c: Partial<Client> & { name: string }): Promise<{ ok: boolean; client?: Client; message?: string }> {
  const id = await uidOf(); if (!id) return { ok: false, message: 'Connectez-vous.' };
  const row = { name: c.name.trim(), company: (c.company ?? '').trim(), whatsapp: (c.whatsapp ?? '').trim(), email: (c.email ?? '').trim(), note: (c.note ?? '').trim() };
  const q = c.id ? db().from('crea_clients').update(row).eq('id', c.id) : db().from('crea_clients').insert({ ...row, owner: id });
  const { data, error } = await q.select('*').single();
  return error ? { ok: false, message: 'Le client n’a pas pu être enregistré.' } : { ok: true, client: data as Client };
}
export async function deleteClient(id: string): Promise<boolean> {
  const { error } = await db().from('crea_clients').delete().eq('id', id);
  return !error;
}

export async function listQuotes(): Promise<Quote[]> {
  const { data } = await db().from('crea_quotes').select('*').order('created_at', { ascending: false });
  return (data as Quote[] | null) ?? [];
}
export async function getQuote(id: string): Promise<Quote | null> {
  const { data } = await db().from('crea_quotes').select('*').eq('id', id).maybeSingle();
  return (data as Quote | null) ?? null;
}
export type QuoteInput = Pick<Quote, 'client_id' | 'client' | 'title' | 'lines' | 'discount' | 'currency' | 'deposit_percent' | 'delay' | 'revisions' | 'terms' | 'valid_until' | 'layout'>;
export async function saveQuote(input: QuoteInput, id?: string): Promise<{ ok: boolean; quote?: Quote; message?: string }> {
  const owner = await uidOf(); if (!owner) return { ok: false, message: 'Connectez-vous.' };
  const lines = input.lines.filter((l) => l.label.trim()).slice(0, 40).map((l) => ({ label: l.label.trim().slice(0, 200), detail: (l.detail ?? '').trim().slice(0, 500), qty: Math.max(0, Math.min(10000, Number(l.qty) || 0)), price: Math.max(0, Math.round(Number(l.price) || 0)) }));
  const row = { ...input, lines, title: input.title.trim().slice(0, 120), delay: input.delay.trim().slice(0, 120), terms: input.terms.slice(0, 3000) };
  const q = id ? db().from('crea_quotes').update(row).eq('id', id) : db().from('crea_quotes').insert({ ...row, owner });
  const { data, error } = await q.select('*').single();
  if (error) return { ok: false, message: /signé/.test(error.message) ? 'Ce devis est signé : il ne se modifie plus.' : 'Le devis n’a pas pu être enregistré. Réessayez.' };
  return { ok: true, quote: data as Quote };
}
export async function deleteQuote(id: string): Promise<boolean> {
  const { error, count } = await db().from('crea_quotes').delete({ count: 'exact' }).eq('id', id);
  return !error && count !== 0;
}
export async function listPayments(quoteId?: string): Promise<Payment[]> {
  let q = db().from('crea_payments').select('*').order('created_at', { ascending: false });
  if (quoteId) q = q.eq('quote_id', quoteId);
  const { data } = await q;
  return (data as Payment[] | null) ?? [];
}
export async function verifyPayment(id: string, ok: boolean): Promise<boolean> {
  const { error } = await db().rpc('crea_verify_payment', { p_id: id, p_ok: ok });
  return !error;
}

export async function listTemplates(): Promise<Template[]> {
  const { data } = await db().from('crea_quote_templates').select('*').order('updated_at', { ascending: false });
  return ((data as Template[] | null) ?? []).map((t) => ({ ...t, layout: cleanLayout(t.layout) }));
}
/** her layout kept as « Mon modèle », the one new quotes start from */
export async function saveDefaultTemplate(layout: Layout, name = 'Mon modèle'): Promise<boolean> {
  const owner = await uidOf(); if (!owner) return false;
  const cur = (await listTemplates()).find((t) => t.is_default);
  const row = { name, layout, is_default: true, updated_at: new Date().toISOString() };
  const { error } = cur ? await db().from('crea_quote_templates').update(row).eq('id', cur.id) : await db().from('crea_quote_templates').insert({ ...row, owner });
  return !error;
}
export async function defaultTemplateLayout(): Promise<Layout> {
  const t = (await listTemplates()).find((x) => x.is_default);
  return t ? t.layout : defaultLayout();
}

/** a picture of hers (her logo, an image on her quote): in the public bucket crea-media, under her own folder */
export async function uploadMedia(file: Blob, ext = 'jpg'): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const owner = await uidOf(); if (!owner) return { ok: false, message: 'Connectez-vous.' };
  if (file.size > 5_000_000) return { ok: false, message: 'Cette image est trop lourde (5 Mo au plus).' };
  const path = `${owner}/${Math.random().toString(36).slice(2)}${Date.now().toString(36)}.${ext}`;
  const { error } = await db().storage.from('crea-media').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
  if (error) return { ok: false, message: 'L’image n’a pas pu être envoyée.' };
  return { ok: true, url: db().storage.from('crea-media').getPublicUrl(path).data.publicUrl };
}

/* ---------------------------------------------------------------- the `crea-devis` function (the client's side, and her actions) */
export async function call<T = Record<string, unknown>>(body: Record<string, unknown>, withSession = false): Promise<T & { ok: boolean; message?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  if (withSession) { const { data } = await db().auth.getSession(); if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`; }
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/crea-devis`, { method: 'POST', headers, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok && j.ok !== false, ...j };
  } catch { return { ok: false, message: 'Pas de connexion. Réessayez.' } as T & { ok: boolean; message?: string }; }
}
export const sendQuote = (quoteId: string) => call<{ quote?: Quote }>({ action: 'send', quoteId }, true);
export const askBalance = (quoteId: string) => call<{ quote?: Quote }>({ action: 'ask_balance', quoteId }, true);
export const proofUrl = (paymentId: string) => call<{ url?: string }>({ action: 'proof', paymentId }, true);
export const recordPayment = (quoteId: string, kind: 'acompte' | 'solde', method: 'especes' | 'virement') => call<{ quote?: Quote }>({ action: 'record', quoteId, kind, method }, true);
export const quoteLink = (token: string) => `${typeof window !== 'undefined' ? window.location.origin : 'https://admin.jehre.com'}/devis/${token}/`;
export function waLink(phone: string, text: string): string {
  const d = phone.replace(/\D/g, '');
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
export const today = () => new Date().toISOString().slice(0, 10);
export const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export const frDate = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
