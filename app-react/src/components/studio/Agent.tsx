'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import type { Breakpoint, SiteDoc } from '@/lib/studio/doc';
import type { StoreData } from '@/lib/studio/jehre';
import { AGENT_ERR, AGENT_OFF, AGENT_SOON, agentLaunched, agentReady, applyAgentOps, askAgent, type Proposal, type Task, type Turn } from '@/lib/studio/agent';
import { kit } from './Kit';
import a from './agent.module.css';

interface Msg { id: number; role: 'user' | 'assistant'; text: string; proposal?: Proposal | null; state?: 'open' | 'applied' | 'refused'; dropped?: number }
const QUICK: { task: Task; label: string; icon: IconName; prompt: string; needsText?: boolean }[] = [
  { task: 'ask', label: 'Expliquer', icon: 'help', prompt: 'Explique ce qui est sélectionné et comment l’améliorer.' },
  { task: 'section', label: 'Créer une section', icon: 'layers', prompt: 'Crée une section pour cette page : ' },
  { task: 'rewrite', label: 'Plus court', icon: 'text', prompt: 'Raccourcis le texte sélectionné.', needsText: true },
  { task: 'rewrite', label: 'Plus formel', icon: 'text', prompt: 'Réécris le texte sélectionné sur un ton plus formel.', needsText: true },
  { task: 'rewrite', label: 'En anglais', icon: 'globe', prompt: 'Traduis le texte sélectionné en anglais.', needsText: true },
  { task: 'seo', label: 'Référencement', icon: 'search', prompt: 'Propose un titre et une description pour le référencement de cette page.' },
  { task: 'cms', label: 'Remplir le CMS', icon: 'pages', prompt: 'Ajoute trois éléments d’exemple à la collection : ' },
  { task: 'a11y', label: 'Accessibilité', icon: 'eye', prompt: 'Corrige les alertes d’accessibilité de cette page.' },
];

/** « Agent »: a conversation in French; every change comes as a proposal (before → after) to apply (one step of
 *  « Annuler ») or refuse. */
export function AgentPanel({ siteId, doc, pageId, sel, bp, data, readOnly, change }: {
  siteId: string; doc: SiteDoc; pageId: string; sel: string[]; bp: Breakpoint; data: StoreData | null; readOnly: boolean;
  change: (fn: (d: SiteDoc) => SiteDoc) => void;
}) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [task, setTask] = useState<Task>('ask');
  const [busy, setBusy] = useState(false);
  const n = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const soon = !agentLaunched();
  useEffect(() => { if (soon) return; let on = true; void agentReady(siteId).then((r) => { if (on) setReady(r); }); return () => { on = false; }; }, [siteId, soon]);
  useEffect(() => { const el = list.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }, [msgs.length, busy]);
  const selText = sel.map((i) => doc.nodes[i]).some((x) => x?.type === 'text');

  const send = async (prompt: string, t: Task) => {
    const p = prompt.trim(); if (!p || busy || !ready) return;
    const history: Turn[] = msgs.map((m) => ({ role: m.role, text: m.text }));
    setMsgs((m) => [...m, { id: ++n.current, role: 'user', text: p }]);
    setText(''); setBusy(true);
    const r = await askAgent(siteId, doc, { task: t, prompt: p, pageId, sel, bp, history, data });
    setBusy(false); setTask('ask');
    if (!r.ok) {
      if (r.code === 'disabled') setReady(false);
      setMsgs((m) => [...m, { id: ++n.current, role: 'assistant', text: AGENT_ERR[r.code] }]);
      return;
    }
    setMsgs((m) => [...m, { id: ++n.current, role: 'assistant', text: r.reply || (r.proposal ? 'Voici ma proposition.' : '…'), proposal: r.proposal, state: r.proposal ? 'open' : undefined, dropped: r.dropped }]);
  };
  const settle = (id: number, state: 'applied' | 'refused') => setMsgs((m) => m.map((x) => (x.id === id ? { ...x, state } : x)));

  if (soon) {
    return (
      <section className={a.panel} aria-label="Agent">
        <div className={a.off} role="status"><Icon name="sparkle" size={20} /><p><strong>Agent IA</strong><br />{AGENT_SOON}</p></div>
      </section>
    );
  }
  if (ready === false) {
    return (
      <section className={a.panel} aria-label="Agent">
        <div className={a.off} role="status"><Icon name="sparkle" size={20} /><p>{AGENT_OFF}</p></div>
      </section>
    );
  }
  return (
    <section className={a.panel} aria-label="Agent">
      <div ref={list} className={a.list} aria-live="polite">
        {!msgs.length ? (
          <div className={a.hello}>
            <p>Demandez une section, un texte, un titre pour Google…</p>
            <div className={a.quick}>
              {QUICK.map((q) => (
                <button key={q.label} type="button" className={`${kit.btn} ${a.chip}`} disabled={!ready || (q.needsText && !selText)}
                  title={q.needsText && !selText ? 'Choisissez un texte' : q.label}
                  onClick={() => { if (q.prompt.endsWith(': ')) { setTask(q.task); setText(q.prompt); requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(q.prompt.length, q.prompt.length); }); } else void send(q.prompt, q.task); }}>
                  <Icon name={q.icon} size={14} />{q.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {msgs.map((m) => (
          <div key={m.id} className={a.msg} data-role={m.role}>
            <p>{m.text}</p>
            {m.proposal ? (
              <div className={a.proposal} data-state={m.state} role="group" aria-label="Proposition">
                <ul>
                  {m.proposal.rows.map((r, i) => (
                    <li key={i}>
                      <span className={a.what}>{r.label}</span>
                      {r.before !== undefined ? <del className={a.before}>{r.before}</del> : null}
                      <ins className={a.after}>{r.after}</ins>
                    </li>
                  ))}
                </ul>
                {m.dropped ? <p className={a.note}>{m.dropped} changement{m.dropped > 1 ? 's' : ''} écarté{m.dropped > 1 ? 's' : ''}.</p> : null}
                {m.state === 'open' ? (
                  <div className={a.actions}>
                    <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => settle(m.id, 'refused')}>Refuser</button>
                    <button type="button" className={`${kit.btn} ${kit.btnRainbow}`} disabled={readOnly} title={readOnly ? 'Lecture seule' : undefined}
                      onClick={() => { const ops = m.proposal!.ops; change((d) => applyAgentOps(d, ops, pageId, data)); settle(m.id, 'applied'); }}><Icon name="check" size={14} /><span>Appliquer</span></button>
                  </div>
                ) : <p className={a.done}>{m.state === 'applied' ? 'Appliqué. Ctrl Z pour annuler.' : 'Refusé.'}</p>}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <div className={a.msg} data-role="assistant"><p className={a.thinking} aria-label="L’agent réfléchit"><i>.</i><i>.</i><i>.</i></p></div> : null}
      </div>
      <form className={a.form} onSubmit={(ev) => { ev.preventDefault(); void send(text, task); }}>
        <textarea ref={field} className={kit.input} rows={2} value={text} placeholder={ready === null ? '…' : 'Écrire à l’agent'} aria-label="Écrire à l’agent" disabled={!ready} maxLength={4000}
          onChange={(ev) => setText(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); void send(text, task); } }} />
        <button type="submit" className={`${kit.btn} ${kit.btnRainbow} ${a.send}`} aria-label="Envoyer" title="Envoyer" disabled={!ready || !text.trim() || busy}><Icon name="send" size={14} /></button>
      </form>
    </section>
  );
}
