'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { referralLink } from '@/lib/referral';
import { CONTACT_EMAIL, GAINS, STEPS, UNSURE, WHERE, agentEnabled, askAgent, guideTexts, pitch, type AgentTurn, type ModelCard } from '@/lib/ambassadorGuide';
import { approxNote, useZone, type Zone } from '@/lib/zone';
import styles from './guide.module.css';

/* L'onglet « Guide » de l'espace ambassadeur : tout pour présenter Jehre et répondre aux commerçants. À gauche, ce
   qu'il faut savoir (Jehre, les 3 options, ce que le commerçant gagne, où trouver des clients, leurs questions) ; à
   droite, l'agent Jehre à qui poser la question d'un client (avec les modèles qu'il conseille), et l'adresse où écrire. */

/** « **gras** » in the guide's texts. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** Models as small cards: the picture, the name, what it is for and the price; a tap opens the demo. */
function Models({ list, label }: { list: ModelCard[]; label: string }) {
  return (
    <ul className={styles.models} aria-label={label}>
      {list.map((m) => (
        <li key={m.slug}>
          <a href={m.href} target="_blank" rel="noopener">
            <img src={m.thumb} alt="" width={640} height={400} loading="lazy" decoding="async" />
            <span className={styles.mText}><b>{m.name}</b><span>{m.kind}</span><em>{m.price}</em></span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Guide({ code }: { code: string }) {
  const link = code ? referralLink(code) : 'https://jehre.com/compte/#inscription';
  const message = pitch(link);
  const [toast, setToast] = useState('');
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setToast(done); } catch { setToast('Copie impossible : sélectionne le texte.'); }
  };
  const [open, setOpen] = useState<number | null>(null);
  const [models, setModels] = useState(false);
  // the prices in the money of his country
  const z = useZone();
  const { ABOUT, OPTIONS, AFTER, MODEL_LIST, QUESTIONS } = guideTexts(z);
  const approx = approxNote(z);

  return (
    <div className={styles.guide}>
      <div className={styles.learn}>
        <section className={styles.card} aria-labelledby="g-jehre">
          <p className={styles.kicker}>1 · En 30 secondes</p>
          <h2 id="g-jehre">C’est quoi Jehre ?</h2>
          <ul className={styles.dots}>{ABOUT.map((t) => <li key={t}><Rich text={t} /></li>)}</ul>
        </section>

        <section className={styles.card} aria-labelledby="g-options">
          <p className={styles.kicker}>2 · Ce que tu proposes</p>
          <h2 id="g-options">Les 3 options</h2>
          <div className={styles.options}>
            {OPTIONS.map((o) => (
              <article key={o.n} className={styles.option} data-tone={o.tone}>
                <span className={styles.num}>{o.n}</span>
                <h3>{o.title}</h3>
                <p className={styles.price}>{o.price}</p>
                <p className={styles.who}>{o.who}</p>
                <p>{o.text}</p>
              </article>
            ))}
          </div>
          <p className={styles.after}><Rich text={AFTER} /></p>
          {approx ? <p className={styles.approx}>{approx}</p> : null}
          <button type="button" className={styles.more} aria-expanded={models} onClick={() => setModels((v) => !v)}>
            Voir les modèles et leurs prix <Icon name="down" size={16} />
          </button>
          {models ? <Models list={MODEL_LIST} label="Les modèles" /> : null}
        </section>

        <section className={styles.card} aria-labelledby="g-gains">
          <p className={styles.kicker}>3 · Pourquoi il dira oui</p>
          <h2 id="g-gains">Ce que le commerçant gagne</h2>
          <ul className={styles.gains}>
            {GAINS.map((g) => (
              <li key={g.title}><span className={styles.gIcon}><Icon name={g.icon} size={20} /></span><div><b>{g.title}</b><p>{g.text}</p></div></li>
            ))}
          </ul>
        </section>

        <section className={styles.card} aria-labelledby="g-find">
          <p className={styles.kicker}>4 · Passer à l’action</p>
          <h2 id="g-find">Trouver des clients</h2>
          <h3 className={styles.h3}>Où chercher</h3>
          <ul className={styles.dots}>{WHERE.map((t) => <li key={t}><Rich text={t} /></li>)}</ul>
          <h3 className={styles.h3}>Comment faire</h3>
          <ol className={styles.steps}>{STEPS.map((t) => <li key={t}><Rich text={t} /></li>)}</ol>
          <div className={styles.pitch}>
            <p>{message}</p>
            <div className={styles.acts}>
              <button type="button" className={styles.pill} data-dark onClick={() => void copy(message, 'Message copié.')}><Icon name="copy" size={16} />Copier</button>
              <a className={styles.pill} href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener"><Icon name="chat" size={16} />WhatsApp</a>
            </div>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="g-faq">
          <p className={styles.kicker}>5 · Les réponses</p>
          <h2 id="g-faq">Les questions des clients</h2>
          <ul className={styles.faq}>
            {QUESTIONS.map((x, i) => (
              <li key={x.q}>
                <button type="button" aria-expanded={open === i} aria-controls={`g-faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                  <span>{x.q}</span><Icon name={open === i ? 'minus' : 'plus'} size={18} />
                </button>
                {open === i ? <p id={`g-faq-${i}`}>{x.a}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className={styles.side}>
        <Catalogue z={z} />
        <Ask z={z} onCopy={(t, d) => void copy(t, d)} />
      </aside>
      {toast ? <Toast onDone={() => setToast('')}>{toast}</Toast> : null}
    </div>
  );
}

/** The catalogue of the models, as a PDF to send to a client, in the money he picks (his own by default). */
const MONIES: [Zone['show'], string][] = [['XOF', 'FCFA'], ['CAD', '$ CA'], ['USD', '$ US'], ['EUR', '€'], ['MAD', 'DH']];
function Catalogue({ z }: { z: Zone }) {
  const [cur, setCur] = useState<Zone['show'] | null>(null);
  const pick = cur ?? z.show;
  const href = `/catalogue/jehre-catalogue-${pick.toLowerCase()}.pdf`;
  return (
    <section className={styles.cat} aria-labelledby="g-cat">
      <div className={styles.askHead}>
        <span className={styles.bot}><Icon name="file" size={20} /></span>
        <div><h2 id="g-cat">Le catalogue</h2><p>Le PDF à envoyer à ton client.</p></div>
      </div>
      <div className={styles.monies} role="group" aria-label="Monnaie du catalogue">
        {MONIES.map(([c, label]) => <button key={c} type="button" aria-pressed={pick === c} onClick={() => setCur(c)}>{label}</button>)}
      </div>
      <a className={styles.pill} data-dark href={href} download={`Jehre-catalogue-${pick}.pdf`}><Icon name="downArrow" size={16} />Télécharger</a>
    </section>
  );
}

/** « Pose la question de ton client » : the agent Jehre (and the models it recommends), and the address to write to. */
function Ask({ z, onCopy }: { z: Zone; onCopy: (text: string, done: string) => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => { void agentEnabled().then(setEnabled); }, []);
  const [turns, setTurns] = useState<(AgentTurn & { sure?: boolean; models?: ModelCard[] })[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [turns, busy]);

  async function send() {
    const question = q.trim();
    if (!question || busy) return;
    setError(''); setBusy(true);
    const history = turns.map(({ role, text }) => ({ role, text }));
    setTurns((t) => [...t, { role: 'user', text: question }]); setQ('');
    const r = await askAgent(question, history, z);
    setBusy(false);
    if (r.ok) { setTurns((t) => [...t, { role: 'assistant', text: r.answer, sure: r.sure, models: r.models }]); setLeft(r.left); return; }
    setTurns((t) => t.slice(0, -1)); setQ(question);
    if (r.code === 'disabled') setEnabled(false);
    else setError(r.code === 'rate' ? 'Tu as posé beaucoup de questions aujourd’hui. Réessaie demain, ou écris à Jehre.'
      : r.code === 'login' ? 'Reconnecte-toi pour poser une question.'
      : 'L’agent n’a pas pu répondre. Réessaie dans un instant.');
  }

  const mail: ReactNode = (
    <div className={styles.mail}>
      <p>Ton client peut aussi écrire toutes ses questions à</p>
      <div className={styles.mailRow}>
        <b>{CONTACT_EMAIL}</b>
        <button type="button" className={styles.pill} onClick={() => onCopy(CONTACT_EMAIL, 'Adresse copiée.')}><Icon name="copy" size={16} />Copier</button>
      </div>
    </div>
  );

  return (
    <section className={styles.ask} aria-labelledby="g-ask">
      <div className={styles.askHead}>
        <span className={styles.bot}><Icon name="chat" size={20} /></span>
        <div><h2 id="g-ask">Pose la question de ton client</h2><p>L’agent Jehre te dit quoi lui répondre.</p></div>
      </div>

      {enabled === false ? (
        <p className={styles.off}>L’agent n’est pas encore activé. En attendant, envoie ton client vers l’adresse ci-dessous.</p>
      ) : (
        <>
          <div className={styles.thread} aria-live="polite">
            {turns.length === 0 && !busy ? <p className={styles.hint}>Exemple : « Il vend des chaussures, quel modèle ? »</p> : null}
            {turns.map((t, i) => (
              <div key={i} className={styles.bubble} data-role={t.role}>
                <p>{t.text}</p>
                {t.models?.length ? <Models list={t.models} label="Les modèles conseillés" /> : null}
                {t.role === 'assistant' && t.sure === false && !t.text.includes(CONTACT_EMAIL) ? <p className={styles.unsure}>{UNSURE}</p> : null}
              </div>
            ))}
            {busy ? <div className={styles.bubble} data-role="assistant" aria-label="L’agent écrit"><span className={styles.typing}><i /><i /><i /></span></div> : null}
            <div ref={end} />
          </div>
          <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <label className={styles.sr} htmlFor="g-q">La question de ton client</label>
            <textarea id="g-q" rows={2} maxLength={600} placeholder="Écris la question de ton client…" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <button type="submit" className={styles.send} disabled={!q.trim() || busy || enabled === null} aria-label="Envoyer la question"><Icon name="send" size={18} /></button>
          </form>
          {error ? <p className={styles.err} role="alert">{error}</p> : null}
          {left !== null ? <p className={styles.left}>{left} question{left > 1 ? 's' : ''} encore aujourd’hui</p> : null}
        </>
      )}
      {mail}
    </section>
  );
}
