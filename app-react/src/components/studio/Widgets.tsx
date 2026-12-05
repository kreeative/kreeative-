'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import {
  cloneTree, insertNodes, removeNodes, updateNode, WIDGET_LABEL,
  type FieldKind, type FormField, type SiteDoc, type SocialKind, type StudioNode, type Widget, type WidgetPart,
} from '@/lib/studio/doc';
import { partsOf, widgetPlace } from '@/lib/studio/render';
import { whatsappNumber, type StoreData } from '@/lib/studio/jehre';
import { cleanFields, FIELD_KINDS, FIELD_LABEL, FORM_MAIL, makeField, SOCIAL_KINDS, SOCIAL_LABEL, socialUrl } from '@/lib/studio/widgets';
import { ActionMenu, Group, IconBtn, Num, Pick, Row, Seg, Switch, Text, kit } from './Kit';
import e from './editor.module.css';

type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
/** the canvas: which tab, question or slide each block shows (its own choice, never saved) */
export type Shown = Record<string, number>;

/** « Formulaire », « Onglets », « Accordéon », « Carrousel », « Compteur », « Réseaux sociaux »: what an interactive block
 *  holds and does; a part of one shows its block's settings too. */
export function WidgetGroup({ doc, n, change, data, show, setShow, onEntries, select }: {
  doc: SiteDoc; n: StudioNode; change: Change; data: StoreData | null; show: Shown; setShow: (id: string, i: number) => void; onEntries: () => void; select: (ids: string[]) => void;
}) {
  const place = widgetPlace(doc, n.id);
  if (!place) return null;
  const r = place.root, w = r.widget!;
  const setW = (patch: Partial<Widget>, key?: string) => change((d) => updateNode(d, r.id, { widget: { ...d.nodes[r.id]!.widget!, ...patch } }), key ?? null);
  const part = r.id !== n.id;
  const shown = show[r.id] ?? w.open ?? 0;
  const pick = (p: WidgetPart, word: string, none?: string) => {
    const list = partsOf(doc, r, p);
    return [...(none ? [{ value: '-1', label: none }] : []), ...list.map((x, i) => ({ value: String(i), label: `${word} ${i + 1}` }))];
  };
  /** a copy of the last tab / question / slide (and its panel), at the end */
  const addLast = (parts: WidgetPart[]) => change((d) => parts.reduce((acc, p) => {
    const list = partsOf(acc, acc.nodes[r.id]!, p); const last = list[list.length - 1]; if (!last) return acc;
    const parent = Object.values(acc.nodes).find((x) => x.children?.includes(last.id)); if (!parent) return acc;
    return insertNodes(acc, parent.id, cloneTree(acc, last.id));
  }, d));
  const removeAt = (i: number, parts: WidgetPart[]) => change((d) => removeNodes(d, parts.map((p) => partsOf(d, d.nodes[r.id]!, p)[i]?.id).filter((x): x is string => !!x)));
  const head = part ? (
    <div className={e.inline}>
      <span className={kit.hint} style={{ flex: 1 }}>Partie du bloc « {WIDGET_LABEL[w.kind]} ».</span>
      <button type="button" className={kit.btn} onClick={() => select([r.id])}>Le bloc</button>
    </div>
  ) : null;

  if (w.kind === 'form') return <FormGroup r={r} w={w} setW={setW} data={data} head={head} shown={shown} setShown={(i) => setShow(r.id, i)} onEntries={onEntries} />;
  if (w.kind === 'tabs') {
    const count = partsOf(doc, r, 'tab').length, at = Math.max(0, Math.min(count - 1, place.index >= 0 ? place.index : shown));
    return (
      <Group title="Onglets">
        {head}
        <Row label="Affiché"><Pick label="Onglet affiché" value={String(Math.max(0, Math.min(count - 1, shown)))} options={pick('tab', 'Onglet')} onChange={(v) => setShow(r.id, Number(v))} /></Row>
        <Row label="Au départ"><Pick label="Onglet ouvert au départ" value={String(w.open ?? 0)} options={pick('tab', 'Onglet')} onChange={(v) => setW({ open: Number(v) })} /></Row>
        <div className={kit.cols}>
          <button type="button" className={kit.btn} onClick={() => { addLast(['tab', 'panel']); setShow(r.id, count); }}><Icon name="plus" size={14} />Onglet</button>
          <button type="button" className={`${kit.btn} ${kit.btnDanger}`} disabled={count < 2} onClick={() => { removeAt(at, ['tab', 'panel']); setShow(r.id, Math.max(0, at - 1)); }}><Icon name="trash" size={14} />Onglet {at + 1}</button>
        </div>
        <p className={kit.hint}>Le texte des onglets se modifie sur la page.</p>
      </Group>
    );
  }
  if (w.kind === 'accordion') {
    const count = partsOf(doc, r, 'item').length, at = place.index >= 0 ? place.index : Math.max(0, shown);
    return (
      <Group title="Accordéon">
        {head}
        <Row label="Affichée"><Pick label="Question ouverte dans le canevas" value={String(Math.min(count - 1, shown))} options={pick('item', 'Question', 'Aucune')} onChange={(v) => setShow(r.id, Number(v))} /></Row>
        <Row label="Au départ"><Pick label="Question ouverte au départ" value={String(w.open ?? 0)} options={pick('item', 'Question', 'Aucune')} onChange={(v) => setW({ open: Number(v) })} /></Row>
        <Row label="Une seule"><Switch label="Une seule question ouverte à la fois" on={!!w.single} onChange={(v) => setW({ single: v || undefined })} /></Row>
        <div className={kit.cols}>
          <button type="button" className={kit.btn} onClick={() => { addLast(['item']); setShow(r.id, count); }}><Icon name="plus" size={14} />Question</button>
          <button type="button" className={`${kit.btn} ${kit.btnDanger}`} disabled={count < 2} onClick={() => removeAt(Math.min(at, count - 1), ['item'])}><Icon name="trash" size={14} />Question {Math.min(at, count - 1) + 1}</button>
        </div>
      </Group>
    );
  }
  if (w.kind === 'carousel') {
    const count = partsOf(doc, r, 'slide').length, at = place.index >= 0 ? place.index : Math.max(0, shown);
    return (
      <Group title="Carrousel">
        {head}
        <Row label="Affichée"><Pick label="Diapositive affichée" value={String(Math.max(0, Math.min(count - 1, shown)))} options={pick('slide', 'Diapositive')} onChange={(v) => setShow(r.id, Number(v))} /></Row>
        <Row label="Par vue"><Num label="Diapositives vues à la fois sur ordinateur" value={w.perView ?? 1} min={1} max={4} onChange={(v, key) => setW({ perView: v || 1 }, key ?? 'wpv')} /></Row>
        <Row label="Auto"><Num label="Défilement automatique (secondes, 0 : non)" unit="s" value={w.auto || undefined} placeholder="Non" min={0} max={30} onChange={(v, key) => setW({ auto: v || undefined }, key ?? 'wauto')} /></Row>
        <div className={kit.cols}>
          <button type="button" className={kit.btn} onClick={() => { addLast(['slide']); setShow(r.id, count); }}><Icon name="plus" size={14} />Diapositive</button>
          <button type="button" className={`${kit.btn} ${kit.btnDanger}`} disabled={count < 2} onClick={() => { removeAt(Math.min(at, count - 1), ['slide']); setShow(r.id, 0); }}><Icon name="trash" size={14} />Diapo. {Math.min(at, count - 1) + 1}</button>
        </div>
        <p className={kit.hint}>Glisser au doigt, flèches, points. Sans défilement si les animations sont réduites.</p>
      </Group>
    );
  }
  if (w.kind === 'counter') {
    return (
      <Group title="Compteur">
        <div className={kit.cols}>
          <Num label="Départ" pre="De" value={w.from ?? 0} onChange={(v, key) => setW({ from: v ?? 0 }, key ?? 'wfrom')} />
          <Num label="Arrivée" pre="À" value={w.to ?? 0} onChange={(v, key) => setW({ to: v ?? 0 }, key ?? 'wto')} />
        </div>
        <Row label="Avant"><Text label="Avant le nombre" placeholder="Rien" value={w.prefix ?? ''} onChange={(v) => setW({ prefix: v.slice(0, 12) || undefined })} /></Row>
        <Row label="Après"><Text label="Après le nombre" placeholder="+, %, ans…" value={w.suffix ?? ''} onChange={(v) => setW({ suffix: v.slice(0, 12) || undefined })} /></Row>
        <Row label="Durée"><Num label="Durée du compte" unit="ms" value={w.dur ?? 1600} min={200} max={10000} step={100} onChange={(v, key) => setW({ dur: v || 1600 }, key ?? 'wdur')} /></Row>
        <p className={kit.hint}>Il compte quand il arrive à l’écran.</p>
      </Group>
    );
  }
  if (w.kind === 'langs') {
    return (
      <Group title="Langue">
        <p className={kit.hint}>{doc.locales?.length ? `Un lien par langue : ${[doc.site?.lang || 'fr', ...doc.locales.map((l) => l.code)].join(', ')}.` : 'Ajoutez une langue : Réglages du site › Langues.'}</p>
      </Group>
    );
  }
  // links
  const links = w.links ?? [];
  if (!links.length && doc.social?.length) {
    return (
      <Group title="Réseaux sociaux">
        <p className={kit.hint}>Ceux du site : Réglages du site › Réseaux.</p>
        <button type="button" className={kit.btn} onClick={() => setW({ links: doc.social!.map((x) => ({ ...x })) })}>Personnaliser</button>
      </Group>
    );
  }
  const setLinks = (l: NonNullable<Widget['links']>) => setW({ links: l });
  const missing = SOCIAL_KINDS.filter((k) => !links.some((l) => l.kind === k));
  const wa = whatsappNumber(data?.fiche ?? null);
  return (
    <Group title="Réseaux sociaux" tool={missing.length ? <ActionMenu label="Ajouter un réseau" icon="plus" items={missing.map((k) => ({ label: SOCIAL_LABEL[k], onSelect: () => setLinks([...links, { kind: k, url: k === 'whatsapp' ? wa : '' }]) }))} /> : undefined}>
      {links.map((l, i) => (
        <div key={l.kind} className={e.linkRow}>
          <Row label={SOCIAL_LABEL[l.kind]}>
            <Text label={`${SOCIAL_LABEL[l.kind]} : nom ou lien`} placeholder={l.kind === 'whatsapp' ? 'Numéro' : '@nom ou lien'} value={l.url} onChange={(v) => setLinks(links.map((x, j) => (j === i ? { ...x, url: v.trim() } : x)))} />
          </Row>
          <IconBtn icon="trash" label={`Retirer ${SOCIAL_LABEL[l.kind]}`} onClick={() => setLinks(links.filter((_, j) => j !== i))} />
        </div>
      ))}
      <p className={kit.hint} role="status">{links.some((l) => l.url && !socialUrl(l.kind as SocialKind, l.url)) ? 'Un lien n’est pas reconnu : il ne sera pas publié.' : links.some((l) => !l.url) ? 'Un réseau vide n’est pas publié.' : 'Ouverts dans un nouvel onglet.'}</p>
    </Group>
  );
}

function FormGroup({ r, w, setW, data, head, shown, setShown, onEntries }: {
  r: StudioNode; w: Widget; setW: (p: Partial<Widget>, key?: string) => void; data: StoreData | null; head: React.ReactNode; shown: number; setShown: (i: number) => void; onEntries: () => void;
}) {
  const fields = cleanFields(w.fields);
  const [open, setOpen] = useState<string | null>(null);
  const setFields = (l: FormField[]) => setW({ fields: l });
  const patch = (id: string, p: Partial<FormField>) => setFields(fields.map((f) => (f.id === id ? { ...f, ...p } : f)));
  const move = (i: number, by: number) => { const l = [...fields]; const [x] = l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, i + by)), 0, x!); setFields(l); };
  const wa = whatsappNumber(data?.fiche ?? null);
  return (
    <>
      <Group title="Formulaire">
        {head}
        <Row label="Nom"><Text label="Nom du formulaire" value={w.name ?? r.name} onChange={(v) => setW({ name: v.trim().slice(0, 60) || undefined })} /></Row>
        <Row label="Aperçu"><Seg label="Aperçu du formulaire" value={String(shown === 1 || shown === 2 ? shown : 0)} onChange={(v) => setShown(Number(v))}
          options={[{ value: '0', label: 'Champs' }, { value: '1', label: 'Envoyé' }, { value: '2', label: 'Erreur' }]} /></Row>
      </Group>
      <Group title="Champs" tool={<ActionMenu label="Ajouter un champ" icon="plus" items={FIELD_KINDS.map((k) => ({ label: FIELD_LABEL[k], onSelect: () => { const f = makeField(k, fields); setFields([...fields, f]); setOpen(f.id); } }))} />}>
        <ul className={e.fieldList} aria-label="Champs du formulaire">
          {fields.map((f, i) => (
            <li key={f.id} data-open={open === f.id || undefined}>
              <button type="button" className={e.fieldHead} aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}>
                <b>{f.label || 'Sans titre'}{f.required ? ' *' : ''}</b><span>{FIELD_LABEL[f.kind]}</span>
              </button>
              {open === f.id ? (
                <div className={e.fieldBody}>
                  <Row label="Libellé"><Text label="Libellé du champ" value={f.label} onChange={(v) => patch(f.id, { label: v.slice(0, 80) })} /></Row>
                  <Row label="Type"><Pick label="Type du champ" value={f.kind} options={FIELD_KINDS.map((k) => ({ value: k, label: FIELD_LABEL[k] }))} onChange={(v) => patch(f.id, { kind: v as FieldKind, ...(['select', 'checkbox', 'radio'].includes(v) && !f.options?.length ? { options: ['Option 1', 'Option 2'] } : {}) })} /></Row>
                  {!['checkbox', 'radio', 'file', 'date'].includes(f.kind) ? <Row label="Indication"><Text label="Texte d’indication" placeholder="Rien" value={f.placeholder ?? ''} onChange={(v) => patch(f.id, { placeholder: v.slice(0, 120) || undefined })} /></Row> : null}
                  {['select', 'checkbox', 'radio'].includes(f.kind) ? <Row label="Choix"><Text area label="Choix, un par ligne" value={(f.options ?? []).join('\n')} onChange={(v) => patch(f.id, { options: v.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20) })} /></Row> : null}
                  <Row label="Obligatoire"><Switch label="Champ obligatoire" on={!!f.required} onChange={(v) => patch(f.id, { required: v || undefined })} /></Row>
                  <div className={e.fieldTools}>
                    <IconBtn icon="up" label="Monter" disabled={!i} onClick={() => move(i, -1)} />
                    <IconBtn icon="downArrow" label="Descendre" disabled={i === fields.length - 1} onClick={() => move(i, 1)} />
                    <span style={{ flex: 1 }} />
                    <button type="button" className={`${kit.btn} ${kit.btnDanger}`} disabled={fields.length < 2} onClick={() => { setFields(fields.filter((x) => x.id !== f.id)); setOpen(null); }}><Icon name="trash" size={14} />Supprimer</button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {fields.some((f) => f.kind === 'file') ? <p className={kit.hint}>Fichier : une photo ou un PDF, 1 Mo au plus.</p> : null}
      </Group>
      <Group title="Envoi">
        <Row label="Par e-mail"><Switch label="Recevoir par e-mail" on={!!w.mail} onChange={(v) => setW({ mail: v || undefined })} /></Row>
        {w.mail ? <p className={kit.hint}>À l’adresse de la boutique.{FORM_MAIL ? '' : ' Envoi activé bientôt : les entrées restent ici.'}</p> : null}
        <Row label="WhatsApp"><Switch label="Ouvrir WhatsApp" on={!!w.wa} onChange={(v) => setW({ wa: v || undefined })} /></Row>
        {w.wa ? (
          <>
            <Row label="Message"><Text label="Début du message WhatsApp" placeholder="Bonjour !" value={w.waText ?? ''} onChange={(v) => setW({ waText: v.slice(0, 300) || undefined })} /></Row>
            <p className={kit.hint}>{wa.length >= 8 ? `Vers +${wa}, avec les réponses.` : 'Aucun numéro : Paramètres › Boutique.'}</p>
          </>
        ) : null}
        <Row label="Réussite"><Text area label="Message une fois envoyé" value={w.success ?? ''} onChange={(v) => setW({ success: v.slice(0, 200) || undefined })} /></Row>
        <Row label="Erreur"><Text label="Message en cas d’erreur" value={w.error ?? ''} onChange={(v) => setW({ error: v.slice(0, 200) || undefined })} /></Row>
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onEntries}><Icon name="mail" size={14} />Voir les entrées</button>
        <p className={kit.hint}>Protégé contre les robots.</p>
      </Group>
    </>
  );
}
