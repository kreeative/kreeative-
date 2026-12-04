'use client';

import { useRef, useState } from 'react';
import { ColorField } from '@/components/ui/ColorField';
import { Icon } from '@/components/ui/Icon';
import { fontById } from '@/lib/fonts';
import { uploadPhoto, UPLOAD_ERROR } from '@/lib/media';
import { myUserId } from '@/lib/studio/api';
import {
  BREAKPOINTS, isContainer, isOverride, parentOf, resetStyle, resolveStyle, setStyle, TYPE_LABEL, updateNode,
  type Breakpoint, type SiteDoc, type Style, type StyleKey, type StudioNode,
} from '@/lib/studio/doc';
import { fontFamily, STUDIO_FONTS } from '@/lib/studio/render';
import { Group, Num, Pick, Row, Seg, Switch, Text, kit } from './Kit';
import e from './editor.module.css';

const SIZE_MODES = [{ value: 'fixed', label: 'Fixe' }, { value: 'relative', label: 'Relative' }, { value: 'fill', label: 'Remplir' }, { value: 'fit', label: 'Ajuster' }];
const TAGS = [{ value: 'h1', label: 'Titre 1 (h1)' }, { value: 'h2', label: 'Titre 2 (h2)' }, { value: 'h3', label: 'Titre 3 (h3)' }, { value: 'h4', label: 'Titre 4 (h4)' }, { value: 'h5', label: 'Titre 5 (h5)' }, { value: 'h6', label: 'Titre 6 (h6)' }, { value: 'p', label: 'Paragraphe (p)' }];
const BOX_TAGS = [{ value: 'div', label: 'Bloc (div)' }, { value: 'header', label: 'En-tête (header)' }, { value: 'section', label: 'Section (section)' }, { value: 'nav', label: 'Menu (nav)' }, { value: 'footer', label: 'Pied de page (footer)' }];
const WEIGHT_NAME: Record<number, string> = { 300: 'Léger', 400: 'Normal', 500: 'Moyen', 600: 'Demi-gras', 700: 'Gras', 800: 'Très gras', 900: 'Noir' };

/** The style of the selection, for the size being edited. A value set on Tablette or Téléphone only changes that size
 *  (a dot before its label); « Réinitialiser » brings back the bigger size's values. */
export function Inspector({ doc, sel, bp, setBp, change }: {
  doc: SiteDoc; sel: string[]; bp: Breakpoint; setBp: (b: Breakpoint) => void; change: (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
}) {
  const nodes = sel.map((i) => doc.nodes[i]).filter((n): n is StudioNode => !!n);
  const n = nodes[0];
  const overrides = bp !== 'base' ? nodes.filter((x) => x.style[bp] && Object.keys(x.style[bp]!).length).length : 0;
  const head = (
    <div className={e.inspHead}>
      <Seg label="Taille d’écran modifiée" value={bp} onChange={setBp}
        options={BREAKPOINTS.map((b) => ({ value: b.id, label: b.label, icon: b.id === 'base' ? 'desktop' as const : b.id === 'tablet' ? 'tablet' as const : 'phone' as const }))} />
      <p className={e.bpLine}>
        <span>{BREAKPOINTS.find((b) => b.id === bp)!.label}{bp === 'base' ? ' · 1200 px et plus' : bp === 'tablet' ? ' · 810 à 1199 px' : ' · moins de 810 px'}</span>
        {overrides ? <button type="button" className={`${kit.btn} ${kit.btnGhost}`} onClick={() => change((d) => resetStyle(d, sel, bp as Exclude<Breakpoint, 'base'>))}>Réinitialiser</button> : null}
      </p>
    </div>
  );
  if (!n) return <div>{head}<p className={e.nothing}>Sélectionnez un élément.</p></div>;

  const s = resolveStyle(n, bp);
  const parent = parentOf(doc, n.id);
  const ps = parent ? resolveStyle(parent, bp) : undefined;
  const ids = nodes.map((x) => x.id);
  const set = (patch: Style, key?: string) => change((d) => setStyle(d, ids, bp, patch), key ?? `style-${Object.keys(patch).join(',')}-${ids.join(',')}-${bp}`);
  const over = (k: StyleKey | StyleKey[]) => (Array.isArray(k) ? k : [k]).some((x) => nodes.some((m) => isOverride(m, bp, x)));
  const num = (label: string, k: StyleKey, o: { pre?: string; unit?: string; min?: number; max?: number; step?: number; ph?: string } = {}) => (
    <Num label={label} value={s[k] as number | undefined} pre={o.pre} unit={o.unit} min={o.min} max={o.max} step={o.step} placeholder={o.ph}
      onChange={(v, key) => set({ [k]: v } as Style, key)} />
  );
  const container = isContainer(n);
  const isPage = n.type === 'page';
  const layout = s.layout ?? 'none';
  const font = fontById(s.font ?? (isPage ? 'poppins' : undefined));
  const weights = (font ?? fontById('poppins')!).weights;

  return (
    <div key={ids.join(',')}>
      {head}
      <div className={e.selName}>
        <b>{nodes.length > 1 ? `${nodes.length} éléments` : n.name}</b><span>{TYPE_LABEL[n.type]}</span>
      </div>

      {!isPage ? (
        <Group title="Position">
          <Row label="Type" over={over('position')}>
            <Pick label="Position" value={s.position ?? 'relative'} onChange={(v) => {
              const p = v as Style['position'];
              set(p === 'relative' ? { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined } : { position: p, left: s.left ?? 0, top: s.top ?? 0 });
            }} options={[{ value: 'relative', label: 'Dans le flux' }, { value: 'absolute', label: 'Absolue' }, { value: 'fixed', label: 'Fixe à l’écran' }, { value: 'sticky', label: 'Collante' }]} />
          </Row>
          {s.position && s.position !== 'relative' ? (
            <Row label="X · Y" over={over(['left', 'top'])}><div className={kit.cols}>{num('Gauche', 'left', { pre: 'X', unit: 'px' })}{num('Haut', 'top', { pre: 'Y', unit: 'px' })}</div></Row>
          ) : null}
        </Group>
      ) : null}

      {!isPage ? (
        <Group title="Taille">
          {(['width', 'height'] as const).map((dim) => {
            const mk = dim === 'width' ? 'widthMode' : 'heightMode';
            const mode = s[mk] ?? 'fit';
            return (
              <Row key={dim} label={dim === 'width' ? 'Largeur' : 'Hauteur'} over={over([mk, dim])}>
                <div className={kit.cols}>
                  <Pick label={dim === 'width' ? 'Largeur' : 'Hauteur'} value={mode} options={SIZE_MODES} onChange={(v) => {
                    const m = v as Style['widthMode'];
                    const el = (m === 'fixed' || m === 'relative') ? (s[dim] ?? (m === 'relative' ? 100 : dim === 'width' ? 240 : 160)) : undefined;
                    set({ [mk]: m, [dim]: m === 'relative' && (s[dim] ?? 0) > 100 ? 100 : el } as Style);
                  }} />
                  {mode === 'fixed' || mode === 'relative' ? num(dim === 'width' ? 'Largeur en chiffres' : 'Hauteur en chiffres', dim, { pre: dim === 'width' ? 'L' : 'H', unit: mode === 'relative' ? '%' : 'px', min: 0 }) : <span />}
                </div>
              </Row>
            );
          })}
          <Row label="Min · Max" over={over(['minW', 'maxW', 'minH', 'maxH'])}>
            <div className={kit.cols}>{num('Largeur min', 'minW', { pre: '↤', min: 0 })}{num('Largeur max', 'maxW', { pre: '↦', min: 0 })}</div>
          </Row>
          <Row label="" over={false}>
            <div className={kit.cols}>{num('Hauteur min', 'minH', { pre: '↥', min: 0 })}{num('Hauteur max', 'maxH', { pre: '↧', min: 0 })}</div>
          </Row>
        </Group>
      ) : null}

      {container ? (
        <Group title="Mise en page">
          <Row label="Type" over={over('layout')}>
            <Seg label="Mise en page" value={layout} onChange={(v) => set({ layout: v, ...(v === 'grid' && !s.columns ? { columns: 2 } : {}), ...(v === 'stack' && !s.direction ? { direction: 'column' } : {}) })}
              options={[{ value: 'none', label: 'Libre' }, { value: 'stack', label: 'Stack' }, { value: 'grid', label: 'Grille' }]} />
          </Row>
          {layout === 'stack' ? (
            <>
              <Row label="Direction" over={over('direction')}>
                <Seg label="Direction" value={s.direction ?? 'column'} onChange={(v) => set({ direction: v })} options={[{ value: 'row', label: 'Horizontale', icon: 'arrowRight' }, { value: 'column', label: 'Verticale', icon: 'arrowDown' }]} />
              </Row>
              <Row label="Distribution" over={over('distribute')}>
                <Pick label="Distribution" value={s.distribute ?? 'start'} onChange={(v) => set({ distribute: v as Style['distribute'] })}
                  options={[{ value: 'start', label: 'Au début' }, { value: 'center', label: 'Au centre' }, { value: 'end', label: 'À la fin' }, { value: 'between', label: 'Espacés' }, { value: 'around', label: 'Autour' }]} />
              </Row>
              <Row label="Alignement" over={over('align')}>
                <Pick label="Alignement" value={s.align ?? 'start'} onChange={(v) => set({ align: v as Style['align'] })}
                  options={[{ value: 'start', label: 'Début' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Fin' }, { value: 'stretch', label: 'Étirer' }]} />
              </Row>
              <Row label="À la ligne" over={over('wrap')}><Switch label="Retour à la ligne" on={!!s.wrap} onChange={(v) => set({ wrap: v || undefined })} /></Row>
            </>
          ) : null}
          {layout === 'grid' ? (
            <>
              <Row label="Colonnes" over={over('columns')}>{num('Colonnes', 'columns', { min: 1, max: 12 })}</Row>
              <Row label="Alignement" over={over('align')}>
                <Pick label="Alignement" value={s.align ?? 'stretch'} onChange={(v) => set({ align: v as Style['align'] })}
                  options={[{ value: 'start', label: 'Début' }, { value: 'center', label: 'Centre' }, { value: 'end', label: 'Fin' }, { value: 'stretch', label: 'Étirer' }]} />
              </Row>
            </>
          ) : null}
          {layout !== 'none' ? <Row label="Espacement" over={over('gap')}>{num('Espacement', 'gap', { pre: '↔', unit: 'px', min: 0 })}</Row> : null}
          <Row label="Marges int." over={over(['padT', 'padR', 'padB', 'padL'])}>
            <div className={kit.cols4}>{num('Marge haut', 'padT', { min: 0, ph: '0' })}{num('Marge droite', 'padR', { min: 0, ph: '0' })}{num('Marge bas', 'padB', { min: 0, ph: '0' })}{num('Marge gauche', 'padL', { min: 0, ph: '0' })}</div>
          </Row>
        </Group>
      ) : null}

      {n.type !== 'text' && n.type !== 'image' ? (
        <Group title="Remplissage">
          <Row label="Couleur" over={over('fill')}><div className={e.color}><ColorField label="Remplissage" noneLabel="Aucune" value={s.fill ?? ''} onChange={(v) => set({ fill: v })} /></div></Row>
          <Row label="Image" over={over('bgImage')}><Text label="Image de fond (adresse)" placeholder="https://…" value={s.bgImage ?? ''} onChange={(v) => set({ bgImage: v.trim() || undefined })} /></Row>
          {s.bgImage ? <Row label="Ajustement" over={over('bgSize')}><Seg label="Ajustement de l’image de fond" value={s.bgSize ?? 'cover'} onChange={(v) => set({ bgSize: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }]} /></Row> : null}
        </Group>
      ) : null}

      {n.type === 'image' ? <ImageGroup n={n} s={s} set={set} over={over} change={change} /> : null}

      {n.type === 'text' || container ? (
        <Group title="Texte" open={n.type === 'text' || isPage}>
          <Row label="Police" over={over('font')}>
            <Pick label="Police" value={s.font ?? ''} placeholder="Celle du parent" onChange={(v) => set({ font: v || undefined })}
              options={[...(isPage ? [] : [{ value: '', label: 'Celle du parent' }]), ...STUDIO_FONTS.map((f) => ({ value: f.id, label: f.name, font: fontFamily(f.id) }))]} />
          </Row>
          <Row label="Graisse" over={over('weight')}>
            <Pick label="Graisse" value={String(s.weight ?? '')} placeholder="Normal" onChange={(v) => set({ weight: v ? Number(v) : undefined })}
              options={[{ value: '', label: 'Celle du parent' }, ...weights.map((w) => ({ value: String(w), label: `${WEIGHT_NAME[w] ?? w} · ${w}` }))]} />
          </Row>
          <Row label="Taille" over={over('size')}>{num('Taille du texte', 'size', { pre: 'T', unit: 'px', min: 6, max: 400 })}</Row>
          <Row label="Lettres · Ligne" over={over(['letter', 'line'])}>
            <div className={kit.cols}>{num('Interlettrage', 'letter', { pre: 'L', unit: 'px', min: -20, max: 40, step: 0.1, ph: '0' })}{num('Interligne', 'line', { pre: 'H', unit: '×', min: 0.5, max: 4, step: 0.05, ph: '1.5' })}</div>
          </Row>
          <Row label="Alignement" over={over('textAlign')}>
            <Seg label="Alignement du texte" value={s.textAlign ?? 'left'} onChange={(v) => set({ textAlign: v })}
              options={[{ value: 'left', label: 'À gauche', icon: 'alignLeft' }, { value: 'center', label: 'Centré', icon: 'alignCenter' }, { value: 'right', label: 'À droite', icon: 'alignRight' }]} />
          </Row>
          <Row label="Couleur" over={over('color')}><div className={e.color}><ColorField label="Couleur du texte" noneLabel="Celle du parent" value={s.color ?? ''} onChange={(v) => set({ color: v })} /></div></Row>
          {n.type === 'text' ? (
            <Row label="Balise"><Pick label="Balise" value={n.tag ?? 'p'} options={TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row>
          ) : null}
        </Group>
      ) : null}

      <Group title="Apparence" open={!isPage}>
        <Row label="Coins" over={over('radius')}>{num('Coins', 'radius', { pre: '◜', unit: 'px', min: 0, ph: '0' })}</Row>
        <Row label="Bordure" over={over(['borderWidth', 'borderStyle'])}>
          <div className={kit.cols}>
            {num('Épaisseur de la bordure', 'borderWidth', { pre: 'B', unit: 'px', min: 0, max: 40, ph: '0' })}
            <Seg label="Style de la bordure" value={s.borderStyle ?? 'solid'} onChange={(v) => set({ borderStyle: v })} options={[{ value: 'solid', label: 'Plein' }, { value: 'dashed', label: 'Tirets' }]} />
          </div>
        </Row>
        {s.borderWidth ? <Row label="Couleur" over={over('borderColor')}><div className={e.color}><ColorField label="Couleur de la bordure" noneLabel="Noir" value={s.borderColor ?? ''} onChange={(v) => set({ borderColor: v })} /></div></Row> : null}
        <Row label="Ombre" over={over(['shadowX', 'shadowY', 'shadowBlur'])}>
          <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>{num('Ombre X', 'shadowX', { pre: 'X', ph: '0' })}{num('Ombre Y', 'shadowY', { pre: 'Y', ph: '0' })}{num('Flou de l’ombre', 'shadowBlur', { pre: 'F', min: 0, ph: '0' })}</div>
        </Row>
        {s.shadowBlur || s.shadowX || s.shadowY ? <Row label="Couleur" over={over('shadowColor')}><div className={e.color}><ColorField label="Couleur de l’ombre" noneLabel="Gris doux" value={s.shadowColor ?? ''} onChange={(v) => set({ shadowColor: v })} /></div></Row> : null}
        <Row label="Opacité" over={over('opacity')}>{num('Opacité', 'opacity', { pre: 'O', unit: '%', min: 0, max: 100, ph: '100' })}</Row>
        {!isPage ? <Row label="Visible" over={over('visible')}><Switch label="Visible à cette taille" on={s.visible !== false} onChange={(v) => set({ visible: v ? undefined : false })} /></Row> : null}
        {container ? <Row label="Rogner" over={over('clip')}><Switch label="Rogner ce qui dépasse" on={!!s.clip} onChange={(v) => set({ clip: v || undefined })} /></Row> : null}
      </Group>

      {!isPage ? (
        <Group title="Lien" open={!!n.href}>
          <Row label="Adresse"><Text label="Lien (adresse)" placeholder="https://… ou #section" value={n.href ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { href: v.trim() || undefined }))} /></Row>
          {container ? <Row label="Balise"><Pick label="Balise" value={n.tag ?? 'div'} options={BOX_TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row> : null}
        </Group>
      ) : null}
      {parent && ps?.layout === 'none' && parent.type !== 'page' && !s.position ? <p className={e.nothing}>Astuce : dans un cadre, « Absolue » place l’élément librement.</p> : null}
    </div>
  );
}

function ImageGroup({ n, s, set, over, change }: { n: StudioNode; s: Style; set: (p: Style) => void; over: (k: StyleKey) => boolean; change: (fn: (d: SiteDoc) => SiteDoc) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function send(f: File) {
    setBusy(true); setErr('');
    const r = await uploadPhoto(f, myUserId());
    setBusy(false);
    if (r.ok) change((d) => updateNode(d, n.id, { src: r.url }));
    else setErr(UPLOAD_ERROR[r.error]);
  }
  return (
    <Group title="Image">
      <Row label="Source"><Text label="Adresse de l’image" placeholder="https://…" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row>
      <Row label="">
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : 'Envoyer une image'}</button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Choisir une image" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </Row>
      {err ? <p className={kit.hint} role="alert">{err}</p> : null}
      <Row label="Texte alt"><Text label="Texte alternatif" placeholder="Ce que montre l’image" value={n.alt ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { alt: v }))} /></Row>
      <Row label="Ajustement" over={over('fit')}>
        <Seg label="Ajustement de l’image" value={s.fit ?? 'cover'} onChange={(v) => set({ fit: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }, { value: 'fill', label: 'Étirer' }]} />
      </Row>
    </Group>
  );
}
