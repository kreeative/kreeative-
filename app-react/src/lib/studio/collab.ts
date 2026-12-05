/* Jehre Studio — who is here (chantier 9). One live room per site ('studio:<site id>', a private channel: only the
   team and the people invited to the site may join it, see the migration 20261209150000_jeere_studio_collab.sql):
     presence   each window: who (name, colour), which page, what is selected, which text is being written
     broadcast  'ops'  the changes (sync.ts) · 'cur'  the pointer on the canvas (at most 20 a second)
                'saved' a save went through (the others take its date as theirs) · 'comments' the comments changed
   Nothing of this is kept: the room is empty when everybody left. Alone, or when the room cannot be joined (the
   migration not applied yet, no network), the Studio works exactly as before. */

import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL } from '../supabase';
import type { Breakpoint } from './doc';

export interface Me { id: string; email: string; name: string }
export interface Peer {
  key: string; uid: string; name: string; email: string; color: string;
  page: string; sel: string[]; bp: Breakpoint; writing: string | null; role: string; at: number;
}
export interface Cursor { key: string; x: number; y: number; page: string }

/** the people's colours (never the canvas' blue, kept for her own selection) */
export const COLORS = ['#E5484D', '#12A594', '#F76B15', '#8E4EC6', '#D6409F', '#2F9E44', '#C2851A', '#0E8A9E'];
export function colorOf(id: string): string { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]!; }
export const initials = (name: string): string => name.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
export function nameOf(email: string, first?: string): string {
  if (first && first.trim()) return first.trim();
  const l = (email.split('@')[0] ?? '').split(/[._-]/)[0] ?? '';
  return l ? l[0]!.toUpperCase() + l.slice(1) : 'Quelqu’un';
}

/** Her account, read from the session kept by the browser (no wait) */
export function me(): Me {
  try {
    const s = JSON.parse(window.localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`) ?? 'null') as { user?: { id?: string; email?: string; user_metadata?: { first_name?: string } } } | null;
    const u = s?.user; const email = (u?.email ?? '').toLowerCase();
    return { id: u?.id ?? '', email, name: nameOf(email, u?.user_metadata?.first_name) };
  } catch { return { id: '', email: '', name: 'Moi' }; }
}

export interface Room {
  key: string;
  /** what this window shows the others (merged with what it showed) */
  track: (p: Partial<Omit<Peer, 'key' | 'uid' | 'name' | 'email' | 'color' | 'at'>>) => void;
  send: (event: 'ops' | 'cur' | 'saved' | 'comments', payload: Record<string, unknown>) => void;
  leave: () => void;
}
export interface RoomHandlers {
  peers: (list: Peer[]) => void;
  event: (event: string, payload: Record<string, unknown>) => void;
  online: (on: boolean) => void;
}

/** Joins the site's room. */
export function joinRoom(site: string, who: Me, role: string, h: RoomHandlers): Room {
  const key = `${who.id.slice(0, 8) || 'x'}-${Math.random().toString(36).slice(2, 8)}`;
  let state: Omit<Peer, 'at'> = { key, uid: who.id, name: who.name, email: who.email, color: colorOf(who.id || key), page: '', sel: [], bp: 'base', writing: null, role };
  let ch: RealtimeChannel | null = null, on = false, gone = false, pending = 0;
  const push = () => {
    if (!ch || !on || gone) return;
    window.clearTimeout(pending);
    pending = window.setTimeout(() => { void ch?.track({ ...state, at: Date.now() }).catch(() => {}); }, 60);
  };
  const read = () => {
    if (!ch) return;
    const st = ch.presenceState() as Record<string, (Peer & { presence_ref?: string })[]>;
    const list: Peer[] = [];
    for (const metas of Object.values(st)) { const m = metas[metas.length - 1]; if (m && m.key !== key && typeof m.name === 'string') list.push({ key: m.key, uid: m.uid, name: m.name, email: m.email, color: m.color, page: m.page, sel: Array.isArray(m.sel) ? m.sel : [], bp: m.bp, writing: m.writing ?? null, role: m.role, at: m.at }); }
    h.peers(list.sort((a, b) => a.at - b.at));
  };
  try {
    ch = supabase().channel(`studio:${site}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key, enabled: true } } });
    ch.on('presence', { event: 'sync' }, read);
    for (const ev of ['ops', 'cur', 'saved', 'comments']) ch.on('broadcast', { event: ev }, (m: { payload?: Record<string, unknown> }) => { if (m.payload && m.payload.k !== key) h.event(ev, m.payload); });
    ch.subscribe((status) => {
      if (gone) return;
      if (status === 'SUBSCRIBED') { on = true; h.online(true); push(); }
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { on = false; h.online(false); h.peers([]); }
    });
  } catch { ch = null; }
  return {
    key,
    track: (p) => { state = { ...state, ...p }; push(); },
    send: (event, payload) => { if (ch && on && !gone) void ch.send({ type: 'broadcast', event, payload: { ...payload, k: key } }).catch(() => {}); },
    leave: () => { gone = true; window.clearTimeout(pending); if (ch) { void ch.untrack().catch(() => {}); void supabase().removeChannel(ch).catch(() => {}); } ch = null; },
  };
}
