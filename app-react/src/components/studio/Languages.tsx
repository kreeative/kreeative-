'use client';

import { useMemo, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { isPlain, type SiteDoc } from '@/lib/studio/doc';
import { cmsTexts, coverage, pageTexts, setCmsText, setNodeText, setPageTr, siteLangs } from '@/lib/studio/i18n';
import { Pick, Seg, kit } from './Kit';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;

/** « Traductions »: each text of a page (and each text field of her collections) beside its words in another
 *  language; what is still to translate is marked (it shows the default words meanwhile). */
export function Translations({ doc, change, code, setCode, pageId, onClose, onSee }: {
  doc: SiteDoc; change: Change; code: string; setCode: (c: string) => void; pageId: string; onClose: () => void; onSee: (node: string) => void;
}) {
  const langs = siteLangs(doc).filter((l) => !l.isDefault);
  const lang = langs.find((l) => l.code === code) ?? langs[0];
  const [what, setWhat] = useState<'pages' | 'cms'>('pages');
  const [only, setOnly] = useState<'todo' | 'all'>('all');
  const [pg, setPg] = useState(pageId);
  const page = doc.pages.find((p) => p.id === pg && (isPlain(p) || p.kind === 'cms')) ?? doc.pages.find(isPlain)!;
  const cov = useMemo(() => (lang ? coverage(doc, lang.code) : null), [doc, lang]);
  if (!lang || !cov) return null;
  const t = doc.tr?.[lang.code] ?? {};
  const texts = pageTexts(doc, page.id).filter((n) => only === 'all' || (!t.nodes?.[n.id] && !t.rich?.[n.id]));
  const cms = cmsTexts(doc).filter((x) => only === 'all' || !t.cms?.[x.key]);
  const pt = t.pages?.[page.id] ?? {};
  return (
    <Sheet title="Traductions" sub={lang.name} onClose={onClose} expandable defaultFull wide>
      <div className={`${kit.root} ${e.trans}`}>
        <div className={e.transBar}>
          <div className={e.transPick}><Pick label="Langue à traduire" value={lang.code} options={langs.map((l) => ({ value: l.code, label: l.name }))} onChange={setCode} /></div>
          <div className={e.transSeg}><Seg label="Contenu" value={what} onChange={setWhat} options={[{ value: 'pages', label: 'Pages' }, { value: 'cms', label: 'CMS' }]} /></div>
          <div className={e.transSeg}><Seg label="Afficher" value={only} onChange={setOnly} options={[{ value: 'all', label: 'Tout' }, { value: 'todo', label: 'À traduire' }]} /></div>
          <span className={e.transCount} role="status"><b>{cov.done} / {cov.total}</b> traduits</span>
          <div className={e.meter} aria-hidden="true"><i style={{ transform: `scaleX(${cov.total ? cov.done / cov.total : 1})` }} /></div>
        </div>
        {what === 'pages' ? (
          <>
            <div className={e.transPick}><Pick label="Page" value={page.id} options={doc.pages.filter((p) => isPlain(p) || p.kind === 'cms').map((p) => ({ value: p.id, label: p.title }))} onChange={setPg} /></div>
            <ul className={e.trList} aria-label="Textes de la page">
              <TrRow label="Nom de la page" from={page.title} value={pt.title ?? ''} onChange={(v) => change((d) => setPageTr(d, lang.code, page.id, { title: v }))} />
              <TrRow label="Description" from={page.meta?.description ?? ''} value={pt.description ?? ''} area onChange={(v) => change((d) => setPageTr(d, lang.code, page.id, { description: v }))} />
              {texts.map((n) => (
                <TrRow key={n.id} label={n.name} from={n.text ?? ''} value={t.nodes?.[n.id] ?? ''} area={(n.text ?? '').length > 60 || (n.text ?? '').includes('\n')}
                  onChange={(v) => change((d) => setNodeText(d, lang.code, n.id, v))} onSee={() => onSee(n.id)} />
              ))}
            </ul>
            {!texts.length ? <p className={kit.hint}>{only === 'todo' ? 'Tout est traduit sur cette page.' : 'Aucun texte sur cette page.'}</p> : null}
          </>
        ) : (
          <>
            <ul className={e.trList} aria-label="Textes du CMS">
              {cms.map((x) => (
                <TrRow key={x.key} label={`${x.coll.name} › ${x.label}`} from={x.text} value={t.cms?.[x.key] ?? ''} area={x.text.length > 60} onChange={(v) => change((d) => setCmsText(d, lang.code, x.key, v))} />
              ))}
            </ul>
            {!cms.length ? <p className={kit.hint}>{only === 'todo' ? 'Tout le CMS est traduit.' : 'Aucun texte dans le CMS.'}</p> : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

function TrRow({ label, from, value, onChange, area, onSee }: { label: string; from: string; value: string; onChange: (v: string) => void; area?: boolean; onSee?: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = () => { if (draft !== null && draft !== value) onChange(draft); setDraft(null); };
  const p = { className: kit.input, value: shown, placeholder: from, spellCheck: false, 'aria-label': `${label} : traduction`, onBlur: commit, onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(ev.target.value) };
  return (
    <li data-todo={!value.trim() || undefined}>
      <div className={e.trHead}>
        <span>{label}</span>
        {!value.trim() ? <em>À traduire</em> : null}
        {onSee ? <button type="button" className={e.trSee} aria-label={`Voir ${label} sur la page`} title="Voir sur la page" onClick={onSee}><Icon name="target" size={13} /></button> : null}
      </div>
      <p className={e.trFrom}>{from || '—'}</p>
      {area ? <textarea {...p} rows={3} /> : <input {...p} onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); }} />}
    </li>
  );
}
