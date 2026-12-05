'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { BREAKPOINTS, pageOf, type Breakpoint, type SiteDoc } from '@/lib/studio/doc';
import type { History } from '@/lib/studio/history';
import { Clock, diffDocs, merge, rescue, type Op } from '@/lib/studio/sync';
import { colorOf, initials, joinRoom, me as whoAmI, type Cursor, type Me, type Peer, type Room } from '@/lib/studio/collab';
import {
  addComment, deleteComment, inviteToSite, isTeam, removeFromSite, resolveComment, since, siteTeam, type Role, type StudioComment, type TeamMember,
} from '@/lib/studio/api';
import { X, type FrameApi } from './Canvas';
import { Pick, Seg, kit } from './Kit';
import c from './collab.module.css';

/* ================================================================ live editing: the room, the operations */
export interface Live {
  me: Me; peers: Peer[]; cursors: Record<string, Cursor & { at: number }>; online: boolean;
  pointer: (p: { x: number; y: number } | null) => void;
  saved: (updatedAt: string) => void;
  commentsChanged: () => void;
}
const CHUNK = 150;

/** Joins the site's room; sends this window's changes, takes the others' (into every state of the history, so
 *  « Annuler » takes back only her own changes). */
export function useLive(o: {
  id: string; role: Role; doc: SiteDoc; setHist: React.Dispatch<React.SetStateAction<History<SiteDoc> | null>>;
  saved: React.MutableRefObject<{ doc: SiteDoc | null; name: string }>; base: React.MutableRefObject<string | null>;
  pageId: string; sel: string[]; bp: Breakpoint; writing: string | null; onComments: () => void;
}): Live {
  const [who] = useState<Me>(() => whoAmI());
  const [peers, setPeers] = useState<Peer[]>([]);
  const [cursors, setCursors] = useState<Record<string, Cursor & { at: number }>>({});
  const [online, setOnline] = useState(false);
  const room = useRef<Room | null>(null);
  const clock = useRef<Clock | null>(null);
  const synced = useRef<SiteDoc>(o.doc);
  /* a change of hers not saved yet (a save of someone else does not cover it) */
  const mine = useRef(false);
  const readers = useRef<Set<string>>(new Set());
  const latest = useRef(o);
  latest.current = o;

  const takeOps = useCallback((ops: Op[]) => {
    const ck = clock.current; if (!ck) return;
    const t = ck.take(ops);
    if (!t.ops.length) return;
    synced.current = merge(synced.current, t.ops, t.keep);
    const { setHist, saved } = latest.current;
    setHist((h) => {
      if (!h) return h;
      const before = h.present;
      // a node of hers that their list of children left out stays where she put it (sent back to them as hers)
      const present = rescue(merge(before, t.ops, t.keep), before);
      // nothing of hers waiting: what they changed is theirs to save
      if (saved.current.doc === before) saved.current = { ...saved.current, doc: present };
      return { ...h, past: h.past.map((d) => merge(d, t.ops, t.keep)), future: h.future.map((d) => merge(d, t.ops, t.keep)), present };
    });
  }, []);

  useEffect(() => {
    const r = joinRoom(o.id, who, o.role, {
      peers: (list) => {
        setPeers(list); readers.current = new Set(list.filter((p) => p.role === 'lecteur').map((p) => p.key));
        setCursors((m) => { const keys = new Set(list.map((p) => p.key)); const n: typeof m = {}; for (const k of Object.keys(m)) if (keys.has(k)) n[k] = m[k]!; return n; });
      },
      online: setOnline,
      event: (ev, p) => {
        // a « Lecteur » changes nothing: what such a window would send is not taken
        if (ev === 'ops' && Array.isArray(p.ops) && !readers.current.has(String(p.k))) takeOps(p.ops as Op[]);
        else if (ev === 'cur') {
          const k = String(p.k);
          setCursors((m) => {
            if (p.x === null || typeof p.x !== 'number' || typeof p.y !== 'number') { if (!m[k]) return m; const n = { ...m }; delete n[k]; return n; }
            return { ...m, [k]: { key: k, x: p.x, y: p.y as number, page: String(p.page ?? ''), at: Date.now() } };
          });
        } else if (ev === 'saved' && typeof p.updatedAt === 'string') {
          // their save holds what she took from them: its date is hers; with nothing of hers waiting, all is saved
          latest.current.base.current = p.updatedAt;
          if (!mine.current) latest.current.setHist((h) => { if (h) latest.current.saved.current = { ...latest.current.saved.current, doc: h.present }; return h; });
        } else if (ev === 'comments') latest.current.onComments();
      },
    });
    room.current = r;
    clock.current = new Clock(r.key);
    return () => { r.leave(); room.current = null; };
  }, [o.id, o.role, who, takeOps]);

  // her changes: found by comparing with what the others have, stamped, sent (in parts when there are many)
  useEffect(() => {
    if (o.doc === synced.current) return;
    const ch = diffDocs(synced.current, o.doc);
    synced.current = o.doc;
    if (!ch.length || !clock.current) return;
    mine.current = true;
    const ops = clock.current.stamp(ch);
    for (let i = 0; i < ops.length; i += CHUNK) room.current?.send('ops', { ops: ops.slice(i, i + CHUNK) });
  }, [o.doc]);
  // where she is, what she selected, what she writes
  useEffect(() => { room.current?.track({ page: o.pageId, sel: o.sel, bp: o.bp, writing: o.writing }); }, [o.pageId, o.sel, o.bp, o.writing, online]);
  // a cursor not moved for 30 s goes (its window was closed without a word)
  useEffect(() => {
    if (!Object.keys(cursors).length) return;
    const t = window.setInterval(() => setCursors((m) => { const now = Date.now(); const n = Object.fromEntries(Object.entries(m).filter(([, v]) => now - v.at < 30000)); return Object.keys(n).length === Object.keys(m).length ? m : n; }), 5000);
    return () => window.clearInterval(t);
  }, [cursors]);

  const lastPtr = useRef(0);
  const pointer = useCallback((p: { x: number; y: number } | null) => {
    const now = Date.now();
    if (p && now - lastPtr.current < 50) return;
    lastPtr.current = now;
    room.current?.send('cur', p ? { x: p.x, y: p.y, page: latest.current.pageId } : { x: null, y: null });
  }, []);
  const saved = useCallback((updatedAt: string) => {
    if (latest.current.saved.current.doc === synced.current) mine.current = false;
    room.current?.send('saved', { updatedAt });
  }, []);
  const commentsChanged = useCallback(() => room.current?.send('comments', {}), []);
  return { me: who, peers, cursors, online, pointer, saved, commentsChanged };
}

/* ================================================================ the avatars in the top bar */
export function Avatars({ peers, me, doc, onFollow }: { peers: Peer[]; me: Me; doc: SiteDoc; onFollow: (p: Peer) => void }) {
  if (!peers.length) return null;
  // one per person (her other windows count once)
  const seen = new Set<string>();
  const list = peers.filter((p) => (seen.has(p.uid) || p.uid === me.id ? false : (seen.add(p.uid), true)));
  if (!list.length) return null;
  return (
    <div className={c.avatars} role="group" aria-label="Qui est là">
      {list.slice(0, 5).map((p) => {
        const where = doc.pages.find((x) => x.id === p.page)?.title ?? (p.page.startsWith('comp:') ? 'Composant' : '');
        return (
          <button key={p.uid} type="button" className={c.avatar} style={{ ['--c' as string]: p.color }} onClick={() => onFollow(p)}
            title={`${p.name}${where ? ` · ${where}` : ''}`} aria-label={`${p.name}${where ? `, sur ${where}` : ''}`}>
            {initials(p.name)}
          </button>
        );
      })}
      {list.length > 5 ? <span className={c.more}>+{list.length - 5}</span> : null}
    </div>
  );
}

/* ================================================================ the canvas: the others, the comments' pins */
interface Box { x: number; y: number; w: number; h: number }
export interface Draft { page: string; node: string; x: number; y: number; bp: Breakpoint }
export interface ThreadOf { root: StudioComment; replies: StudioComment[] }
export function threadsOf(list: StudioComment[]): ThreadOf[] {
  const roots = list.filter((x) => !x.parent);
  return roots.map((root) => ({ root, replies: list.filter((x) => x.parent === root.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }))
    .sort((a, b) => b.root.createdAt.localeCompare(a.root.createdAt));
}

/** Drawn inside the canvas (its pixels; sizes stay the same at every zoom): the others' cursors (100 ms between two
 *  positions), their selections in their colour with their name (« X modifie ce bloc » while they write in it), the
 *  pins of the open comments, a comment being written, a thread open. */
export function RemoteLayer(o: {
  live: Live; doc: SiteDoc; pageId: string; bp: Breakpoint; apiRef: React.MutableRefObject<FrameApi | null>;
  threads: ThreadOf[]; open: string | null; setOpen: (id: string | null) => void; draft: Draft | null; setDraft: (d: Draft | null) => void;
  team: TeamMember[]; role: Role; siteId: string; reload: () => void; showResolved: boolean;
}) {
  const { live, doc, pageId, apiRef, threads } = o;
  const here = live.peers.filter((p) => p.page === pageId);
  const pins = threads.filter((t) => t.root.page === pageId && doc.nodes[t.root.node] && (!t.root.resolved || o.showResolved || o.open === t.root.id));
  const ids = useMemo(() => [...new Set([...here.flatMap((p) => p.sel), ...here.map((p) => p.writing).filter((x): x is string => !!x), ...pins.map((t) => t.root.node), ...(o.draft ? [o.draft.node] : [])])].filter((i) => doc.nodes[i]).sort(), [here, pins, o.draft, doc]);
  const idKey = ids.join(',');
  const [rects, setRects] = useState<Partial<Record<Breakpoint, Record<string, Box>>>>({});
  // measured in each size after the frames drew the page (and again now and then: an image that loads moves things)
  useEffect(() => {
    if (!idKey) { setRects({}); return; }
    let on = true;
    const run = async () => {
      const api = apiRef.current; if (!api) return;
      const all = await Promise.all(BREAKPOINTS.map(async (b) => [b.id, await api.measure(b.id, idKey.split(','))] as const));
      if (on) setRects(Object.fromEntries(all.map(([b, r]) => [b, Object.fromEntries(Object.entries(r).filter(([, v]) => v.w > 0 || v.h > 0).map(([k, v]) => [k, { x: v.x, y: v.y, w: v.w, h: v.h }]))])));
    };
    const t = window.setTimeout(run, 120);
    const every = window.setInterval(run, 1500);
    return () => { on = false; window.clearTimeout(t); window.clearInterval(every); };
  }, [idKey, doc, pageId, apiRef]);
  const at = (b: Breakpoint, id: string): Box | undefined => rects[b]?.[id];
  const pinAt = (t: StudioComment): { b: Breakpoint; x: number; y: number }[] =>
    BREAKPOINTS.map((b) => { const r = at(b.id, t.node); return r ? { b: b.id, x: X[b.id] + r.x + t.x * r.w, y: r.y + t.y * r.h } : null; }).filter((x): x is { b: Breakpoint; x: number; y: number } => !!x);
  const openT = o.open ? pins.find((t) => t.root.id === o.open) : undefined;
  const openAt = openT ? (pinAt(openT.root).find((p) => p.b === o.bp) ?? pinAt(openT.root)[0]) : undefined;
  const draftAt = o.draft ? (() => { const r = at(o.draft.bp, o.draft.node); return r ? { x: X[o.draft.bp] + r.x + o.draft.x * r.w, y: r.y + o.draft.y * r.h } : null; })() : null;
  return (
    <div className={c.layer} aria-hidden={false}>
      {here.map((p) => BREAKPOINTS.map((b) => [...new Set([...p.sel, ...(p.writing ? [p.writing] : [])])].map((id, i) => {
        const r = at(b.id, id); if (!r) return null;
        const writing = p.writing === id;
        return (
          <div key={`${p.key}${b.id}${id}`} className={c.remoteSel} data-remote-sel={p.name} style={{ left: X[b.id] + r.x, top: r.y, width: r.w, height: r.h, ['--c' as string]: p.color }}>
            {i === 0 || writing ? <span className={c.flag} style={{ background: p.color }}>{writing ? `${p.name} modifie ce bloc` : p.name}</span> : null}
          </div>
        );
      })))}
      {pins.map((t) => pinAt(t.root).map((pt) => (
        <button key={`${t.root.id}${pt.b}`} type="button" className={c.pin} data-comment-pin={t.root.id} data-resolved={t.root.resolved || undefined} aria-pressed={o.open === t.root.id}
          aria-label={`Commentaire de ${t.root.authorName}`} style={{ left: pt.x, top: pt.y }}
          onPointerDown={(ev) => ev.stopPropagation()} onClick={(ev) => { ev.stopPropagation(); o.setDraft(null); o.setOpen(o.open === t.root.id ? null : t.root.id); }}>
          <span className={c.pinIn}><span className={c.face} style={{ background: colorOf(t.root.author) }}>{initials(t.root.authorName)}</span></span>
        </button>
      )))}
      {o.draft && draftAt ? (
        <div className={c.cardAt} style={{ left: draftAt.x, top: draftAt.y }} onPointerDown={(ev) => ev.stopPropagation()}>
          <span className={c.pin} data-draft="" style={{ position: 'absolute', left: 0, top: 0 }}><span className={c.pinIn}><span className={c.face} style={{ background: colorOf(live.me.id) }}>{initials(live.me.name)}</span></span></span>
          <div className={c.card} role="dialog" aria-label="Nouveau commentaire">
            <Composer team={o.team} me={live.me} placeholder="Ajouter un commentaire" autoFocus onCancel={() => o.setDraft(null)}
              onSend={async (body, mentions) => {
                const d = o.draft!; const r = await addComment(o.siteId, { page: d.page, node: d.node, x: d.x, y: d.y, body, parent: null, mentions });
                if (!r) return false;
                o.setDraft(null); o.reload(); live.commentsChanged(); o.setOpen(r.id);
                return true;
              }} />
          </div>
        </div>
      ) : null}
      {openT && openAt ? (
        <div className={c.cardAt} style={{ left: openAt.x, top: openAt.y }} onPointerDown={(ev) => ev.stopPropagation()}>
          <div className={c.card} role="dialog" aria-label="Commentaire">
            <Thread t={openT} live={live} team={o.team} role={o.role} siteId={o.siteId} reload={o.reload} onClose={() => o.setOpen(null)} />
          </div>
        </div>
      ) : null}
      {Object.values(live.cursors).filter((k) => k.page === pageId).map((k) => {
        const p = live.peers.find((x) => x.key === k.key); if (!p) return null;
        return (
          <div key={k.key} className={c.cursor} data-cursor={p.name} style={{ transform: `translate(${k.x}px, ${k.y}px) scale(calc(1 / var(--z)))`, ['--c' as string]: p.color }}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 1.5 15.5 8 9 9.6 6.2 16 2 1.5Z" fill={p.color} stroke="#FFFFFF" strokeWidth="1.4" strokeLinejoin="round" /></svg>
            <span className={c.cursorName}>{p.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/** a text with its @mentions in bold */
function Body({ text }: { text: string }) {
  const parts = text.split(/(@[\p{L}\p{N}_.-]+)/u);
  return <p className={c.body}>{parts.map((s, i) => (s.startsWith('@') ? <b key={i}>{s}</b> : <span key={i}>{s}</span>))}</p>;
}

/** A thread: the comment, its replies, « Répondre », « Résoudre » or « Rouvrir », « Supprimer » (hers, or the team's). */
function Thread({ t, live, team, role, siteId, reload, onClose }: { t: ThreadOf; live: Live; team: TeamMember[]; role: Role; siteId: string; reload: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const done = () => { reload(); live.commentsChanged(); };
  const mayDelete = (x: StudioComment) => x.author === live.me.email || isTeam(role);
  return (
    <div className={c.thread}>
      <div className={c.threadHead}>
        <span>{t.root.resolved ? 'Résolu' : 'Commentaire'}</span>
        <button type="button" className={`${kit.btn} ${kit.btnGhost}`} disabled={busy} onClick={async () => { setBusy(true); const ok = await resolveComment(t.root.id, !t.root.resolved); setBusy(false); if (ok) { done(); if (!t.root.resolved) onClose(); } }}>
          <Icon name={t.root.resolved ? 'refresh' : 'check'} size={14} />{t.root.resolved ? 'Rouvrir' : 'Résoudre'}
        </button>
        <button type="button" className={kit.iconbtn} aria-label="Fermer" title="Fermer" onClick={onClose}><Icon name="close" size={14} /></button>
      </div>
      <div className={c.msgs}>
        {[t.root, ...t.replies].map((x) => (
          <article key={x.id} className={c.msg}>
            <span className={c.face} style={{ background: colorOf(x.author) }} aria-hidden="true">{initials(x.authorName)}</span>
            <div>
              <div className={c.msgHead}><b>{x.authorName}</b><span>{since(x.createdAt)}</span>
                {mayDelete(x) ? <button type="button" className={c.del} aria-label="Supprimer le commentaire" title="Supprimer" onClick={async () => { if (await deleteComment(x.id)) { done(); if (x.id === t.root.id) onClose(); } }}><Icon name="trash" size={13} /></button> : null}
              </div>
              <Body text={x.body} />
            </div>
          </article>
        ))}
      </div>
      <Composer team={team} me={live.me} placeholder="Répondre" onSend={async (body, mentions) => {
        const r = await addComment(siteId, { page: t.root.page, node: t.root.node, x: t.root.x, y: t.root.y, body, parent: t.root.id, mentions });
        if (r) done();
        return !!r;
      }} />
    </div>
  );
}

/** Writing a comment: @ shows the team (the name chosen is kept as a mention); Entrée sends, Maj Entrée goes to the
 *  next line. */
function Composer({ team, me, placeholder, onSend, onCancel, autoFocus }: { team: TeamMember[]; me: Me; placeholder: string; onSend: (body: string, mentions: string[]) => Promise<boolean>; onCancel?: () => void; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [men, setMen] = useState<TeamMember[]>([]);
  const [q, setQ] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const people = team.filter((p) => p.email !== me.email);
  const shown = q === null ? [] : people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  const look = (v: string, caret: number) => { const m = /@([\p{L}\p{N}_.-]*)$/u.exec(v.slice(0, caret)); setQ(m ? m[1]! : null); setHi(0); };
  const pick = (p: TeamMember) => {
    const el = ref.current; const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([\p{L}\p{N}_.-]*)$/u, `@${p.name.replace(/\s+/g, '')} `);
    const v = before + text.slice(caret);
    caretAt.current = before.length;
    setText(v); setQ(null); setMen((m) => (m.some((x) => x.email === p.email) ? m : [...m, p]));
  };
  // the caret after the name chosen, at once (before the next key typed)
  const caretAt = useRef<number | null>(null);
  useLayoutEffect(() => { const el = ref.current, c = caretAt.current; if (el && c !== null) { caretAt.current = null; el.focus(); el.setSelectionRange(c, c); } }, [text]);
  const send = async () => {
    const body = text.trim(); if (!body || busy) return;
    setBusy(true);
    const mentions = men.filter((p) => body.includes(`@${p.name.replace(/\s+/g, '')}`)).map((p) => p.email);
    const ok = await onSend(body, mentions);
    setBusy(false);
    if (ok) { setText(''); setMen([]); }
  };
  return (
    <div className={c.composer}>
      <textarea ref={ref} className={kit.input} rows={2} value={text} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} maxLength={2000}
        onChange={(ev) => { setText(ev.target.value); look(ev.target.value, ev.target.selectionStart); }}
        onKeyDown={(ev) => {
          if (shown.length && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) { ev.preventDefault(); setHi((h) => (h + (ev.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length); return; }
          if (shown.length && (ev.key === 'Enter' || ev.key === 'Tab')) { ev.preventDefault(); pick(shown[hi]!); return; }
          if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (q !== null) setQ(null); else onCancel?.(); return; }
          if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); void send(); }
        }} />
      {shown.length ? (
        <div className={`${kit.menu} ${c.mentions}`} role="listbox" aria-label="Mentionner">
          {shown.map((p, i) => (
            <button key={p.email} type="button" role="option" aria-selected={i === hi} className={kit.item} data-hl={i === hi || undefined} onMouseDown={(ev) => { ev.preventDefault(); pick(p); }}>
              <span className={c.face} style={{ background: colorOf(p.email) }} aria-hidden="true">{initials(p.name)}</span>{p.name}<span className={c.mail}>{p.email}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className={c.composerBar}>
        {onCancel ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={onCancel}>Annuler</button> : null}
        <button type="button" className={`${kit.btn} ${kit.btnRainbow}`} disabled={!text.trim() || busy} aria-busy={busy || undefined} onClick={() => void send()}><Icon name="send" size={14} /><span>Envoyer</span></button>
      </div>
    </div>
  );
}

/* ================================================================ « Commentaires » (the right panel, with the Comment tool) */
export function CommentsPanel({ threads, doc, state, open, onOpen, filter, setFilter }: {
  threads: ThreadOf[]; doc: SiteDoc; state: 'ok' | 'off' | 'loading'; open: string | null; onOpen: (t: ThreadOf) => void;
  filter: { status: 'open' | 'resolved'; page: string }; setFilter: (f: { status: 'open' | 'resolved'; page: string }) => void;
}) {
  const list = threads.filter((t) => (filter.status === 'resolved' ? t.root.resolved : !t.root.resolved) && (!filter.page || t.root.page === filter.page));
  const pageName = (id: string) => (id.startsWith('comp:') ? 'Composant' : doc.pages.find((p) => p.id === id)?.title ?? 'Page supprimée');
  return (
    <section className={c.panel} aria-label="Commentaires">
      <header className={c.panelHead}><h2>Commentaires</h2></header>
      <div className={c.filters}>
        <Seg label="Commentaires" value={filter.status} onChange={(v) => setFilter({ ...filter, status: v })} options={[{ value: 'open', label: 'Ouverts' }, { value: 'resolved', label: 'Résolus' }]} />
        <Pick label="Page" value={filter.page} onChange={(v) => setFilter({ ...filter, page: v })} options={[{ value: '', label: 'Toutes les pages' }, ...doc.pages.map((p) => ({ value: p.id, label: p.title }))]} />
      </div>
      {state === 'off' ? <p className={c.empty}>Les commentaires ne sont pas encore activés.</p>
        : state === 'loading' ? <p className={c.empty}>…</p>
        : !list.length ? <p className={c.empty}>{filter.status === 'resolved' ? 'Aucun commentaire résolu.' : 'Aucun commentaire. Cliquez sur la page pour en ajouter un.'}</p> : (
          <ul className={c.list}>
            {list.map((t) => (
              <li key={t.root.id}>
                <button type="button" className={c.row} aria-current={open === t.root.id || undefined} onClick={() => onOpen(t)}>
                  <span className={c.face} style={{ background: colorOf(t.root.author) }} aria-hidden="true">{initials(t.root.authorName)}</span>
                  <span className={c.rowText}>
                    <span className={c.rowHead}><b>{t.root.authorName}</b><span>{since(t.root.createdAt)}</span></span>
                    <span className={c.excerpt}>{t.root.body}</span>
                    <span className={c.rowFoot}>{pageName(t.root.page)}{t.replies.length ? ` · ${t.replies.length} ${t.replies.length > 1 ? 'réponses' : 'réponse'}` : ''}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

/* ================================================================ « Partager » */
const ROLE_LABEL: Record<Role, string> = { fondatrice: 'Fondatrice', admin: 'Admin', equipe: 'Équipe', editeur: 'Éditeur', lecteur: 'Lecteur' };
export function ShareSheet({ siteId, siteName, role, onClose }: { siteId: string; siteName: string; role: Role; onClose: () => void }) {
  const [list, setList] = useState<TeamMember[] | null | 'off'>(null);
  const [email, setEmail] = useState('');
  const [as, setAs] = useState<'editeur' | 'lecteur'>('editeur');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { void siteTeam(siteId).then((l) => setList(l ?? 'off')); }, [siteId]);
  useEffect(load, [load]);
  const team = isTeam(role);
  const invite = async () => {
    const v = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { setMsg({ tone: 'err', text: 'Adresse e-mail invalide.' }); return; }
    setBusy(true); setMsg(null);
    const r = await inviteToSite(siteId, v, as);
    setBusy(false);
    if (!r.ok) { setMsg({ tone: 'err', text: r.reason === 'team' ? 'Cette personne est déjà dans l’équipe.' : r.reason === 'email' ? 'Adresse e-mail invalide.' : r.reason === 'denied' ? 'Réservé à l’équipe.' : 'L’invitation n’est pas partie. Réessayez.' }); return; }
    setEmail(''); setMsg({ tone: 'ok', text: r.mailed ? 'Invitation envoyée.' : 'Accès ajouté. Prévenez-la : l’e-mail n’est pas encore activé.' });
    load();
  };
  return (
    <Sheet title="Partager" sub={siteName} onClose={onClose}>
      <div className={`${kit.root} ${c.share}`}>
        {team ? (
          <form className={c.invite} onSubmit={(ev) => { ev.preventDefault(); void invite(); }}>
            <label className={c.lbl} htmlFor="share-mail">Inviter par e-mail</label>
            <div className={c.inviteRow}>
              <input id="share-mail" className={kit.input} type="email" inputMode="email" autoComplete="off" placeholder="nom@exemple.com" value={email} onChange={(ev) => setEmail(ev.target.value)} />
              <div className={c.rolePick}><Pick label="Rôle" value={as} onChange={(v) => setAs(v as 'editeur' | 'lecteur')} options={[{ value: 'editeur', label: 'Éditeur' }, { value: 'lecteur', label: 'Lecteur' }]} /></div>
            </div>
            <p className={c.hint}>{as === 'lecteur' ? 'Lecteur : voit le site et commente.' : 'Éditeur : modifie ce site.'}</p>
            <Button type="submit" busy={busy}>Inviter</Button>
            {msg ? <p className={c.msgLine} data-tone={msg.tone} role="status">{msg.text}</p> : null}
          </form>
        ) : <p className={c.hint}>Seule l’équipe invite.</p>}
        <h3 className={c.lbl}>Accès</h3>
        {list === 'off' ? <p className={c.empty}>Le partage n’est pas encore activé.</p> : list === null ? <p className={c.empty}>…</p> : (
          <ul className={c.people} aria-label="Accès">
            {list.map((p) => (
              <li key={p.email}>
                <span className={c.face} style={{ background: colorOf(p.email) }} aria-hidden="true">{initials(p.name)}</span>
                <span className={c.who}><b>{p.name}</b><span>{p.email}</span></span>
                <span className={c.roleTag}>{ROLE_LABEL[p.role]}{p.site && !p.joined ? ' · invité' : ''}</span>
                {p.site && team ? <button type="button" className={`${kit.btn} ${kit.btnGhost} ${kit.btnDanger}`} aria-label={`Retirer ${p.email}`} onClick={async () => { if (await removeFromSite(siteId, p.email)) load(); }}>Retirer</button> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** the page a peer is on, to follow them */
export const followPage = (doc: SiteDoc, p: Peer): string | null => (p.page && (p.page.startsWith('comp:') || pageOf(doc, p.page).id === p.page) ? p.page : null);
