'use client';

import { AccountLink } from '@/components/atlas/AccountLink';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CloudLoader } from '@/components/ui/CloudLoader';
import { Field, Select, TextArea } from '@/components/ui/Field';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Notice } from '@/components/ui/Notice';
import { openMirror } from '@/lib/atlas';
import { JEHRE_MAIL, mailCopy, POPPINS, type MailSpace } from './spaces';
import styles from './mail.module.css';

/* « Courriels », comme Gmail: the mail of one domain (a « space », ./spaces.ts: @jehre.com in Atlas, a store's own
   domain in its dashboard) sorted in folders (the received mail in three tabs), one search for all of it, each
   conversation with a person in one place (what she wrote and what went back), and « Répondu » on what was answered.
   Nothing leaves without being seen first, exactly as it will arrive. */
const Space = createContext<MailSpace>(JEHRE_MAIL);
type Box = 'principale' | 'notifications' | 'promotions' | 'indesirables' | 'envoyes' | 'automatiques';
type Status = 'a_traiter' | 'en_attente' | 'resolu';
interface Row { id: string; dir: 'in' | 'out'; box: Box; at: string; from: string; fromAddr: string; to: string[]; subject: string; peer: string; read: boolean; replied: boolean; status?: Status; assignee?: string }
interface Line { id: string; dir: 'in' | 'out'; box: Box; at: string; from: string; fromAddr: string; to: string[]; subject: string; peer: string }
interface Mail { id: string; dir: 'in' | 'out'; box: string; from: string; to: string[]; cc: string[]; replyTo: string[]; subject: string; at: string; text: string; html: string; messageId: string; status: string; files: { name: string; url: string; size: number }[] }
interface Count { box: Box; total: number; unread: number }
interface Draft { from: string; to: string; subject: string; text: string; inReplyTo: string; at?: string }

const INBOX: Box[] = ['principale', 'notifications', 'promotions'];
const TAB_LABEL: Record<Box, string> = { principale: 'Principale', notifications: 'Notifications', promotions: 'Promotions', indesirables: 'Indésirables', envoyes: 'Envoyés', automatiques: 'Automatiques' };
const TAB_ICON: Record<string, IconName> = { principale: 'mail', notifications: 'bell', promotions: 'tag' };
type Folder = 'inbox' | 'brouillons' | Box;
const FOLDERS: { id: Folder; label: string; icon: IconName }[] = [
  { id: 'inbox', label: 'Boîte de réception', icon: 'mail' },
  { id: 'brouillons', label: 'Brouillons', icon: 'file' },
  { id: 'envoyes', label: 'Envoyés', icon: 'send' },
  { id: 'automatiques', label: 'Automatiques', icon: 'refresh' },
  { id: 'indesirables', label: 'Indésirables', icon: 'alert' },
];
const MOVE: Box[] = ['principale', 'notifications', 'promotions', 'indesirables'];
const STATUS: Record<string, string> = { delivered: 'Délivré', opened: 'Ouvert', clicked: 'Lien ouvert', sent: 'Envoyé', bounced: 'Non délivré', complained: 'Signalé comme indésirable', delivery_delayed: 'En retard', queued: 'En attente', scheduled: 'Programmé' };
const NB = ' ';
const STATE: Record<Status, string> = { a_traiter: 'À traiter', en_attente: 'En attente', resolu: 'Résolu' };
const SHOW: { id: '' | Status | 'moi'; label: string }[] = [{ id: '', label: 'Toutes' }, { id: 'a_traiter', label: 'À traiter' }, { id: 'en_attente', label: 'En attente' }, { id: 'resolu', label: 'Résolues' }, { id: 'moi', label: 'À moi' }];
const who = (e: string) => e.split('@')[0]!.replace(/^./, (c) => c.toUpperCase());
/** a draft is kept in this browser as she writes: nothing is lost if the page closes (each space has its own) */
const drafts = ({ draftsKey }: MailSpace) => {
  const kept = (): Record<string, Draft> => { try { return JSON.parse(localStorage.getItem(draftsKey) || '{}') as Record<string, Draft>; } catch { return {}; } };
  const keep = (key: string, d: Draft | null) => { try { const all = kept(); if (d) all[key] = { ...d, at: new Date().toISOString() }; else delete all[key]; localStorage.setItem(draftsKey, JSON.stringify(all)); } catch { /* private mode: nothing kept */ } };
  return { kept, keep };
};
const keyOf = (d: Draft) => d.inReplyTo || (d.to && d.subject.startsWith('Re:') ? 're:' + d.to : 'nouveau');

const name = (v: string) => { const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(v); return m ? (m[1]?.trim() || m[2]!) : v; };
const address = (v: string) => { const m = /<([^>]+)>/.exec(v); return (m ? m[1]! : v).trim().toLowerCase(); };
const when = (v: string) => {
  const d = new Date(v); if (Number.isNaN(+d)) return '';
  const now = new Date();
  if (now.toDateString() === d.toDateString()) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('fr-FR', d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
};
const full = (v: string) => { const d = new Date(v); return Number.isNaN(+d) ? '' : d.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }); };
const blank = (space: MailSpace): Draft => ({ from: space.senders[0]!, to: '', subject: '', text: space.hello, inReplyTo: '' });

/** What a received e-mail may do here: never run a script, never send a form, never reach a server but for its
 *  pictures and fonts; in « Indésirables » not even its pictures (a scam learns nothing when it is opened). */
const csp = (spam: boolean) => `default-src 'none'; script-src 'none'; form-action 'none'; style-src 'unsafe-inline' https:; font-src https: data:; img-src ${spam ? 'data:' : 'https: data: cid:'}`;
const quote = (space: MailSpace, m: Mail) => `\n\n\n${space.wrote(m.at, name(m.from))}\n${(m.text || '').trim().split('\n').slice(0, 40).map((l) => `> ${l}`).join('\n')}`;

const none = () => { /* nothing to do in this space */ };
export function MailTab({ space = JEHRE_MAIL, onToast, onStore = none, onUnread = none }: { space?: MailSpace; onToast: (m: string) => void; onStore?: (storeId: string) => void; onUnread?: (n: number) => void }) {
  const { kept } = drafts(space);
  const [box, setBox] = useState<Box>('principale');
  const [show, setShow] = useState<'' | Status | 'moi'>('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [counts, setCounts] = useState<Count[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Row | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [inDrafts, setDrafts] = useState(false);
  const ask = useRef(0);

  const unreadRef = useRef(onUnread); unreadRef.current = onUnread;
  const load = useCallback(async (b: Box, s: string, p = 0, f: '' | Status | 'moi' = '', quiet = false) => {
    const n = ++ask.current;
    if (!quiet) { setBusy(true); setError(''); }
    const r = await space.call<{ mails: Row[]; more: boolean; counts: Count[] }>('mail_box', s ? { q: s, page: p } : { box: b, page: p, ...(b === 'principale' && f ? { status: f } : {}) });
    if (n !== ask.current) return;
    setBusy(false);
    if (!r.ok) { if (!quiet) setError(r.message); return; }
    setRows((x) => (p && x ? [...x, ...r.mails] : r.mails));
    setPage(p); setMore(r.more);
    if (r.counts.length) {
      const c = r.counts.map((x) => ({ ...x, total: Number(x.total), unread: Number(x.unread) }));
      setCounts(c); unreadRef.current(c.find((x) => x.box === 'principale')?.unread ?? 0);
    }
  }, [space]);
  useEffect(() => { void load(box, search, 0, show); }, [load, box, search, show]);
  // new mail arrives by itself: every 30 s, while the list is on screen (not on an older page)
  const live = !open && !draft && page === 0;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load(box, search, 0, show, true); }, 30000);
    return () => clearInterval(t);
  }, [live, load, box, search, show]);
  // the search runs as she types (a short pause), and at once with Entrée
  useEffect(() => { const t = setTimeout(() => setSearch(q.trim().length >= 2 ? q.trim() : ''), 400); return () => clearTimeout(t); }, [q]);

  const count = (b: Box) => counts.find((c) => c.box === b) ?? { box: b, total: 0, unread: 0 };
  const folder: Folder = inDrafts ? 'brouillons' : INBOX.includes(box) ? 'inbox' : box;
  const pick = (f: Folder) => {
    setQ(''); setSearch(''); setOpen(null); setDraft(null); setDrafts(f === 'brouillons');
    if (f === 'brouillons') return;
    const nb = f === 'inbox' ? 'principale' : f;
    setRows(null); setShow(''); setBox(nb);
    // the same folder again (back from « Brouillons »): nothing else changes, so it is read again here
    if (nb === box && !search && !show) void load(nb, '', 0, '');
  };
  const saved = Object.values(kept()).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
  const seen = (id: string) => setRows((x) => x?.map((m) => (m.id === id ? { ...m, read: true } : m)) ?? x);
  const sent = (to: string) => { onToast(`Courriel envoyé à ${to}.`); setDraft(null); setOpen(null); void load(box, search, 0, show); };
  const reload = () => void load(box, search, 0, show);

  let pane;
  if (draft) pane = <Compose draft={draft} onCancel={(kept) => { if (kept) onToast('Brouillon gardé.'); setDraft(null); }} onSent={sent} />;
  else if (inDrafts) pane = (
    <>
      <h2 className={styles.paneTitle}>Brouillons</h2>
      <ul className={styles.rows}>
        {saved.map((d) => (
          <li key={keyOf(d)}>
            <button type="button" className={styles.row} data-unread="" onClick={() => setDraft(d)}>
              <span className={styles.who}><span className={styles.mutedIn}>À{NB}:</span> {d.to || '(personne)'}</span>
              <span className={styles.what}><span className={styles.subj}>{d.subject || '(sans objet)'}</span><span className={styles.snip}>{d.text.replace(/\s+/g, ' ').replace(/^(Bonjour|Hello),?\s*/, '').slice(0, 120)}</span></span>
              <time className={styles.at} dateTime={d.at}>{d.at ? when(d.at) : ''}</time>
            </button>
          </li>
        ))}
        {!saved.length ? <li className={styles.empty}>Aucun brouillon. Ce que vous commencez à écrire est gardé ici.</li> : null}
      </ul>
    </>
  );
  else if (open) pane = <Thread row={open} onBack={() => { setOpen(null); reload(); }} onSeen={seen} onReply={setDraft} onToast={onToast} onStore={onStore} onMoved={(to) => { onToast(`Déplacé vers ${TAB_LABEL[to]}.`); setOpen(null); reload(); }} />;
  else pane = (
    <>
      <div className={styles.bar}>
        <label className={styles.search}>
          <Icon name="search" size={18} />
          <input type="search" placeholder="Rechercher dans les courriels" aria-label="Rechercher dans les courriels" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setSearch(q.trim()); }} />
          {q ? <button type="button" aria-label="Effacer" onClick={() => { setQ(''); setSearch(''); }}><Icon name="close" size={16} /></button> : null}
        </label>
        <button type="button" className={styles.round} aria-label="Actualiser" aria-busy={busy || undefined} onClick={reload}><Icon name="refresh" size={18} /></button>
      </div>
      {search ? <p className={styles.found}>Résultats pour « {search} » dans tous les dossiers</p> : folder === 'inbox' ? (
        <div className={styles.tabs} role="tablist" aria-label="Boîte de réception">
          {INBOX.map((b) => (
            <button key={b} type="button" role="tab" aria-selected={box === b} onClick={() => { setOpen(null); setRows(null); setShow(''); setBox(b); }}>
              <Icon name={TAB_ICON[b]!} size={18} /><span>{TAB_LABEL[b]}</span>{count(b).unread ? <small>{count(b).unread}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
      {space.followed && !search && box === 'principale' ? (
        <div className={styles.show} role="group" aria-label="Filtrer les conversations">
          {SHOW.map((x) => <button key={x.id} type="button" aria-pressed={show === x.id} onClick={() => { setRows(null); setShow(x.id); }}>{x.label}</button>)}
        </div>
      ) : null}
      {error ? <Notice tone="error" action={<Button variant="secondary" icon="refresh" onClick={reload}>Réessayer</Button>}>{error}</Notice> : null}
      {!rows && !error ? <div className={styles.wait}><CloudLoader /><p className={styles.muted}>Les courriels arrivent…</p></div> : null}
      {rows ? (
        <ul className={styles.rows} aria-busy={busy || undefined}>
          {rows.map((m) => (
            <li key={m.id}>
              <button type="button" className={styles.row} data-unread={m.read ? undefined : ''} onClick={() => setOpen(m)}>
                <span className={styles.who}>{m.dir === 'out' ? <><span className={styles.mutedIn}>À{NB}:</span> {m.peer || m.to[0]}</> : m.from}</span>
                <span className={styles.what}>
                  {search ? <em className={styles.where}>{TAB_LABEL[m.box]}</em> : null}
                  <span className={styles.subj}>{m.subject || '(sans objet)'}</span>
                  {space.followed && m.box === 'principale' && m.status && m.status !== 'a_traiter' ? <span className={styles.done}>{m.status === 'resolu' ? <Icon name="check" size={14} /> : null}{STATE[m.status]}</span>
                    : m.replied ? <span className={styles.done}><Icon name="check" size={14} />Répondu</span> : null}
                  {space.followed && m.box === 'principale' && m.assignee ? <span className={styles.done}>· {who(m.assignee)}</span> : null}
                </span>
                <time className={styles.at} dateTime={m.at}>{when(m.at)}</time>
              </button>
            </li>
          ))}
          {!rows.length && !busy ? <li className={styles.empty}>{search ? 'Aucun courriel ne correspond.' : 'Aucun courriel ici.'}</li> : null}
        </ul>
      ) : null}
      {rows && more ? <div className={styles.more}><Button variant="secondary" busy={busy} onClick={() => void load(box, search, page + 1, show)}>Plus anciens</Button></div> : null}
    </>
  );

  return (
    <Space.Provider value={space}>
    <div className={styles.mail}>
      <aside className={styles.folders}>
        <Button icon="edit" onClick={() => { setOpen(null); setDraft(kept().nouveau ?? blank(space)); }}>Nouveau courriel</Button>
        <nav className={styles.list} aria-label="Dossiers">
          {FOLDERS.map((f) => {
            const n = f.id === 'inbox' ? count('principale').unread : f.id === 'indesirables' ? count('indesirables').unread : f.id === 'brouillons' ? saved.length : 0;
            return (
              <button key={f.id} type="button" className={styles.folder} aria-current={!search && folder === f.id ? 'page' : undefined} onClick={() => pick(f.id)}>
                <Icon name={f.icon} size={18} /><span>{f.label}</span>{n ? <b>{n}</b> : null}
              </button>
            );
          })}
        </nav>
      </aside>
      <section className={styles.pane}>{pane}</section>
    </div>
    </Space.Provider>
  );
}

/** One conversation: everything written with this person, oldest first. The mail clicked and the last one are open;
 *  the others show a line, and open on a click. */
function Thread({ row, onBack, onSeen, onReply, onMoved, onToast, onStore }: { row: Row; onBack: () => void; onSeen: (id: string) => void; onReply: (d: Draft) => void; onMoved: (to: Box) => void; onToast: (m: string) => void; onStore: (storeId: string) => void }) {
  const space = useContext(Space);
  const { kept } = drafts(space);
  const alone = !['principale', 'promotions', 'envoyes'].includes(row.box) || !row.peer;
  const [lines, setLines] = useState<Line[] | null>(alone ? [row] : null);
  const [mails, setMails] = useState<Record<string, Mail | 'busy' | 'gone' | string>>({});
  const [moving, setMoving] = useState(false);
  const seenRef = useRef(onSeen); seenRef.current = onSeen;

  const get = useCallback(async (l: Line) => {
    setMails((x) => (x[l.id] ? x : { ...x, [l.id]: 'busy' }));
    const r = await space.call<{ mail: Mail }>('mail_get', { id: l.id, dir: l.dir });
    const c = r.ok ? {} : await mailCopy<Mail>(space.door, l.id);
    setMails((x) => ({ ...x, [l.id]: r.ok ? r.mail : c.mail ?? (c.expired ? 'gone' : r.message) }));
    if ((r.ok || c.mail || c.expired) && l.dir === 'in') seenRef.current(l.id);
  }, [space]);

  useEffect(() => {
    if (alone) { void get(row); return; }
    void (async () => {
      const r = await space.call<{ mails: Line[] }>('mail_thread', { peer: row.peer });
      const list = (r.ok ? r.mails : []).filter((m) => m.box !== 'notifications' && m.box !== 'indesirables');
      if (!list.some((m) => m.id === row.id)) list.push(row);
      list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      setLines(list);
      const last = list[list.length - 1]!;
      void get(row);
      if (last.id !== row.id) void get(last);
    })();
  }, [alone, row, get, space]);

  const ready = Object.values(mails).filter((m): m is Mail => typeof m === 'object');
  // the reply goes to the last message she wrote (or, in « Envoyés », to the person written to)
  const target = [...ready].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).find((m) => m.dir === 'in') ?? ready.find((m) => m.id === row.id);
  const re = (s: string) => (/^re\s*:/i.test(s) ? s : `Re: ${s}`);
  function reply() {
    // its content is gone: she can still be written to, without the quoted message
    if (!target) { onReply({ from: space.senders.find((s) => row.to.map(address).includes(`${s}@${space.domain}`)) ?? space.senders[0]!, to: row.peer, subject: re(row.subject), text: space.hello, inReplyTo: '' }); return; }
    const was = kept()[target.messageId || 're:' + row.peer];
    if (was) { onReply(was); return; }
    // from the address she wrote to (or, after a mail of ours, the one it left from)
    const mine = (list: string[]) => space.senders.find((s) => list.map(address).includes(`${s}@${space.domain}`)) ?? space.senders[0]!;
    if (target.dir === 'out') { onReply({ from: mine([target.from]), to: row.peer, subject: re(target.subject), text: space.hello, inReplyTo: '' }); return; }
    onReply({ from: mine([...target.to, ...target.cc]), to: address(target.replyTo[0] || target.from), subject: re(target.subject), text: `${space.hello}${quote(space, target)}`, inReplyTo: target.messageId });
  }
  async function move(to: Box) {
    if (to === row.box) return;
    setMoving(true);
    const r = await space.call('mail_move', { id: row.id, box: to });
    setMoving(false);
    if (!r.ok) { onToast(r.message); return; }
    onMoved(to);
  }
  const canReply = row.box !== 'automatiques' && row.box !== 'indesirables' && (!!target || (mails[row.id] === 'gone' && !!row.peer));
  const person = space.followed && !alone && /^[^@\s]+@[^@\s]+$/.test(row.peer) && !/@jehre\.com$/i.test(row.peer);

  return (
    <div className={styles.withSide} data-side={person || undefined}>
    <article className={styles.thread} aria-label="Conversation">
      <div className={styles.tools}>
        <button type="button" className={styles.round} aria-label="Retour" onClick={onBack}><Icon name="back" size={18} /></button>
        {row.dir === 'in' ? (
          <div className={styles.move} aria-busy={moving || undefined}>
            <Select label="Déplacer vers" options={MOVE.map((b) => TAB_LABEL[b])} value={TAB_LABEL[row.box]} onChange={(e) => void move(MOVE.find((b) => TAB_LABEL[b] === e.target.value) ?? row.box)} />
          </div>
        ) : null}
        {canReply ? <Button icon="send" onClick={reply}>Répondre</Button> : null}
      </div>
      <h2 className={styles.subject}>{row.subject || '(sans objet)'}</h2>
      {!lines ? <CloudLoader /> : (
        <ol className={styles.msgs}>
          {lines.map((l) => {
            const m = mails[l.id];
            if (!m) return (
              <li key={l.id}>
                <button type="button" className={styles.fold} onClick={() => void get(l)}>
                  <span className={styles.av} data-out={l.dir === 'out' || undefined}>{(l.dir === 'out' ? space.name[0]! : (l.from || '?')[0]!).toUpperCase()}</span>
                  <b>{l.dir === 'out' ? space.name : l.from}</b><span className={styles.subjSmall}>{l.subject}</span><time>{when(l.at)}</time>
                </button>
              </li>
            );
            if (m === 'busy') return <li key={l.id} className={styles.msgWait}><CloudLoader /></li>;
            if (m === 'gone') return (
              <li key={l.id} className={styles.gone}>
                <span className={styles.av} data-out={l.dir === 'out' || undefined}>{(l.dir === 'out' ? space.name[0]! : (l.from || '?')[0]!).toUpperCase()}</span>
                <p><b>{l.dir === 'out' ? space.name : l.from}</b><span>Contenu effacé : ce courriel a plus de 30 jours.</span></p><time>{when(l.at)}</time>
              </li>
            );
            if (typeof m === 'string') return <li key={l.id}><Notice tone="error">{m}</Notice></li>;
            return <li key={l.id}><Message m={m} /></li>;
          })}
        </ol>
      )}
      {canReply ? <div className={styles.replyRow}><Button variant="secondary" icon="send" onClick={reply}>Répondre</Button></div> : null}
    </article>
    {person ? <Side peer={row.peer} onToast={onToast} onStore={onStore} /> : null}
    </div>
  );
}

interface Peer {
  team: string[];
  conv: { status: Status; assignee: string; updatedAt: string | null; updatedBy: string };
  notes: { id: number; by: string; text: string; at: string }[];
  client: null | { id: string; name: string; phone: string; createdAt: string; lastSignIn: string | null; stores: { id: string; slug: string; name: string; published: boolean; plan: string; domain: string | null }[]; purchases: { model: string; amount: number; currency: string; at: string }[] };
}
const NOBODY = 'Personne';
/** Beside a conversation: where it stands, who follows it, who she is at Jehre, and the notes of the team. */
function Side({ peer, onToast, onStore }: { peer: string; onToast: (m: string) => void; onStore: (storeId: string) => void }) {
  const space = useContext(Space);
  const [p, setP] = useState<Peer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    let on = true;
    void (async () => { const r = await space.call<Peer>('mail_peer', { peer }); if (!on) return; if (r.ok) setP(r); else setError(r.message); })();
    return () => { on = false; };
  }, [peer, space]);
  async function set(what: 'status' | 'assignee' | 'note', body: Record<string, unknown>, done: string) {
    setBusy(what);
    const r = await space.call<Peer>('mail_peer_set', { peer, ...body });
    setBusy('');
    if (!r.ok) { onToast(r.message); return; }
    setP(r); onToast(done);
    if (what === 'note') setNote('');
  }
  async function account() {
    if (!p?.client) return;
    const e = await openMirror(p.client.id, p.client.name);
    if (e) onToast(e);
  }
  if (error) return <aside className={styles.side}><Notice tone="error">{error}</Notice></aside>;
  if (!p) return <aside className={styles.side}><CloudLoader /></aside>;
  const c = p.client;
  return (
    <aside className={styles.side} aria-label="Suivi de la conversation">
      <section className={styles.sideBox}>
        <h3>Suivi</h3>
        <div aria-busy={busy === 'status' || undefined}>
          <Select label="Statut" options={Object.values(STATE)} value={STATE[p.conv.status]} disabled={!!busy}
            onChange={(e) => { const s = (Object.keys(STATE) as Status[]).find((k) => STATE[k] === e.target.value); if (s && s !== p.conv.status) void set('status', { status: s }, `Conversation : ${STATE[s].toLowerCase()}.`); }} />
        </div>
        <div aria-busy={busy === 'assignee' || undefined}>
          <Select label="Suivie par" options={[NOBODY, ...p.team]} value={p.conv.assignee || NOBODY} disabled={!!busy}
            onChange={(e) => { const a = e.target.value === NOBODY ? '' : e.target.value; void set('assignee', { assignee: a }, a ? `Suivie par ${a}.` : 'Plus personne ne la suit.'); }} />
        </div>
      </section>
      <section className={styles.sideBox}>
        <h3>Chez Jehre</h3>
        {c ? (
          <>
            <p className={styles.sideWho}><b>{c.name || peer}</b><small><AccountLink id={c.id} email={peer} />{c.phone ? ` · ${c.phone}` : ''}</small><small>Compte depuis le {new Date(c.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</small></p>
            {c.stores.length ? (
              <ul className={styles.sideList}>
                {c.stores.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => onStore(s.id)} aria-label={`Ouvrir la fiche de ${s.name}`}>
                      <Icon name="store" size={18} /><span><b>{s.name}</b><small>{s.domain || `${s.slug}.store.jehre.com`} · {s.published ? 'en ligne' : 'hors ligne'}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.muted}>Pas encore de boutique.</p>}
            {c.purchases.length ? <p className={styles.muted}>{c.purchases.length} achat{c.purchases.length > 1 ? 's' : ''}, le dernier le {new Date(c.purchases[0]!.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</p> : null}
            <Button variant="secondary" icon="eye" onClick={() => void account()}>Voir son compte</Button>
          </>
        ) : <p className={styles.muted}>Pas de compte Jehre avec cette adresse.</p>}
      </section>
      <section className={styles.sideBox}>
        <h3>Notes de l’équipe</h3>
        {p.notes.length ? (
          <ol className={styles.notes}>
            {p.notes.map((n) => <li key={n.id}><p>{n.text}</p><small>{who(n.by)} · {when(n.at)}</small></li>)}
          </ol>
        ) : <p className={styles.muted}>Elle ne voit jamais ces notes.</p>}
        <TextArea label="Ajouter une note" rows={3} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        <Button variant="secondary" icon="edit" busy={busy === 'note'} disabled={!note.trim()} onClick={() => void set('note', { note: note.trim() }, 'Note ajoutée.')}>Ajouter</Button>
      </section>
    </aside>
  );
}

function Message({ m }: { m: Mail }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // its height follows its content (the pictures arrive after the text)
  const fit = () => {
    const f = frame.current, d = f?.contentDocument;
    if (!f || !d) return;
    const set = () => { f.style.height = '1px'; f.style.height = Math.max(60, d.documentElement.scrollHeight + 8) + 'px'; };
    set(); d.querySelectorAll('img').forEach((i) => i.addEventListener('load', set));
  };
  return (
    <div className={styles.msg}>
      <header className={styles.msgHead}>
        <span className={styles.av} data-out={m.dir === 'out' || undefined}>{(name(m.from) || '?')[0]!.toUpperCase()}</span>
        <span className={styles.msgWho}>
          <b>{name(m.from)} <small>{address(m.from)}</small></b>
          <small>À{NB}: {m.to.join(', ')}{m.cc.length ? ` · Copie${NB}: ${m.cc.join(', ')}` : ''}</small>
        </span>
        <span className={styles.msgAt}>
          <time dateTime={m.at}>{full(m.at)}</time>
          {m.dir === 'out' && m.status ? <small>{STATUS[m.status] ?? m.status}</small> : null}
        </span>
      </header>
      {m.html ? (
        // no script runs in it (no allow-scripts); allow-same-origin only lets this page measure its height
        <iframe ref={frame} className={styles.body} title={`Courriel : ${m.subject}`} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={`<meta http-equiv="Content-Security-Policy" content="${csp(m.box === 'indesirables')}"><base target="_blank"><style>${POPPINS}body{margin:0;overflow:hidden;font:400 14px/1.6 Poppins,Arial,Helvetica,sans-serif;color:#141414}</style>${m.html}`} onLoad={fit} />
      ) : <pre className={styles.text}>{m.text || '(vide)'}</pre>}
      {m.files.length ? (
        <ul className={styles.files} aria-label="Pièces jointes">
          {m.files.filter((f) => /^https:\/\//i.test(f.url)).map((f) => <li key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer"><Icon name="file" size={16} />{f.name}{f.size ? ` · ${Math.max(1, Math.round(f.size / 1024))}${NB}Ko` : ''}</a></li>)}
        </ul>
      ) : null}
    </div>
  );
}

/** A file joined to the e-mail: its name, its size and its content in base64. */
interface Attached { name: string; size: number; data: string }
const MAX_FILES = 5, MAX_BYTES = 15 * 1024 * 1024;
const kilo = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace('.', ',')}${NB}Mo` : `${Math.max(1, Math.round(n / 1024))}${NB}Ko`);
const read = (f: File) => new Promise<Attached>((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok({ name: f.name, size: f.size, data: String(r.result).replace(/^data:[^,]*,/, '') });
  r.onerror = () => ko(r.error);
  r.readAsDataURL(f);
});

/** Write, then see the e-mail exactly as it will arrive, then send. */
function Compose({ draft, onCancel, onSent }: { draft: Draft; onCancel: (kept: boolean) => void; onSent: (to: string) => void }) {
  const space = useContext(Space);
  const { kept, keep } = drafts(space);
  const [d, setD] = useState(draft);
  const first = useRef(draft);
  const key = keyOf(draft);
  const changed = d.to !== first.current.to || d.subject !== first.current.subject || d.text !== first.current.text || d.from !== first.current.from;
  // kept in this browser as she writes (attachments aside)
  useEffect(() => { const t = setTimeout(() => { if (changed) keep(key, d); }, 400); return () => clearTimeout(t); }, [d, key, changed]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [seen, setSeen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setSeen(false); };
  const [files, setFiles] = useState<Attached[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  async function attach(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (picker.current) picker.current.value = '';
    if (!picked.length) return;
    if (files.length + picked.length > MAX_FILES) { setError(`${MAX_FILES} pièces jointes au plus.`); return; }
    if ([...files, ...picked].reduce((a, f) => a + f.size, 0) > MAX_BYTES) { setError('Les pièces jointes dépassent 15 Mo.'); return; }
    try { const added = await Promise.all(picked.map(read)); setFiles((x) => [...x, ...added]); setError(''); setSeen(false); } catch { setError('Le fichier n’a pas pu être lu.'); }
  }
  const full = (s: string) => `${s}@${space.domain}`;
  function check() {
    if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(d.to.trim())) return 'L’adresse du destinataire n’est pas valide.';
    if (!d.subject.trim()) return 'Ajoutez un objet.';
    if (!d.text.trim()) return 'Écrivez votre message.';
    return '';
  }
  async function send() {
    setBusy(true); setError('');
    const r = await space.call('mail_send', { from: d.from, to: d.to.trim(), subject: d.subject.trim(), text: d.text, html: space.html(d.text), inReplyTo: d.inReplyTo, files: files.map((f) => ({ name: f.name, data: f.data })) });
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    keep(key, null);
    onSent(d.to.trim());
  }
  return (
    <article className={styles.thread} aria-label="Écrire un courriel">
      <div className={styles.tools}>
        <button type="button" className={styles.round} aria-label="Retour" onClick={() => { if (changed) keep(key, d); onCancel(changed || !!kept()[key]); }}><Icon name="back" size={18} /></button>
        <h2 className={styles.composeTitle}>{seen ? 'Aperçu' : d.inReplyTo ? 'Répondre' : 'Nouveau courriel'}</h2>
      </div>
      {!seen ? (
        <div className={styles.form}>
          <Select label="De" options={space.senders.map(full)} value={full(d.from)} onChange={(e) => set({ from: space.senders.find((s) => full(s) === e.target.value) ?? space.senders[0]! })} />
          <Field label="À" type="email" placeholder="prenom@exemple.com" value={d.to} onChange={(e) => set({ to: e.target.value })} />
          <Field label="Objet" value={d.subject} onChange={(e) => set({ subject: e.target.value })} />
          <TextArea label="Message" rows={12} value={d.text} onChange={(e) => set({ text: e.target.value })} />
          {files.length ? (
            <ul className={styles.files} aria-label="Pièces jointes">
              {files.map((f, i) => <li key={f.name + i}><span className={styles.chip}><Icon name="file" size={16} />{f.name} · {kilo(f.size)}<button type="button" aria-label={`Retirer ${f.name}`} onClick={() => { setFiles((x) => x.filter((_, j) => j !== i)); setSeen(false); }}><Icon name="close" size={14} /></button></span></li>)}
            </ul>
          ) : null}
          <input ref={picker} type="file" multiple hidden onChange={(e) => void attach(e.target.files)} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className={styles.acts}>
            <Button icon="eye" onClick={() => { const e = check(); setError(e); if (!e) setSeen(true); }}>Voir avant d’envoyer</Button>
            <Button variant="secondary" icon="file" onClick={() => picker.current?.click()}>Joindre un fichier</Button>
            {changed || kept()[key] ? <Button variant="secondary" icon="close" onClick={() => { keep(key, null); onCancel(false); }}>Supprimer le brouillon</Button> : null}
          </div>
        </div>
      ) : (
        <div className={styles.form}>
          <p className={styles.muted}>Tel qu’il arrivera. <b>De</b> {full(d.from)} · <b>À</b> {d.to.trim()} · <b>Objet</b> {d.subject.trim()}</p>
          <iframe className={styles.preview} title="Aperçu du courriel" sandbox="" srcDoc={space.html(d.text)} />
          {files.length ? <ul className={styles.files} aria-label="Pièces jointes">{files.map((f, i) => <li key={f.name + i}><span className={styles.chip}><Icon name="file" size={16} />{f.name} · {kilo(f.size)}</span></li>)}</ul> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className={styles.acts}>
            <Button icon="send" busy={busy} onClick={() => void send()}>Envoyer</Button>
            <Button variant="secondary" icon="edit" onClick={() => setSeen(false)}>Modifier</Button>
          </div>
        </div>
      )}
    </article>
  );
}
