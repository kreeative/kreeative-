import { supabase, SUPABASE_KEY, SUPABASE_URL } from '../supabase';
import type { SiteDoc } from './doc';
import { servicesOf, type StoreData } from './jehre';
import type { FormEntry } from './widgets';

/** The session kept by supabase-js, read at once (no wait): for a save sent while the page is closing. */
function storedSession(): { access_token?: string; user?: { id?: string } } | null {
  try { return JSON.parse(window.localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`) ?? 'null'); } catch { return null; }
}
export const myUserId = (): string => storedSession()?.user?.id ?? '';
/** The last save, sent as the page closes (keepalive: the browser finishes it after the page is gone). */
export function saveSiteOnLeave(id: string, doc: SiteDoc, name: string, base: string | null): void {
  const token = storedSession()?.access_token;
  if (!token) return;
  try {
    void fetch(`${SUPABASE_URL}/rest/v1/rpc/studio_save`, {
      method: 'POST', keepalive: true,
      headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
      body: JSON.stringify({ p_site: id, p_doc: doc, p_name: name, p_base: base }),
    });
  } catch { /* the page is closing */ }
}

/* Jehre Studio — the base (migration 20261205100000_jeere_studio_sites.sql). Every function is kept for the team
   (jehre_admins fondatrice / admin, or site_editors): the server checks it each time. */

export interface StudioSiteRow { id: string; name: string; storeId: string; slug: string; storeName: string | null; publishedAt: string | null; updatedAt: string }
export interface StudioStore { id: string; slug: string; name: string | null; published: boolean; hasSite: boolean }
export interface StudioSite extends StudioSiteRow { customDomain: string | null; doc: unknown; publishedDoc: unknown }
export interface StudioVersion { id: string; label: string | null; createdAt: string }

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const { data, error } = await supabase().rpc(fn, args);
    return error ? { ok: false } : { ok: true, data: data as T };
  } catch { return { ok: false }; }
}

export type Access = 'in' | 'login' | 'denied' | 'error';
/** Is she logged in, and one of the team? */
export async function studioAccess(): Promise<Access> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) return 'login';
  const r = await rpc<boolean>('studio_me');
  return !r.ok ? 'error' : r.data === true ? 'in' : 'denied';
}
export async function listSites(): Promise<StudioSiteRow[] | null> { const r = await rpc<StudioSiteRow[]>('studio_list'); return r.ok ? r.data ?? [] : null; }
export async function listStores(): Promise<StudioStore[] | null> { const r = await rpc<StudioStore[]>('studio_stores'); return r.ok ? r.data ?? [] : null; }
export async function createSite(store: string, name: string, doc: SiteDoc): Promise<string | null> {
  const r = await rpc<string>('studio_create', { p_store: store, p_name: name, p_doc: doc }); return r.ok ? r.data : null;
}
export async function getSite(id: string): Promise<StudioSite | null> { const r = await rpc<StudioSite | null>('studio_get', { p_site: id }); return r.ok ? r.data : null; }

export type SaveResult = { ok: true; updatedAt: string } | { ok: false; reason: 'conflict' | 'missing' | 'network' };
/** The draft, only if nobody changed it since `base` (else nothing is written: 'conflict'). */
export async function saveSite(id: string, doc: SiteDoc, name: string, base: string | null): Promise<SaveResult> {
  const r = await rpc<{ ok: boolean; updatedAt?: string; reason?: 'conflict' | 'missing' }>('studio_save', { p_site: id, p_doc: doc, p_name: name, p_base: base });
  if (!r.ok || !r.data) return { ok: false, reason: 'network' };
  return r.data.ok ? { ok: true, updatedAt: r.data.updatedAt ?? '' } : { ok: false, reason: r.data.reason ?? 'conflict' };
}
export async function publishSite(id: string, doc: SiteDoc, pages: Record<string, string>): Promise<string | null> {
  const r = await rpc<{ ok: boolean; publishedAt?: string }>('studio_publish', { p_site: id, p_doc: doc, p_pages: pages });
  return r.ok && r.data?.ok ? r.data.publishedAt ?? new Date().toISOString() : null;
}
export async function unpublishSite(id: string): Promise<boolean> { const r = await rpc<{ ok: boolean }>('studio_unpublish', { p_site: id }); return r.ok && !!r.data?.ok; }
export async function listVersions(id: string): Promise<StudioVersion[] | null> { const r = await rpc<StudioVersion[]>('studio_versions_list', { p_site: id }); return r.ok ? r.data ?? [] : null; }
export async function saveVersion(id: string, label: string, doc: SiteDoc): Promise<boolean> { return (await rpc<string>('studio_version_save', { p_site: id, p_label: label, p_doc: doc })).ok; }
export async function getVersion(id: string): Promise<unknown | null> { const r = await rpc<unknown>('studio_version_get', { p_version: id }); return r.ok ? r.data : null; }

/* Chantier 8 (migration 20261208140000_jeere_studio_publish.sql). */
export interface Published { id: string; createdAt: string; by: string | null }
/** Her publications (the versions « Publié »), the newest first, with who published; before the migration: the
 *  versions list, without who. */
export async function publishHistory(id: string): Promise<Published[] | null> {
  const r = await rpc<Published[]>('studio_publish_history', { p_site: id });
  if (r.ok && Array.isArray(r.data)) return r.data;
  const l = await listVersions(id);
  return l ? l.filter((v) => v.label === 'Publié').map((v) => ({ id: v.id, createdAt: v.createdAt, by: null })) : null;
}
export interface SiteStats { total: number; kept: number; days: { d: string; n: number }[]; pages: { path: string; n: number }[]; countries: { country: string; n: number }[]; sources: { source: string; n: number }[]; devices: { device: string; n: number }[] }
/** The visits of her store (store_visits, kept 30 days): the team reads them. null: not readable. */
export async function siteStats(id: string, days: number): Promise<SiteStats | null> {
  const r = await rpc<Partial<SiteStats> & { ok?: boolean }>('studio_stats', { p_site: id, p_days: days });
  if (!r.ok || !r.data || r.data.ok === false) return null;
  const arr = <T,>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
  return { total: Number(r.data.total) || 0, kept: Number(r.data.kept) || 30, days: arr(r.data.days), pages: arr(r.data.pages), countries: arr(r.data.countries), sources: arr(r.data.sources), devices: arr(r.data.devices) };
}
/** Her own domain and where it stands (as her dashboard shows it): read with her published store. */
export async function storeDomain(slug: string): Promise<{ domain: string | null; status: string | null } | null> {
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return null;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/stores?slug=eq.${encodeURIComponent(slug)}&published=is.true&select=custom_domain,domain_status`, { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, accept: 'application/json' } });
    const rows = r.ok ? await r.json() as { custom_domain?: string | null; domain_status?: string | null }[] : null;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    return row ? { domain: row.custom_domain ?? null, status: row.domain_status ?? null } : { domain: null, status: null };
  } catch { return null; }
}

/* The entries of the site's forms (« Entrées »; migration 20261206120000_jeere_studio_forms.sql): the team reads and
   deletes them. Nothing else writes them but a visitor's form. */
export async function listEntries(site: string): Promise<FormEntry[] | null> {
  const r = await rpc<FormEntry[]>('studio_form_entries', { p_site: site });
  return r.ok ? (Array.isArray(r.data) ? r.data : []) : null;
}
export async function deleteEntries(ids: string[]): Promise<boolean> {
  const r = await rpc<{ ok: boolean }>('studio_form_entries_delete', { p_ids: ids });
  return r.ok && !!r.data?.ok;
}

/* Her store, for the Jehre blocks: the PUBLISHED fiche (as her site's visitors read it: REST with the publishable
   key, only published rows), her active promo codes (store_promos, when the team may read them) and her service
   categories (the `bookings` function, as jeere-booking.js asks). Nothing is ever written. */
export async function fetchStoreData(slug: string, storeId: string): Promise<StoreData> {
  const out: StoreData = { slug, fiche: null, promos: [], serviceCats: [] };
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return out;
  const headers = { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, accept: 'application/json' };
  const fiche = fetch(`${SUPABASE_URL}/rest/v1/stores?slug=eq.${encodeURIComponent(slug)}&published=is.true&select=fiche`, { headers })
    .then((r) => (r.ok ? r.json() : null))
    .then((rows: unknown) => { const f = Array.isArray(rows) ? (rows[0] as { fiche?: unknown } | undefined)?.fiche : null; if (f && typeof f === 'object') out.fiche = f as Record<string, unknown>; })
    .catch(() => { /* no store to show: the blocks show their example */ });
  const promos = (async () => {
    if (!storeId) return;
    try {
      const { data } = await supabase().from('store_promos').select('code,kind,value,ends_at,active').eq('store_id', storeId).eq('active', true);
      out.promos = ((data ?? []) as { code: string; kind: 'percent' | 'amount'; value: number; ends_at: string | null }[])
        .map((p) => ({ code: p.code, kind: p.kind, value: Number(p.value) || 0, endsAt: p.ends_at }));
    } catch { /* no codes */ }
  })();
  const services = fetch(`${SUPABASE_URL}/functions/v1/bookings`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY }, body: JSON.stringify({ action: 'config', slug }) })
    .then((r) => r.json())
    .then((j: { ok?: boolean; services?: { category?: string }[] }) => { if (j?.ok && Array.isArray(j.services)) { out.serviceCats = [...new Set(j.services.map((s) => String(s.category ?? '').trim()).filter(Boolean))]; out.services = servicesOf(j.services); } })
    .catch(() => { /* she takes no bookings */ });
  await Promise.all([fiche, promos, services]);
  return out;
}

/** Her address: her domain once verified, else <slug>.store.jehre.com. */
export const siteAddress = (s: { slug: string; customDomain?: string | null }): string => s.customDomain || `${s.slug}.store.jehre.com`;

/** « il y a 5 min », « hier », « 3 déc. » */
export function since(v: string | null | undefined): string {
  const d = v ? new Date(v) : null; if (!d || isNaN(+d)) return '—';
  const m = Math.max(0, Math.round((Date.now() - +d) / 60000));
  if (m < 1) return 'à l’instant'; if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24); if (j < 2) return 'hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/* Chantier 9 (migration 20261209150000_jeere_studio_collab.sql, not applied): the people of a site, the comments. */
/** Her role on a site: the team ('fondatrice', 'admin', 'equipe') edits every site; a person invited to one site is
 *  'editeur' (edits it) or 'lecteur' (sees it and comments). Before the migration: the team only. */
export type Role = 'fondatrice' | 'admin' | 'equipe' | 'editeur' | 'lecteur';
export const canEdit = (r: Role | null): boolean => !!r && r !== 'lecteur';
export const isTeam = (r: Role | null): boolean => r === 'fondatrice' || r === 'admin' || r === 'equipe';
export async function siteRole(site: string): Promise<Role | null> {
  const r = await rpc<Role | null>('studio_role', { p_site: site });
  return r.ok && typeof r.data === 'string' ? r.data : null;
}
/** a person invited to this one site: the site through her own functions */
export async function memberSite(id: string): Promise<StudioSite | null> { const r = await rpc<StudioSite | null>('studio_member_get', { p_site: id }); return r.ok ? r.data : null; }
export async function memberSave(id: string, doc: SiteDoc, name: string, base: string | null): Promise<SaveResult> {
  const r = await rpc<{ ok: boolean; updatedAt?: string; reason?: 'conflict' | 'missing' }>('studio_member_save', { p_site: id, p_doc: doc, p_name: name, p_base: base });
  if (!r.ok || !r.data) return { ok: false, reason: 'network' };
  return r.data.ok ? { ok: true, updatedAt: r.data.updatedAt ?? '' } : { ok: false, reason: r.data.reason ?? 'conflict' };
}

export interface TeamMember { email: string; name: string; role: Role; site: boolean; invitedAt?: string | null; joined?: boolean }
/** Who may open this site: the team (every site) and the people invited to it. null: not readable. */
export async function siteTeam(site: string): Promise<TeamMember[] | null> {
  const r = await rpc<TeamMember[]>('studio_team', { p_site: site });
  return r.ok && Array.isArray(r.data) ? r.data : null;
}
export type InviteResult = { ok: true; mailed: boolean } | { ok: false; reason: 'email' | 'team' | 'denied' | 'network' };
export async function inviteToSite(site: string, email: string, role: 'editeur' | 'lecteur'): Promise<InviteResult> {
  const r = await rpc<{ ok: boolean; reason?: 'email' | 'team' | 'denied' }>('studio_invite', { p_site: site, p_email: email, p_role: role });
  if (!r.ok || !r.data) return { ok: false, reason: 'network' };
  if (!r.data.ok) return { ok: false, reason: r.data.reason ?? 'denied' };
  // the e-mail (functions/studio-invite): off until the owner says so; it answers sent: false
  let mailed = false;
  try {
    const token = storedSession()?.access_token;
    const m = await fetch(`${SUPABASE_URL}/functions/v1/studio-invite`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${token ?? SUPABASE_KEY}` }, body: JSON.stringify({ action: 'invite', site, email }) });
    mailed = m.ok && (await m.json().catch(() => null) as { sent?: boolean } | null)?.sent === true;
  } catch { /* not deployed */ }
  return { ok: true, mailed };
}
export async function removeFromSite(site: string, email: string): Promise<boolean> { const r = await rpc<{ ok: boolean }>('studio_invite_remove', { p_site: site, p_email: email }); return r.ok && !!r.data?.ok; }

export interface StudioComment {
  id: string; page: string; node: string; x: number; y: number; body: string; parent: string | null; mentions: string[];
  author: string; authorName: string; createdAt: string; resolved: boolean;
}
export async function listComments(site: string): Promise<StudioComment[] | null> {
  const r = await rpc<StudioComment[]>('studio_comments', { p_site: site });
  return r.ok && Array.isArray(r.data) ? r.data : null;
}
export async function addComment(site: string, c: { page: string; node: string; x: number; y: number; body: string; parent: string | null; mentions: string[] }): Promise<StudioComment | null> {
  const r = await rpc<StudioComment>('studio_comment_add', { p_site: site, p_page: c.page, p_node: c.node, p_x: c.x, p_y: c.y, p_body: c.body, p_parent: c.parent, p_mentions: c.mentions });
  return r.ok && r.data && typeof r.data === 'object' ? r.data : null;
}
export async function resolveComment(id: string, resolved: boolean): Promise<boolean> { const r = await rpc<{ ok: boolean }>('studio_comment_resolve', { p_id: id, p_resolved: resolved }); return r.ok && !!r.data?.ok; }
export async function deleteComment(id: string): Promise<boolean> { const r = await rpc<{ ok: boolean }>('studio_comment_delete', { p_id: id }); return r.ok && !!r.data?.ok; }

