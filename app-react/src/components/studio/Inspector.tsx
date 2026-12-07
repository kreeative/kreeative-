'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { fontById } from '@/lib/fonts';
import {
  anchorsOf, blockOf, BREAKPOINTS, EMBED_LABEL, isContainer, isInside, isOverride, isShared, JEHRE_LABEL, pageLink, pageOf, pageRoot, parentOf, resetStyle, resolveStyle, setShared, setStyle, slugify,
  subtree, TYPE_LABEL, updateNode, VECTOR_LABEL, WIDGET_LABEL,
  type Breakpoint, type Fill, type JehreBlock, type JehreRole, type Overlay, type Pin, type Shadow, type SiteDoc, type Stroke, type Style, type StyleKey, type StudioNode, type VectorData,
} from '@/lib/studio/doc';
import { EMBED_HINT, embedSrc } from '@/lib/studio/embed';
import { iconLabel, searchIcons } from '@/lib/studio/iconNames';
import { activePromos, categoriesOf, currencyOf, productsOf, promoAmount, socialLinks, whatsappNumber, type StoreData } from '@/lib/studio/jehre';
import type { IconName } from '@/components/ui/icons';
import { fontFamily, STUDIO_FONTS } from '@/lib/studio/render';
import { a11yWarnings } from '@/lib/studio/a11y';
import {
  addTextStyle, applyTextStyle, detachInstance, detachTextStyle, instanceOf, overridesOf, resetOverride, setVariant, textStyleAt, textStyleOf,
} from '@/lib/studio/assets';
import { Group, Num, Pick, PinPicker, Row, Seg, Switch, Text, Toggles, kit } from './Kit';
import { leave, useHeight, useLatched } from '@/lib/motion';
import { ColorPick } from './Resources';
import { FillPop, fillLabel, fillPreview } from './Paint';
import { EffectsGroup } from './Effects';
import { WidgetGroup, type Shown } from './Widgets';
import { BindRow, CmsListGroup } from './CmsInspector';
import type { Rect } from './Canvas';
import e from './editor.module.css';
import pp from './paint.module.css';

/** sends a file to her storage folder (and the site's « Médias »): its address, or null (the editor says why) */
export type Upload = (f: File, kind: 'image' | 'video' | 'file') => Promise<string | null>;
export type AlignHow = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hdist' | 'vdist';

const SIZE_MODES = [{ value: 'fixed', label: 'Fixe · px' }, { value: 'relative', label: 'Relative · %' }, { value: 'fill', label: 'Remplir' }, { value: 'fit', label: 'Ajuster · auto' }];
const TAGS = [{ value: 'h1', label: 'Titre 1 (h1)' }, { value: 'h2', label: 'Titre 2 (h2)' }, { value: 'h3', label: 'Titre 3 (h3)' }, { value: 'h4', label: 'Titre 4 (h4)' }, { value: 'h5', label: 'Titre 5 (h5)' }, { value: 'h6', label: 'Titre 6 (h6)' }, { value: 'p', label: 'Paragraphe (p)' }];
const BOX_TAGS = [{ value: 'div', label: 'Bloc (div)' }, { value: 'section', label: 'Section (section)' }, { value: 'header', label: 'En-tête (header)' }, { value: 'footer', label: 'Pied de page (footer)' },
  { value: 'nav', label: 'Menu (nav)' }, { value: 'main', label: 'Principal (main)' }, { value: 'article', label: 'Article (article)' }, { value: 'button', label: 'Bouton (button)' }, { value: 'a', label: 'Lien (a)' }];
const WEIGHT_NAME: Record<number, string> = { 300: 'Léger', 400: 'Normal', 500: 'Moyen', 600: 'Demi-gras', 700: 'Gras', 800: 'Très gras', 900: 'Noir' };
const ASPECTS = [{ value: '', label: 'Libre' }, { value: '1', label: '1:1' }, { value: '1.3333', label: '4:3' }, { value: '0.75', label: '3:4' }, { value: '1.7778', label: '16:9' }, { value: '0.5625', label: '9:16' }];
const clean = <T extends object>(o: T): T | undefined => { const x = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as T; return Object.keys(x).length ? x : undefined; };

/** The style of the selection, for the size being edited. A value set on Tablette or Téléphone only changes that size
 *  (a dot before its label); « Réinitialiser » brings back the bigger size's values. The groups keep one order: Lien,
 *  Position, Taille, Mise en page, Texte, Remplissage, Contour, Effets, Superpositions, Curseur, Transformations,
 *  Section, Accessibilité, Code (what an element IS — an image, a video, a block, a shape — comes first). */
export function Inspector({ doc, sel, bp, setBp, change, data, select, pageId, onPageSettings, onCode, onEditComp, upload, selBox, reveal, onAlign, onEditPath, show, setShow, onEntries, product }: {
  doc: SiteDoc; sel: string[]; bp: Breakpoint; setBp: (b: Breakpoint) => void; change: (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
  data: StoreData | null; select: (ids: string[]) => void; pageId: string; onPageSettings: () => void;
  /** « Code »: the selected element's HTML and CSS */
  onCode: () => void;
  /** « Modifier le composant » */
  onEditComp: (compId: string) => void;
  upload: Upload;
  /** the selection's box on the canvas (a click target's size, a ratio to lock) */
  selBox: Rect | null;
  /** a group to open and show (« Ajouter un lien » of the canvas) */
  reveal: { group: string; n: number } | null;
  onAlign: (how: AlignHow) => void;
  /** « Modifier les points » of a vector */
  onEditPath: () => void;
  /** the canvas: the tab, question or slide each interactive block shows */
  show: Shown; setShow: (id: string, i: number) => void;
  /** « Entrées »: what the site's forms received */
  onEntries: () => void;
  /** « Modifier le produit »: shown first when a product card's part (or a product's page) is selected */
  product?: ReactNode;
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
  const pageBtn = (
    <Group title="Page">
      <Row label="Page"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{pageOf(doc, pageId).title}</span></Row>
      <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onPageSettings}><Icon name="gear" size={14} />Réglages de la page</button>
    </Group>
  );
  const prod = product ? <div className={e.productBar}>{product}</div> : null;
  if (!n) return <div>{head}{prod}{pageId.startsWith('comp:') ? null : pageBtn}<p className={e.nothing}>Sélectionnez un élément.</p></div>;

  const s = resolveStyle(n, bp);
  const parent = parentOf(doc, n.id);
  const ps = parent ? resolveStyle(parent, bp) : undefined;
  const ids = nodes.map((x) => x.id);
  const set = (patch: Style, key?: string) => change((d) => setStyle(d, ids, bp, patch), key ?? `style-${Object.keys(patch).join(',')}-${ids.join(',')}-${bp}`);
  const setBase = (patch: Style, key?: string) => change((d) => setStyle(d, ids, 'base', patch), key ?? `style-${Object.keys(patch).join(',')}-${ids.join(',')}-base`);
  /* an instance follows its component: only its place and size (its root), its texts, images, links, visibility */
  const inst = n.instance ? n : undefined;
  const part = !n.instance && !!n.master;
  const fixedStyle = nodes.some((x) => x.master);
  const ts = textStyleOf(doc, n.textStyle);
  const tsVals = ts ? textStyleAt(ts, bp) : {};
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
  const rv = (g: string) => (reveal?.group === g ? reveal.n : undefined);
  const one = nodes.length === 1;
  const placed = !!s.position && s.position !== 'relative';
  const free = nodes.some((x) => { const p = resolveStyle(x, bp).position; return p === 'absolute' || p === 'fixed'; });

  return (
    <div key={ids.join(',')}>
      {head}
      <div className={e.selName}>
        <b>{nodes.length > 1 ? `${nodes.length} éléments` : n.name}</b><span>{inst ? 'Instance' : n.block ? 'Bloc Jehre' : n.widget ? WIDGET_LABEL[n.widget.kind] : n.embed ? EMBED_LABEL[n.embed.kind] : n.vector ? VECTOR_LABEL[n.vector.kind] : TYPE_LABEL[n.type]}</span>
      </div>
      {prod}
      {one && (inst || part) ? <ComponentGroup doc={doc} n={n} change={change} onEditComp={onEditComp} select={select} /> : null}

      {isPage ? pageBtn : null}
      {one ? <JehreGroup doc={doc} n={n} bp={bp} change={change} data={data} select={select} /> : null}
      {one && (n.cmsList || n.cmsRole) ? <CmsListGroup doc={doc} n={n} change={change} data={data} select={select} /> : null}
      {one && !fixedStyle ? <WidgetGroup doc={doc} n={n} change={change} data={data} show={show} setShow={setShow} onEntries={onEntries} select={select} /> : null}
      {n.type === 'video' && one ? <VideoGroup n={n} change={change} upload={upload} /> : null}
      {n.type === 'embed' && one ? <EmbedGroup n={n} change={change} /> : null}
      {n.type === 'icon' && one && !fixedStyle ? <IconGroup doc={doc} n={n} s={s} set={set} over={over} change={change} /> : null}
      {n.type === 'vector' && one && !fixedStyle ? <VectorGroup n={n} change={change} onEditPath={onEditPath} /> : null}
      {n.type === 'image' && !(n.role === 'photo' && blockOf(doc, n.id)) && !fixedStyle ? <ImageGroup n={n} s={s} set={set} over={over} change={change} upload={upload}
        bind={one ? <BindRow doc={doc} n={n} pageId={pageId} data={data} change={change} prop="src" /> : null} /> : null}
      {n.type === 'image' && n.role === 'photo' && blockOf(doc, n.id) ? (
        <Group title="Image">
          <p className={kit.hint}>La photo vient du produit.</p>
          <Row label="Ajustement" over={over('fit')}>
            <Seg label="Ajustement de l’image" value={s.fit ?? 'cover'} onChange={(v) => set({ fit: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }]} />
          </Row>
          {(s.fit ?? 'cover') === 'cover' ? (
            <>
              <Row label="Position" over={over('focusY')}>
                <Seg label="Position de la photo" value={s.focusY === undefined || s.focusY === 50 ? 'c' : s.focusY === 0 ? 't' : s.focusY === 100 ? 'b' : 'x'}
                  onChange={(v) => { if (v !== 'x') set({ focusY: v === 't' ? 0 : v === 'b' ? 100 : undefined }); }}
                  options={[{ value: 't', label: 'Haut' }, { value: 'c', label: 'Centre' }, { value: 'b', label: 'Bas' }]} />
              </Row>
              <Row label="" over={over('focusY')}>
                <Num label="Position verticale de la photo" value={s.focusY ?? 50} unit="%" min={0} max={100} onChange={(v, key) => set({ focusY: v === undefined || v === 50 ? undefined : Math.max(0, Math.min(100, v)) }, key)} />
              </Row>
              <p className={kit.hint}>Le cadrage de la photo dans la case, sur ce site.</p>
            </>
          ) : null}
        </Group>
      ) : null}

      {!isPage && !n.block && !n.role && !n.part && n.widget?.kind !== 'form' && one ? <LinkGroup doc={doc} n={n} pageId={pageId} change={change} upload={upload} reveal={rv('Lien')}
        bind={<BindRow doc={doc} n={n} pageId={pageId} data={data} change={change} prop="href" />} /> : null}

      {!isPage ? (
        <Group title="Position">
          <Row label="Type" over={over('position')}>
            <Pick label="Position" value={s.position ?? 'relative'} onChange={(v) => {
              const p = v as Style['position'];
              set(p === 'relative' ? { position: undefined, left: undefined, top: undefined, right: undefined, bottom: undefined, pin: undefined } : { position: p, left: s.left ?? 0, top: s.top ?? 0 });
            }} options={[{ value: 'relative', label: 'Dans le flux' }, { value: 'absolute', label: 'Absolue' }, { value: 'fixed', label: 'Fixe à l’écran' }, { value: 'sticky', label: 'Collante' }]} />
          </Row>
          {placed ? <PinRows s={s} set={set} over={over} /> : null}
          <Row label="Aligner">
            <div className={e.alignRow} role="group" aria-label="Aligner">
              {([['left', 'alignLeft', 'Aligner à gauche'], ['hcenter', 'alignCenter', 'Centrer horizontalement'], ['right', 'alignRight', 'Aligner à droite'], ['top', 'alignTop', 'Aligner en haut'], ['vcenter', 'alignMiddle', 'Centrer verticalement'], ['bottom', 'alignBottom', 'Aligner en bas']] as [AlignHow, IconName, string][]).map(([how, icon, label]) => (
                <button key={how} type="button" className={kit.iconbtn} aria-label={label} title={`${label}${nodes.length > 1 ? ' (la sélection)' : ' (le parent)'}`} disabled={!free} onClick={() => onAlign(how)}><Icon name={icon} size={14} /></button>
              ))}
            </div>
          </Row>
          {nodes.length >= 3 ? (
            <Row label="Répartir">
              <div className={e.alignRow} role="group" aria-label="Répartir">
                <button type="button" className={kit.iconbtn} aria-label="Répartir horizontalement" title="Répartir horizontalement" disabled={!free} onClick={() => onAlign('hdist')}><Icon name="distH" size={14} /></button>
                <button type="button" className={kit.iconbtn} aria-label="Répartir verticalement" title="Répartir verticalement" disabled={!free} onClick={() => onAlign('vdist')}><Icon name="distV" size={14} /></button>
              </div>
            </Row>
          ) : null}
          {!free ? <p className={kit.hint}>Aligner : pour un élément placé (Absolue).</p> : null}
          <Row label="Visible" over={over('visible')}><Switch label="Visible à cette taille" on={s.visible !== false} onChange={(v) => set({ visible: v ? undefined : false })} /></Row>
        </Group>
      ) : null}

      {!isPage ? (
        <Group title="Taille">
          {(['width', 'height'] as const).map((dim) => {
            const mk = dim === 'width' ? 'widthMode' : 'heightMode';
            const mode = s[mk] ?? 'fit';
            const screen = dim === 'width' ? 'vw' : 'vh';
            return (
              <Row key={dim} label={dim === 'width' ? 'Largeur' : 'Hauteur'} over={over([mk, dim])}>
                <div className={kit.cols}>
                  <Pick label={dim === 'width' ? 'Largeur' : 'Hauteur'} value={mode} options={[...SIZE_MODES.slice(0, 2), { value: screen, label: `Écran · ${screen}` }, ...SIZE_MODES.slice(2)]} onChange={(v) => {
                    const m = v as Style['widthMode'];
                    const el = (m === 'fixed' || m === 'relative' || m === 'vw' || m === 'vh') ? (s[dim] ?? (m === 'fixed' ? (dim === 'width' ? 240 : 160) : 100)) : undefined;
                    set({ [mk]: m, [dim]: m !== 'fixed' && el !== undefined && el > 100 ? 100 : el } as Style);
                  }} />
                  {mode === 'fixed' || mode === 'relative' || mode === 'vw' || mode === 'vh' ? num(dim === 'width' ? 'Largeur en chiffres' : 'Hauteur en chiffres', dim, { pre: dim === 'width' ? 'L' : 'H', unit: mode === 'fixed' ? 'px' : mode === 'relative' ? '%' : mode, min: 0 }) : <span />}
                </div>
              </Row>
            );
          })}
          <Row label="Format" over={over('aspect')}>
            <div className={e.tokenRow}>
              <Pick label="Format" value={ASPECTS.find((a) => s.aspect && Math.abs(Number(a.value) - s.aspect) < 0.005)?.value ?? (s.aspect ? 'x' : '')}
                options={[...ASPECTS, ...(s.aspect && !ASPECTS.some((a) => Math.abs(Number(a.value) - s.aspect!) < 0.005) ? [{ value: 'x', label: `Verrouillé · ${Math.round(s.aspect * 100) / 100}` }] : [])]}
                onChange={(v) => { if (v === 'x') return; set(v ? { aspect: Number(v), heightMode: 'fit', height: undefined } : { aspect: undefined }); }} />
              <button type="button" className={kit.iconbtn} aria-pressed={!!s.aspect} aria-label="Garder les proportions" title="Garder les proportions" onClick={() => {
                if (s.aspect) { set({ aspect: undefined }); return; }
                const w = s.widthMode === 'fixed' && s.heightMode === 'fixed' && s.width && s.height ? s.width / s.height : selBox && selBox.h ? selBox.w / selBox.h : 1;
                set({ aspect: Math.round(w * 10000) / 10000, heightMode: 'fit', height: undefined });
              }}><Icon name={s.aspect ? 'lock' : 'unlock'} size={14} /></button>
            </div>
          </Row>
          <Row label="Min · Max" over={over(['minW', 'maxW', 'minH', 'maxH'])}>
            <div className={kit.cols}>{num('Largeur min', 'minW', { pre: '↤', min: 0 })}{num('Largeur max', 'maxW', { pre: '↦', min: 0 })}</div>
          </Row>
          <Row label="" over={false}>
            <div className={kit.cols}>{num('Hauteur min', 'minH', { pre: '↥', min: 0 })}{num('Hauteur max', 'maxH', { pre: '↧', min: 0 })}</div>
          </Row>
          {container || n.type === 'text' ? (
            <Row label="Dépassement" over={over(['overflow', 'clip'])}>
              <Seg label="Ce qui dépasse" value={s.overflow ?? (s.clip ? 'hidden' : 'visible')} onChange={(v) => set({ overflow: v === 'visible' ? undefined : v, clip: undefined })}
                options={[{ value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Masqué' }, { value: 'scroll', label: 'Défiler' }]} />
            </Row>
          ) : null}
          {s.overflow === 'scroll' ? <p className={e.warn} role="status"><Icon name="alert" size={13} />Défile à l’intérieur : à éviter sur téléphone.</p> : null}
        </Group>
      ) : null}

      {container && !fixedStyle ? (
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

      {(n.type === 'text' || container) && !fixedStyle ? (
        <Group title="Texte" open={n.type === 'text' || isPage}>
          {n.type === 'text' && one ? <BindRow doc={doc} n={n} pageId={pageId} data={data} change={change} prop="text" /> : null}
          {n.type === 'text' && one ? (
            <Row label="Style">
              <div className={e.tokenRow}>
                <Pick label="Style de texte" value={n.textStyle && ts ? n.textStyle : ''} placeholder="Aucun" onChange={(v) => {
                  if (v === '__new') { const r = addTextStyle(doc, n); change(() => applyTextStyle(r.doc, [n.id], r.id)); return; }
                  change((d) => (v ? applyTextStyle(d, ids, v) : detachTextStyle(d, ids)));
                }} options={[{ value: '', label: 'Aucun' }, ...(doc.textStyles ?? []).map((t) => ({ value: t.id, label: t.name, font: fontFamily(t.font) })), { value: '__new', label: 'Nouveau style depuis ce texte' }]} />
                {ts ? <button type="button" className={kit.iconbtn} aria-label="Détacher le style" title="Détacher le style" onClick={() => change((d) => detachTextStyle(d, ids))}><Icon name="link" size={14} /></button> : null}
              </div>
            </Row>
          ) : null}
          <Row label="Police" over={over('font')}>
            <Pick label="Police" value={s.font ?? ''} placeholder={ts ? STUDIO_FONTS.find((f) => f.id === tsVals.font)?.name ?? 'Du style' : 'Celle du parent'} onChange={(v) => set({ font: v || undefined })}
              options={[...(isPage ? [] : [{ value: '', label: 'Celle du parent' }]), ...STUDIO_FONTS.map((f) => ({ value: f.id, label: f.name, font: fontFamily(f.id) }))]} />
          </Row>
          <Row label="Graisse" over={over('weight')}>
            <Pick label="Graisse" value={String(s.weight ?? '')} placeholder="Normal" onChange={(v) => set({ weight: v ? Number(v) : undefined })}
              options={[{ value: '', label: 'Celle du parent' }, ...weights.map((w) => ({ value: String(w), label: `${WEIGHT_NAME[w] ?? w} · ${w}` }))]} />
          </Row>
          <Row label="Taille" over={over('size')}>{num('Taille du texte', 'size', { pre: 'T', unit: 'px', min: 6, max: 400, ph: tsVals.size !== undefined ? String(tsVals.size) : undefined })}</Row>
          <Row label="Lettres · Ligne" over={over(['letter', 'line'])}>
            <div className={kit.cols}>{num('Interlettrage', 'letter', { pre: 'L', unit: 'px', min: -20, max: 40, step: 0.1, ph: String(tsVals.letter ?? 0) })}{num('Interligne', 'line', { pre: 'H', unit: '×', min: 0.5, max: 4, step: 0.05, ph: String(tsVals.line ?? 1.5) })}</div>
          </Row>
          <Row label="Alignement" over={over('textAlign')}>
            <Seg label="Alignement du texte" value={s.textAlign ?? 'left'} onChange={(v) => set({ textAlign: v })}
              options={[{ value: 'left', label: 'À gauche', icon: 'alignLeft' }, { value: 'center', label: 'Centré', icon: 'alignCenter' }, { value: 'right', label: 'À droite', icon: 'alignRight' }]} />
          </Row>
          <Row label="Couleur" over={over('color')}><ColorPick doc={doc} label="Couleur du texte" noneLabel={ts ? 'Celle du style' : 'Celle du parent'} value={s.color} onChange={(v, key) => set({ color: v }, key)} /></Row>
          <Row label="Forme" over={over(['italic', 'deco', 'caps'])}>
            <Toggles label="Forme du texte" items={[
              { label: 'Italique', icon: 'italic', on: !!s.italic, onChange: (v) => set({ italic: v || undefined }) },
              { label: 'Souligné', icon: 'underline', on: s.deco === 'underline', onChange: (v) => set({ deco: v ? 'underline' : undefined }) },
              { label: 'Barré', icon: 'strike', on: s.deco === 'line-through', onChange: (v) => set({ deco: v ? 'line-through' : undefined }) },
              { label: 'Majuscules', text: 'AB', on: s.caps === 'upper', onChange: (v) => set({ caps: v ? 'upper' : undefined }) },
              { label: 'Petites capitales', text: 'Ab', on: s.caps === 'small', onChange: (v) => set({ caps: v ? 'small' : undefined }) },
            ]} />
          </Row>
          {n.type === 'text' ? (
            <>
              <Row label="Équilibré" over={over('balance')}><Switch label="Lignes équilibrées" on={!!s.balance} onChange={(v) => set({ balance: v || undefined })} /></Row>
              <Row label="Lignes max" over={over('maxLines')}>{num('Lignes au plus', 'maxLines', { pre: '≡', min: 1, max: 20, ph: 'Toutes' })}</Row>
              <Row label="Balise"><Pick label="Balise" value={n.tag ?? 'p'} options={TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row>
              {!n.role ? <p className={kit.hint}>Double-clic : gras, italique, lien, listes, citation.</p> : null}
            </>
          ) : null}
          {ts ? <p className={kit.hint}>Style « {ts.name} » : vos valeurs ici passent devant.</p> : null}
        </Group>
      ) : null}

      {n.type !== 'text' && n.type !== 'image' && n.type !== 'icon' && n.type !== 'embed' && !fixedStyle ? (
        <FillGroup doc={doc} s={s} set={set} over={over} upload={upload} />
      ) : null}

      {!fixedStyle && n.type !== 'page' ? <StrokeGroup doc={doc} n={n} s={s} set={set} over={over} /> : null}

      {!isPage && !fixedStyle ? (
        <EffectsGroup doc={doc} n={n} s={s} base={resolveStyle(n, 'base')} bp={bp} set={set} setBase={setBase} over={over}
          visual={<VisualRows doc={doc} n={n} s={s} set={set} over={over} />} visualOn={s.opacity !== undefined || !!s.radius || !!s.radii || !!s.shadows?.length || !!s.shadowBlur || !!s.blur || !!s.backdrop} />
      ) : null}
      {inst && !part ? <Group title="Apparence"><Row label="Visible" over={over('visible')}><Switch label="Visible à cette taille" on={s.visible !== false} onChange={(v) => set({ visible: v ? undefined : false })} /></Row></Group> : null}

      {!isPage && one && !part ? <OverlayGroup doc={doc} n={n} pageId={pageId} change={change} /> : null}
      {!isPage && !fixedStyle ? <CursorGroup s={s} set={set} over={over} upload={upload} /> : null}
      {!isPage && !fixedStyle ? <TransformGroup s={s} set={set} over={over} /> : null}

      {!isPage && one && !n.role && !part ? <PlaceGroup doc={doc} n={n} pageId={pageId} change={change} /> : null}
      {one ? <A11yGroup doc={doc} n={n} bp={bp} change={change} box={selBox} container={container && !isPage && !fixedStyle} /> : null}
      {!isPage && one ? (
        <Group title="Code" open={false}>
          <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onCode}><Icon name="text" size={14} />Voir le code</button>
          <p className={kit.hint}>Son HTML et son CSS, en lecture seule.</p>
        </Group>
      ) : null}
      {parent && ps?.layout === 'none' && parent.type !== 'page' && !s.position ? <p className={e.nothing}>Astuce : dans un cadre, « Absolue » place l’élément librement.</p> : null}
    </div>
  );
}

type SetStyle = (p: Style, key?: string) => void;
type Over = (k: StyleKey | StyleKey[]) => boolean;

/* ------------------------------------------------------------------ « Position »: the pin of a placed element */
function PinRows({ s, set, over }: { s: Style; set: SetStyle; over: Over }) {
  const pin = s.pin ?? 'tl';
  const v = pin[0], h = pin[1];
  const choose = (np: string) => {
    const nv = np[0], nh = np[1];
    const patch: Style = { pin: np === 'tl' ? undefined : np as Pin };
    if (nh === 'l') { patch.left = s.left ?? 0; patch.right = undefined; } else if (nh === 'c') { patch.left = 0; patch.right = undefined; } else { patch.right = s.right ?? 0; patch.left = undefined; }
    if (nv === 't') { patch.top = s.top ?? 0; patch.bottom = undefined; } else if (nv === 'm') { patch.top = 0; patch.bottom = undefined; } else { patch.bottom = s.bottom ?? 0; patch.top = undefined; }
    set(patch);
  };
  const xk: StyleKey = h === 'r' ? 'right' : 'left', yk: StyleKey = v === 'b' ? 'bottom' : 'top';
  return (
    <>
      <Row label="Ancrage" over={over('pin')}>
        <div className={e.pinRow}>
          <PinPicker label="Ancrage" value={pin} onChange={choose} />
          <div className={e.pinNums}>
            <Num label={h === 'r' ? 'Droite' : h === 'c' ? 'Décalage horizontal' : 'Gauche'} pre={h === 'r' ? 'D' : 'X'} unit="px" value={s[xk] as number | undefined} placeholder="0" onChange={(val, key) => set({ [xk]: val ?? 0 } as Style, key)} />
            <Num label={v === 'b' ? 'Bas' : v === 'm' ? 'Décalage vertical' : 'Haut'} pre={v === 'b' ? 'B' : 'Y'} unit="px" value={s[yk] as number | undefined} placeholder="0" onChange={(val, key) => set({ [yk]: val ?? 0 } as Style, key)} />
          </div>
        </div>
      </Row>
    </>
  );
}

/* ------------------------------------------------------------------ « Remplissage »: stacked fills */
/** the fills of a style (an older document: its colour and its image) */
export function fillsOf(s: Style): Fill[] {
  if (Array.isArray(s.fills)) return s.fills;
  const out: Fill[] = [];
  if (s.bgImage) out.push({ kind: 'image', src: s.bgImage, fit: s.bgSize === 'contain' ? 'fit' : 'fill' });
  if (s.fill) out.push({ kind: 'solid', color: s.fill });
  return out;
}
function FillGroup({ doc, s, set, over, upload }: { doc: SiteDoc; s: Style; set: SetStyle; over: Over; upload: Upload }) {
  const list = fillsOf(s);
  const [open, setOpen] = useState<number | null>(null);
  const pop = useLatched(open);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // a fill added or removed: the list's height follows (180 ms), a removed row fades and folds first (160 ms)
  const listRef = useRef<HTMLDivElement>(null);
  useHeight(listRef);
  const write = (next: Fill[], key?: string) => set({ fills: next, fill: undefined, bgImage: undefined, bgSize: undefined }, key ?? 'fills');
  const move = (i: number, by: number) => { const next = [...list]; const [f] = next.splice(i, 1); next.splice(i + by, 0, f!); write(next); setOpen(null); };
  return (
    <Group title="Remplissage" open={!!list.length}
      tool={<button type="button" className={kit.iconbtn} aria-label="Ajouter un remplissage" title="Ajouter un remplissage" onClick={() => { write([{ kind: 'solid', color: '#D9D9D9' }, ...list]); setOpen(0); }}><Icon name="plus" size={14} /></button>}>
      {!list.length ? <p className={kit.hint}>Aucun remplissage.</p> : (
        <div ref={listRef} className={pp.layers} role="list" aria-label="Remplissages" data-over={over(['fills', 'fill', 'bgImage']) || undefined}>
          {list.map((f, i) => (
            <div key={i} className={pp.layer} role="listitem" data-off={f.off || undefined}>
              <button type="button" className={pp.mini} aria-label={`${f.off ? 'Afficher' : 'Masquer'} le remplissage ${i + 1}`} aria-pressed={!f.off} onClick={() => write(list.map((x, j) => (j === i ? { ...x, off: x.off ? undefined : true } : x)))}><Icon name={f.off ? 'eyeOff' : 'eye'} size={13} /></button>
              <button ref={(el) => { refs.current[i] = el; }} type="button" className={pp.preview} aria-haspopup="dialog" aria-expanded={open === i} aria-label={`Remplissage ${i + 1} : ${fillLabel(doc, f)}`} onClick={() => setOpen(open === i ? null : i)}>
                <i className={pp.sw} style={fillPreview(doc, f)} /><b>{fillLabel(doc, f)}</b>
              </button>
              <button type="button" className={pp.mini} aria-label={`Monter le remplissage ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={13} /></button>
              <button type="button" className={pp.mini} aria-label={`Descendre le remplissage ${i + 1}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={13} /></button>
              <button type="button" className={pp.mini} aria-label={`Supprimer le remplissage ${i + 1}`} onClick={(ev) => { setOpen(null); leave(ev.currentTarget.closest('[role="listitem"]'), () => write(list.filter((_, j) => j !== i))); }}><Icon name="trash" size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {list.length > 1 ? <p className={kit.hint}>Le premier passe devant.</p> : null}
      {pop.value !== null && list[pop.value] ? (
        <FillPop doc={doc} fill={list[pop.value]!} anchor={{ current: refs.current[pop.value] ?? null }} upload={(f, k) => upload(f, k)} onClose={() => setOpen(null)} closing={pop.closing}
          onChange={(f, key) => write(list.map((x, j) => (j === open ? f : x)), key ?? `fill-${open}`)} />
      ) : null}
    </Group>
  );
}

/* ------------------------------------------------------------------ « Contour » */
function StrokeGroup({ doc, n, s, set, over }: { doc: SiteDoc; n: StudioNode; s: Style; set: SetStyle; over: Over }) {
  const st: Stroke = s.stroke ?? (s.borderWidth ? { width: s.borderWidth, color: s.borderColor, style: s.borderStyle } : {});
  const write = (patch: Partial<Stroke>, key?: string) => set({ stroke: clean({ ...st, ...patch }), borderWidth: undefined, borderColor: undefined, borderStyle: undefined }, key ?? 'stroke');
  const vec = n.type === 'vector';
  const on = !!(st.width || st.sides);
  const sides = st.sides;
  return (
    <Group title="Contour" open={on}>
      <Row label="Couleur" over={over(['stroke', 'borderColor'])}><ColorPick doc={doc} label="Couleur du contour" noneLabel="Noir" value={st.color} onChange={(v, key) => write({ color: v }, key)} /></Row>
      {!sides ? (
        <Row label="Épaisseur" over={over(['stroke', 'borderWidth'])}>
          <Num label="Épaisseur du contour" pre="E" unit="px" min={0} max={80} value={st.width} placeholder="0" onChange={(v, key) => write({ width: v || undefined }, key)} />
        </Row>
      ) : (
        <Row label="Par côté" over={over('stroke')}>
          <div className={kit.cols4}>
            {(['Contour haut', 'Contour droite', 'Contour bas', 'Contour gauche'] as const).map((l, i) => (
              <Num key={l} label={l} min={0} max={80} value={sides[i]} placeholder="0" onChange={(v, key) => write({ sides: sides.map((x, j) => (j === i ? v ?? 0 : x)) as Stroke['sides'] }, key)} />
            ))}
          </div>
        </Row>
      )}
      {!vec && !sides ? (
        <Row label="Position" over={over('stroke')}>
          <Seg label="Position du contour" value={st.align ?? 'inside'} onChange={(v) => write({ align: v === 'inside' ? undefined : v })} options={[{ value: 'inside', label: 'Intérieur' }, { value: 'center', label: 'Centre' }, { value: 'outside', label: 'Extérieur' }]} />
        </Row>
      ) : null}
      <Row label="Style" over={over(['stroke', 'borderStyle'])}>
        <Seg label="Style du contour" value={st.style ?? 'solid'} onChange={(v) => write({ style: v === 'solid' ? undefined : v })} options={[{ value: 'solid', label: 'Plein' }, { value: 'dashed', label: 'Tirets' }, { value: 'dotted', label: 'Points' }]} />
      </Row>
      {!vec ? (
        <Row label="Côtés"><Switch label="Épaisseur par côté" on={!!sides} onChange={(v) => { const w = st.width ?? 1; write(v ? { sides: [w, w, w, w], width: undefined, align: undefined } : { sides: undefined, width: sides ? Math.max(...sides) || 1 : w }); }} /></Row>
      ) : null}
    </Group>
  );
}

/* ------------------------------------------------------------------ « Effets »: opacity, corners, shadows, blur (the motion follows) */
function VisualRows({ doc, n, s, set, over }: { doc: SiteDoc; n: StudioNode; s: Style; set: SetStyle; over: Over }) {
  const shadows: Shadow[] = s.shadows ?? (s.shadowBlur || s.shadowX || s.shadowY ? [{ x: s.shadowX, y: s.shadowY, blur: s.shadowBlur, color: s.shadowColor }] : []);
  const writeSh = (next: Shadow[], key?: string) => set({ shadows: next, shadowX: undefined, shadowY: undefined, shadowBlur: undefined, shadowColor: undefined }, key ?? 'shadows');
  const radii = s.radii;
  return (
    <>
      <Row label="Opacité" over={over('opacity')}><Num label="Opacité" pre="O" unit="%" min={0} max={100} value={s.opacity} placeholder="100" onChange={(v, key) => set({ opacity: v }, key)} /></Row>
      {n.type !== 'vector' ? (
        <Row label="Coins" over={over(['radius', 'radii'])}>
          <div className={e.tokenRow}>
            {radii ? (
              <div className={kit.cols4} style={{ flex: 1 }}>
                {(['Coin haut gauche', 'Coin haut droit', 'Coin bas droit', 'Coin bas gauche'] as const).map((l, i) => (
                  <Num key={l} label={l} min={0} value={radii[i]} placeholder="0" onChange={(v, key) => set({ radii: radii.map((x, j) => (j === i ? v ?? 0 : x)) as Style['radii'] }, key)} />
                ))}
              </div>
            ) : <div style={{ flex: 1, minWidth: 0 }}><Num label="Coins" pre="◜" unit="px" min={0} value={s.radius} placeholder="0" onChange={(v, key) => set({ radius: v }, key)} /></div>}
            <button type="button" className={kit.iconbtn} aria-pressed={!!radii} aria-label="Coins séparés" title="Coins séparés" onClick={() => { const r = s.radius ?? 0; set(radii ? { radii: undefined, radius: Math.max(...radii) || undefined } : { radii: [r, r, r, r], radius: undefined }); }}><Icon name="square" size={14} /></button>
          </div>
        </Row>
      ) : null}
      <div className={e.subHead}><span>Ombres</span><button type="button" className={kit.iconbtn} aria-label="Ajouter une ombre" title="Ajouter une ombre" onClick={() => writeSh([...shadows, { x: 0, y: 8, blur: 24, color: '#0000002E' }])}><Icon name="plus" size={14} /></button></div>
      {shadows.map((sh, i) => {
        const put = (patch: Partial<Shadow>, key?: string) => writeSh(shadows.map((x, j) => (j === i ? clean({ ...x, ...patch }) ?? {} : x)), key);
        return (
          <div key={i} className={e.shadow} role="group" aria-label={`Ombre ${i + 1}`} data-off={sh.off || undefined}>
            <div className={pp.layer}>
              <button type="button" className={pp.mini} aria-label={`${sh.off ? 'Afficher' : 'Masquer'} l’ombre ${i + 1}`} aria-pressed={!sh.off} onClick={() => put({ off: !sh.off })}><Icon name={sh.off ? 'eyeOff' : 'eye'} size={13} /></button>
              <div style={{ flex: 1, minWidth: 0 }}><Seg label={`Type de l’ombre ${i + 1}`} value={sh.inset ? 'in' : 'out'} onChange={(v) => put({ inset: v === 'in' })} options={[{ value: 'out', label: 'Extérieure' }, { value: 'in', label: 'Intérieure' }]} /></div>
              <button type="button" className={pp.mini} aria-label={`Supprimer l’ombre ${i + 1}`} onClick={(ev) => leave(ev.currentTarget.closest('[role="group"]'), () => writeSh(shadows.filter((_, j) => j !== i)))}><Icon name="trash" size={13} /></button>
            </div>
            <div className={kit.cols4}>
              <Num label={`Ombre ${i + 1} X`} pre="X" value={sh.x} placeholder="0" onChange={(v, key) => put({ x: v }, key)} />
              <Num label={`Ombre ${i + 1} Y`} pre="Y" value={sh.y} placeholder="0" onChange={(v, key) => put({ y: v }, key)} />
              <Num label={`Ombre ${i + 1} flou`} pre="F" min={0} value={sh.blur} placeholder="0" onChange={(v, key) => put({ blur: v }, key)} />
              <Num label={`Ombre ${i + 1} étendue`} pre="É" value={sh.spread} placeholder="0" onChange={(v, key) => put({ spread: v }, key)} />
            </div>
            <ColorPick doc={doc} label={`Couleur de l’ombre ${i + 1}`} noneLabel="Gris doux" value={sh.color} onChange={(v, key) => put({ color: v }, key)} />
          </div>
        );
      })}
      <Row label="Flou" over={over('blur')}><Num label="Flou" pre="F" unit="px" min={0} max={200} value={s.blur} placeholder="0" onChange={(v, key) => set({ blur: v || undefined }, key)} /></Row>
      {n.type !== 'text' ? <Row label="Flou du fond" over={over('backdrop')}><Num label="Flou de l’arrière-plan" pre="F" unit="px" min={0} max={200} value={s.backdrop} placeholder="0" onChange={(v, key) => set({ backdrop: v || undefined }, key)} /></Row> : null}
    </>
  );
}

/* ------------------------------------------------------------------ « Superpositions »: open a panel, a menu, a modal */
function OverlayGroup({ doc, n, pageId, change }: { doc: SiteDoc; n: StudioNode; pageId: string; change: Change }) {
  const o = n.overlay;
  const root = pageRoot(doc, pageId);
  const all = subtree(doc, root.id).map((i) => doc.nodes[i]!).filter((x) => x.id !== root.id && x.id !== n.id && (isContainer(x) || x.type === 'image' || x.type === 'text') && !isInside(doc, n.id, x.id) && !x.role && !x.master);
  const by = Object.values(doc.nodes).filter((x) => x.overlay?.target === n.id);
  const put = (patch: Partial<Overlay> | null) => change((d) => updateNode(d, n.id, { overlay: patch === null ? undefined : { trigger: 'click', target: '', kind: 'modal', anim: 'fade', dim: true, ...o, ...patch } as Overlay }));
  return (
    <Group title="Superpositions" open={!!o || !!by.length}>
      <Row label="Ouvrir">
        <Pick label="Superposition à ouvrir" value={o?.target ?? ''} placeholder="Aucune" onChange={(v) => put(v ? { target: v } : null)}
          options={[{ value: '', label: 'Aucune' }, ...all.map((x) => ({ value: x.id, label: x.name }))]} />
      </Row>
      {o ? (
        <>
          <Row label="Au"><Seg label="Ouvrir au" value={o.trigger} onChange={(v) => put({ trigger: v })} options={[{ value: 'click', label: 'Clic' }, { value: 'hover', label: 'Survol' }]} /></Row>
          <Row label="Type"><Seg label="Type de superposition" value={o.kind ?? 'modal'} onChange={(v) => put({ kind: v })} options={[{ value: 'modal', label: 'Modale' }, { value: 'panel', label: 'Panneau' }, { value: 'menu', label: 'Menu' }]} /></Row>
          <Row label="Animation"><Seg label="Animation de la superposition" value={o.anim ?? 'fade'} onChange={(v) => put({ anim: v })} options={[{ value: 'fade', label: 'Fondu' }, { value: 'slide', label: 'Glissé' }, { value: 'scale', label: 'Zoom' }]} /></Row>
          <Row label="Fond"><Switch label="Assombrir le fond" on={!!o.dim} onChange={(v) => put({ dim: v || undefined })} /></Row>
          <Row label="Fermer"><Switch label="Fermer en cliquant à côté" on={o.outside !== false} onChange={(v) => put({ outside: v ? undefined : false })} /></Row>
          <p className={kit.hint}>Échap ferme toujours. Essayez dans l’Aperçu.</p>
        </>
      ) : null}
      {by.length ? <p className={kit.hint}>Ouverte par « {by.map((x) => x.name).join(', ')} » : cachée sur la page.</p> : null}
    </Group>
  );
}

/* ------------------------------------------------------------------ « Curseur » */
function CursorGroup({ s, set, over, upload }: { s: Style; set: SetStyle; over: Over; upload: Upload }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Group title="Curseur" open={!!s.cursor}>
      <Row label="Curseur" over={over('cursor')}>
        <Pick label="Curseur" value={s.cursor ?? ''} onChange={(v) => set({ cursor: (v || undefined) as Style['cursor'] })}
          options={[{ value: '', label: 'Automatique' }, { value: 'default', label: 'Flèche' }, { value: 'pointer', label: 'Main' }, { value: 'text', label: 'Texte' }, { value: 'grab', label: 'Saisir' }, { value: 'not-allowed', label: 'Interdit' }, { value: 'custom', label: 'Image' }]} />
      </Row>
      {s.cursor === 'custom' ? (
        <>
          <Row label="Image" over={over('cursorImg')}><Text label="Image du curseur" placeholder="https://…" value={s.cursorImg ?? ''} onChange={(v) => set({ cursorImg: v.trim() || undefined })} /></Row>
          <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : 'Envoyer une image'}</button>
          <input ref={file} type="file" hidden accept="image/png,image/webp" aria-label="Choisir l’image du curseur" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; setBusy(true); const u = await upload(f, 'image'); setBusy(false); if (u) set({ cursorImg: u }); }} />
          <p className={kit.hint}>Petite image : 32 px au plus.</p>
        </>
      ) : null}
    </Group>
  );
}

/* ------------------------------------------------------------------ « Transformations » */
function TransformGroup({ s, set, over }: { s: Style; set: SetStyle; over: Over }) {
  const on = !!(s.rotate || s.scaleX !== undefined || s.scaleY !== undefined || s.skewX || s.skewY || s.persp || s.origin || s.flipH || s.flipV);
  return (
    <Group title="Transformations" open={on}>
      <Row label="Rotation" over={over('rotate')}><Num label="Rotation" pre="↻" unit="°" min={-360} max={360} value={s.rotate} placeholder="0" onChange={(v, key) => set({ rotate: v || undefined }, key)} /></Row>
      <Row label="Échelle" over={over(['scaleX', 'scaleY'])}>
        <div className={kit.cols}>
          <Num label="Échelle horizontale" pre="X" unit="%" min={1} max={1000} value={s.scaleX} placeholder="100" onChange={(v, key) => set({ scaleX: v === 100 ? undefined : v }, key)} />
          <Num label="Échelle verticale" pre="Y" unit="%" min={1} max={1000} value={s.scaleY} placeholder="100" onChange={(v, key) => set({ scaleY: v === 100 ? undefined : v }, key)} />
        </div>
      </Row>
      <Row label="Inclinaison" over={over(['skewX', 'skewY'])}>
        <div className={kit.cols}>
          <Num label="Inclinaison horizontale" pre="X" unit="°" min={-80} max={80} value={s.skewX} placeholder="0" onChange={(v, key) => set({ skewX: v || undefined }, key)} />
          <Num label="Inclinaison verticale" pre="Y" unit="°" min={-80} max={80} value={s.skewY} placeholder="0" onChange={(v, key) => set({ skewY: v || undefined }, key)} />
        </div>
      </Row>
      <Row label="Perspective" over={over('persp')}><Num label="Perspective" pre="P" unit="px" min={0} max={5000} value={s.persp} placeholder="0" onChange={(v, key) => set({ persp: v || undefined }, key)} /></Row>
      <Row label="Origine" over={over('origin')}><PinPicker label="Origine" value={s.origin ?? 'mc'} onChange={(v) => set({ origin: v === 'mc' ? undefined : v as Pin })} /></Row>
      <Row label="Miroir" over={over(['flipH', 'flipV'])}>
        <Toggles label="Miroir" items={[
          { label: 'Miroir horizontal', icon: 'flipH', on: !!s.flipH, onChange: (v) => set({ flipH: v || undefined }) },
          { label: 'Miroir vertical', icon: 'flipV', on: !!s.flipV, onChange: (v) => set({ flipV: v || undefined }) },
        ]} />
      </Row>
    </Group>
  );
}

/* ------------------------------------------------------------------ « Accessibilité »: its tag, its name, live warnings */
function A11yGroup({ doc, n, bp, change, box, container }: { doc: SiteDoc; n: StudioNode; bp: Breakpoint; change: Change; box: Rect | null; container: boolean }) {
  const warns = a11yWarnings(doc, n.id, bp, box);
  return (
    <Group title="Accessibilité" open={!!warns.length || n.type === 'image'}>
      {container ? (
        <Row label="Balise"><Pick label="Balise du bloc" value={n.tag ?? 'div'} options={BOX_TAGS} onChange={(v) => change((d) => updateNode(d, n.id, { tag: v as StudioNode['tag'] }))} /></Row>
      ) : null}
      {container && n.tag === 'a' && !n.href ? <p className={kit.hint}>Sans lien, il reste un bloc.</p> : null}
      {n.type === 'image' && !n.role ? <Row label="Texte alt"><Text label="Texte alternatif" placeholder="Ce que montre l’image" value={n.alt ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { alt: v }))} /></Row> : null}
      {n.type !== 'page' ? <Row label="Nom lu"><Text label="Étiquette ARIA" placeholder="Lu par les lecteurs d’écran" value={n.aria ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { aria: v.trim() || undefined }))} /></Row> : null}
      {warns.length ? (
        <ul className={e.warns} aria-label="Alertes d’accessibilité">
          {warns.map((w) => <li key={w.kind} className={e.warn} data-kind={w.kind}><Icon name="alert" size={13} />{w.text}</li>)}
        </ul>
      ) : <p className={kit.hint}>Rien à signaler.</p>}
    </Group>
  );
}

/* ------------------------------------------------------------------ « Lien », « Section » */
type LinkKind = 'page' | 'url' | 'email' | 'tel' | 'file';
const LINK_KINDS = [{ value: 'page', label: 'Une page' }, { value: 'url', label: 'Une adresse' }, { value: 'email', label: 'Un e-mail' }, { value: 'tel', label: 'Un téléphone' }, { value: 'file', label: 'Un fichier' }];
const linkKind = (doc: SiteDoc, href: string | undefined): LinkKind => {
  if (!href || pageLink(href)) return 'page';
  if (/^mailto:/i.test(href)) return 'email';
  if (/^tel:/i.test(href)) return 'tel';
  if (/\.pdf(\?|#|$)/i.test(href) || doc.media?.some((m) => m.url === href && m.kind === 'file')) return 'file';
  return 'url';
};
/** A link: to a page of the site (and a section of it: « faire défiler jusqu’à »), an address, an e-mail, a phone, a
 *  file sent here; « Nouvel onglet ». */
function LinkGroup({ doc, n, pageId, change, upload, reveal, bind }: { doc: SiteDoc; n: StudioNode; pageId: string; change: Change; upload: Upload; reveal?: number; bind?: React.ReactNode }) {
  const pl = pageLink(n.href);
  const [mode, setMode] = useState<LinkKind>(linkKind(doc, n.href));
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const setHref = (v: string) => change((d) => updateNode(d, n.id, { href: v || undefined }));
  const pages = doc.pages.filter((p) => p.kind !== 'product');
  const target = pl && doc.pages.some((p) => p.id === pl.page) ? pl.page : '';
  const anchors = target ? anchorsOf(doc, target) : [];
  const raw = n.href && !pl ? n.href : '';
  return (
    <Group title="Lien" open={!!n.href || !!n.bind?.href} reveal={reveal}>
      {bind}
      {n.bind?.href ? null : <>
      <Row label="Vers">
        <Pick label="Type de lien" value={mode} options={LINK_KINDS} onChange={(m) => { setMode(m as LinkKind); if (n.href && linkKind(doc, n.href) !== m) setHref(''); }} />
      </Row>
      {mode === 'page' ? (
        <>
          <Row label="Page">
            <Pick label="Page du lien" value={target} placeholder="Aucune" onChange={(v) => setHref(v ? `page:${v}` : '')}
              options={[{ value: '', label: 'Aucune' }, ...pages.map((p) => ({ value: p.id, label: `${p.title}${p.id === pageId ? ' (cette page)' : ''}` }))]} />
          </Row>
          {target ? (
            <Row label="Section">
              <Pick label="Section du lien" value={pl?.anchor ?? ''} onChange={(v) => setHref(`page:${target}${v ? `#${v}` : ''}`)}
                options={[{ value: '', label: 'Haut de page' }, ...anchors.map((a) => ({ value: a.anchor, label: `${a.name} · #${a.anchor}` }))]} />
            </Row>
          ) : null}
          {target && !anchors.length ? <p className={kit.hint}>Une section : donnez-lui une ancre.</p> : null}
        </>
      ) : mode === 'email' ? (
        <Row label="E-mail"><Text label="Adresse e-mail du lien" placeholder="bonjour@…" value={raw.replace(/^mailto:/i, '')} onChange={(v) => setHref(v.trim() ? `mailto:${v.trim()}` : '')} /></Row>
      ) : mode === 'tel' ? (
        <Row label="Numéro"><Text label="Numéro de téléphone du lien" placeholder="+225 07 00 00 00 00" value={raw.replace(/^tel:/i, '')} onChange={(v) => setHref(v.trim() ? `tel:${v.replace(/[^\d+]/g, '')}` : '')} /></Row>
      ) : mode === 'file' ? (
        <>
          {doc.media?.some((m) => m.kind === 'file') ? (
            <Row label="Fichier">
              <Pick label="Fichier du site" value={doc.media.some((m) => m.kind === 'file' && m.url === raw) ? raw : ''} placeholder="Choisir"
                options={[{ value: '', label: 'Choisir' }, ...doc.media.filter((m) => m.kind === 'file').map((m) => ({ value: m.url, label: m.name }))]} onChange={(v) => { if (v) setHref(v); }} />
            </Row>
          ) : null}
          <Row label="Adresse"><Text label="Adresse du fichier" placeholder="https://….pdf" value={raw} onChange={(v) => setHref(v.trim())} /></Row>
          <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="file" size={14} />{busy ? 'Envoi…' : 'Envoyer un PDF'}</button>
          <input ref={file} type="file" hidden accept="application/pdf" aria-label="Choisir un fichier" onChange={async (ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return; setBusy(true); const u = await upload(f, 'file'); setBusy(false); if (u) setHref(u); }} />
        </>
      ) : (
        <Row label="Adresse"><Text label="Lien (adresse)" placeholder="https://…" value={raw} onChange={(v) => setHref(v.trim())} /></Row>
      )}
      </>}
      {mode !== 'page' || !!n.href || !!n.bind?.href ? <Row label="Onglet"><Switch label="Nouvel onglet" on={!!n.newTab} onChange={(v) => change((d) => updateNode(d, n.id, { newTab: v || undefined }))} /></Row> : null}
    </Group>
  );
}

/** Its anchor (where a link « vers une section » goes) and, for a section of the page, « Sur toutes les pages ». */
function PlaceGroup({ doc, n, pageId, change }: { doc: SiteDoc; n: StudioNode; pageId: string; change: Change }) {
  const onPage = !!pageRoot(doc, pageId).children?.includes(n.id);
  const shared = isShared(doc, n.id);
  const setAnchor = (v: string) => {
    const base = slugify(v);
    const others = new Set(anchorsOf(doc, pageId).filter((a) => a.id !== n.id).map((a) => a.anchor));
    let a = base, i = 2;
    while (a && others.has(a)) a = `${base}-${i++}`;
    change((d) => updateNode(d, n.id, { anchor: a || undefined }));
  };
  return (
    <Group title="Section" open={!!n.anchor || shared}>
      <Row label="Ancre"><Text label="Ancre de la section" placeholder="contact" value={n.anchor ?? ''} onChange={setAnchor} /></Row>
      {onPage ? <Row label="Partout"><Switch label="Sur toutes les pages" on={shared} onChange={(v) => change((d) => setShared(d, n.id, v, pageId))} /></Row> : null}
      {shared ? <p className={kit.hint}>Sur toutes les pages : modifié ici, modifié partout.</p> : null}
    </Group>
  );
}

function ImageGroup({ n, s, set, over, change, upload, bind }: { n: StudioNode; s: Style; set: (p: Style) => void; over: (k: StyleKey) => boolean; change: (fn: (d: SiteDoc) => SiteDoc) => void; upload: Upload; bind?: React.ReactNode }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function send(f: File) {
    setBusy(true);
    const url = await upload(f, 'image');
    setBusy(false);
    if (url) change((d) => updateNode(d, n.id, { src: url }));
  }
  return (
    <Group title="Image">
      {bind}
      {n.bind?.src ? null : <>
      <Row label="Source"><Text label="Adresse de l’image" placeholder="https://…" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row>
      <Row label="">
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : n.src ? 'Remplacer l’image' : 'Envoyer une image'}</button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Choisir une image" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </Row>
      </>}
      <Row label="Ajustement" over={over('fit')}>
        <Seg label="Ajustement de l’image" value={s.fit ?? 'cover'} onChange={(v) => set({ fit: v })} options={[{ value: 'cover', label: 'Couvrir' }, { value: 'contain', label: 'Contenir' }, { value: 'fill', label: 'Étirer' }]} />
      </Row>
    </Group>
  );
}

/** « Forme »: an oval, a polygon (its sides), a star (its points, its depth), a path; « Modifier les points ». */
function VectorGroup({ n, change, onEditPath }: { n: StudioNode; change: Change; onEditPath: () => void }) {
  const v: VectorData = n.vector ?? { kind: 'oval' };
  const put = (patch: Partial<VectorData>, key?: string) => change((d) => updateNode(d, n.id, { vector: { ...v, ...patch } }), key);
  return (
    <Group title="Forme">
      <Row label="Forme">
        <Pick label="Forme" value={v.kind} onChange={(k) => put({ kind: k as VectorData['kind'], ...(k === 'polygon' && !v.sides ? { sides: 6 } : {}), ...(k === 'star' && !v.points ? { points: 5, depth: 45 } : {}) })}
          options={[{ value: 'oval', label: 'Ovale' }, { value: 'polygon', label: 'Polygone' }, { value: 'star', label: 'Étoile' }, ...(v.kind === 'path' ? [{ value: 'path', label: 'Tracé' }] : [])]} />
      </Row>
      {v.kind === 'polygon' ? <Row label="Côtés"><Num label="Nombre de côtés" pre="#" min={3} max={12} value={v.sides ?? 5} onChange={(x, key) => put({ sides: x ?? 5 }, key)} /></Row> : null}
      {v.kind === 'star' ? (
        <Row label="Branches · Creux">
          <div className={kit.cols}>
            <Num label="Nombre de branches" pre="#" min={3} max={24} value={v.points ?? 5} onChange={(x, key) => put({ points: x ?? 5 }, key)} />
            <Num label="Creux de l’étoile" pre="◇" unit="%" min={5} max={100} value={v.depth ?? 45} onChange={(x, key) => put({ depth: x ?? 45 }, key)} />
          </div>
        </Row>
      ) : null}
      <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={onEditPath}><Icon name="pen" size={14} />Modifier les points</button>
      <p className={kit.hint}>Alt + clic : angle ou courbe. Suppr : retirer un point.</p>
    </Group>
  );
}

/* ------------------------------------------------------------------ « Bloc Jehre » */
type Change = (fn: (d: SiteDoc) => SiteDoc, key?: string | null) => void;
const RATIOS = [{ value: '1', label: '1:1' }, { value: '0.8', label: '4:5' }, { value: '0.75', label: '3:4' }, { value: '1.7778', label: '16:9' }];
const PARTS: { role: JehreRole; label: string }[] = [{ role: 'photo', label: 'Photo' }, { role: 'name', label: 'Nom' }, { role: 'price', label: 'Prix' }, { role: 'desc', label: 'Description' }, { role: 'gallery', label: 'Galerie' }, { role: 'add', label: 'Bouton' }];

/** What a block shows of her store. Her products, prices, photos and services are never changed here: they come from
 *  her dashboard. */
function JehreGroup({ doc, n, bp, change, data, select }: { doc: SiteDoc; n: StudioNode; bp: Breakpoint; change: Change; data: StoreData | null; select: (ids: string[]) => void }) {
  const blk = blockOf(doc, n.id);
  if (!blk?.block) return null;
  const b = blk.block;
  if (blk.id !== n.id) {
    return (
      <Group title="Bloc Jehre">
        <p className={kit.hint}>Partie du bloc « {JEHRE_LABEL[b.kind]} ».{n.role === 'name' || n.role === 'price' || n.role === 'desc' ? ' Ce texte vient du produit.' : ''}</p>
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} onClick={() => select([blk.id])}>Sélectionner le bloc</button>
      </Group>
    );
  }
  const f = data?.fiche ?? null;
  const setBlock = (patch: Partial<JehreBlock>) => change((d) => updateNode(d, blk.id, { block: { ...b, ...patch } }));
  const parts = subtree(doc, blk.id).map((i) => doc.nodes[i]!).filter((x) => x.role && x.id !== blk.id);
  const partOf = (r: JehreRole) => parts.filter((x) => x.role === r);
  const toggle = (r: JehreRole, on: boolean) => change((d) => partOf(r).reduce((acc, x) => updateNode(acc, x.id, { hidden: on ? undefined : true }), d));
  const products = productsOf(f);
  const store = !data ? 'Lecture de la boutique…' : f ? `${data.slug} · ${products.length} produit${products.length > 1 ? 's' : ''}` : `${data.slug} · non publiée`;
  const cards = b.kind === 'products' || b.kind === 'product';
  const photo = partOf('photo')[0];
  return (
    <Group title="Bloc Jehre">
      <Row label="Bloc"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{JEHRE_LABEL[b.kind]}</span></Row>
      <Row label="Boutique"><span className={kit.label} title={store}>{store}</span></Row>
      {b.kind === 'products' ? (
        <>
          <Row label="Produits">
            <Pick label="Produits" value={b.source ?? 'all'} onChange={(v) => setBlock({ source: v as JehreBlock['source'], ...(v === 'category' && !b.category ? { category: categoriesOf(f)[0] ?? '' } : {}) })}
              options={[{ value: 'all', label: 'Tous les produits' }, { value: 'category', label: 'Une catégorie' }]} />
          </Row>
          {b.source === 'category' ? (
            <Row label="Catégorie">
              {categoriesOf(f).length
                ? <Pick label="Catégorie" value={b.category ?? ''} onChange={(v) => setBlock({ category: v })} options={categoriesOf(f).map((c) => ({ value: c, label: c }))} />
                : <Text label="Catégorie" placeholder="Nom de la catégorie" value={b.category ?? ''} onChange={(v) => setBlock({ category: v.trim() })} />}
            </Row>
          ) : null}
          <Row label="Nombre"><Num label="Nombre de produits" value={b.limit || undefined} min={0} max={60} placeholder="Tous" onChange={(v) => setBlock({ limit: v || undefined })} /></Row>
          <Row label="Colonnes">
            <div className={kit.cols4} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              {BREAKPOINTS.map((x) => (
                <Num key={x.id} label={`Colonnes : ${x.label}`} pre={x.id === 'base' ? 'O' : x.id === 'tablet' ? 'Ta' : 'Té'} value={resolveStyle(blk, x.id).columns} min={1} max={8}
                  onChange={(v, key) => change((d) => setStyle(d, [blk.id], x.id, { columns: v }), key ?? `cols-${x.id}`)} />
              ))}
            </div>
          </Row>
        </>
      ) : null}
      {b.kind === 'product' && b.current ? <p className={kit.hint}>Le produit de chaque page. Celui montré ici : Réglages de la page.</p> : null}
      {b.kind === 'product' && !b.current ? (
        <Row label="Produit">
          {products.length
            ? <Pick label="Produit" value={b.product ?? ''} placeholder="Choisir" onChange={(v) => setBlock({ product: v })} options={products.map((p) => ({ value: p.id, label: p.name }))} />
            : <span className={kit.label}>Aucun produit publié</span>}
        </Row>
      ) : null}
      {cards ? (
        <>
          {photo ? (
            <Row label="Format">
              <Seg label="Format de la photo" value={String(resolveStyle(photo, bp).aspect ?? '')} onChange={(v) => change((d) => setStyle(d, partOf('photo').map((x) => x.id), 'base', { aspect: Number(v), heightMode: 'fit' }))} options={RATIOS} />
            </Row>
          ) : null}
          {PARTS.filter((x) => partOf(x.role).length).map((x) => (
            <Row key={x.role} label={x.label}><Switch label={`Afficher : ${x.label}`} on={!partOf(x.role)[0]!.hidden} onChange={(v) => toggle(x.role, v)} /></Row>
          ))}
          <p className={kit.hint}>Les produits se gèrent dans le tableau de bord.</p>
        </>
      ) : null}
      {b.kind === 'cart' ? <p className={kit.hint}>Ouvre le panier Jehre de la boutique.</p> : null}
      {b.kind === 'booking' ? <p className={kit.hint}>Les étapes de réservation. Prestations et horaires : Jehre › Rendez-vous.</p> : null}
      {b.kind === 'appointment' ? <p className={kit.hint}>Le rendez-vous de la cliente, ouvert depuis son e-mail : voir, déplacer, annuler.</p> : null}
      {b.kind === 'hours' ? <p className={kit.hint}>Horaires et adresse : Jehre › Rendez-vous.</p> : null}
      {b.kind === 'services' ? (
        <Row label="Catégorie">
          <Pick label="Catégorie de prestations" value={b.category ?? ''} onChange={(v) => setBlock({ category: v || undefined })}
            options={[{ value: '', label: 'Toutes' }, ...[...new Set([...(data?.serviceCats ?? []), ...(b.category ? [b.category] : [])])].map((c) => ({ value: c, label: c }))]} />
        </Row>
      ) : null}
      {b.kind === 'promo' ? <PromoRows b={b} blk={blk} doc={doc} change={change} data={data} setBlock={setBlock} /> : null}
      {b.kind === 'reviews' ? <p className={kit.hint}>Les avis sont des textes de la page : modifiez-les sur la page.</p> : null}
      {b.kind === 'social' ? <p className={kit.hint}>{socialLinks(f).length ? socialLinks(f).map((x) => x.label).join(' · ') : 'Aucun réseau : le bloc reste caché.'} Réglage : Paramètres › Boutique.</p> : null}
      {b.kind === 'whatsapp' ? (
        <>
          <Row label="Numéro"><span className={kit.label}>{whatsappNumber(f) ? `+${whatsappNumber(f)}` : 'Aucun numéro'}</span></Row>
          <Row label="Message"><Text label="Premier message" placeholder="Bonjour !" value={b.message ?? ''} onChange={(v) => setBlock({ message: v.trim() || undefined })} /></Row>
          {!whatsappNumber(f) ? <p className={kit.hint}>Sans numéro, le bouton n’est pas publié.</p> : null}
        </>
      ) : null}
    </Group>
  );
}

function PromoRows({ b, blk, doc, change, data, setBlock }: { b: JehreBlock; blk: StudioNode; doc: SiteDoc; change: Change; data: StoreData | null; setBlock: (p: Partial<JehreBlock>) => void }) {
  const list = activePromos(data?.promos ?? []);
  const cur = currencyOf(data?.fiche ?? null);
  const text = subtree(doc, blk.id).map((i) => doc.nodes[i]!).find((x) => x.role === 'promo');
  return (
    <>
      <Row label="Code">
        {list.length
          ? <Pick label="Code promo" value={b.promo ?? ''} placeholder="Choisir" onChange={(v) => setBlock({ promo: v })} options={list.map((p) => ({ value: p.code, label: `${p.code} · ${promoAmount(p, cur)}` }))} />
          : <span className={kit.label}>Aucun code actif</span>}
      </Row>
      {text ? <Row label="Texte"><Text label="Texte du bandeau" value={text.text ?? ''} onChange={(v) => change((d) => updateNode(d, text.id, { text: v }))} /></Row> : null}
      <p className={kit.hint}>{'{remise}'} et {'{code}'} sont remplacés. Sans code actif, le bandeau n’est pas publié.</p>
    </>
  );
}

/* ------------------------------------------------------------------ a video, an embed, an icon */
function VideoGroup({ n, change, upload }: { n: StudioNode; change: Change; upload: Upload }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const o = n.video ?? {};
  const setO = (patch: Partial<NonNullable<StudioNode['video']>>) => change((d) => updateNode(d, n.id, { video: { ...o, ...patch } }));
  async function send(f: File) {
    setBusy(true);
    const url = await upload(f, 'video');
    setBusy(false);
    if (url) change((d) => updateNode(d, n.id, { src: url }));
  }
  return (
    <Group title="Vidéo">
      <Row label="Source"><Text label="Adresse de la vidéo (mp4)" placeholder="https://….mp4" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row>
      <Row label="">
        <button type="button" className={`${kit.btn} ${kit.btnBlock}`} disabled={busy} onClick={() => file.current?.click()}><Icon name="upload" size={14} />{busy ? 'Envoi…' : 'Envoyer une vidéo'}</button>
        <input ref={file} type="file" accept="video/mp4,video/webm" hidden aria-label="Choisir une vidéo" onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void send(f); }} />
      </Row>
      <Row label="Lecture auto"><Switch label="Lecture automatique" on={!!o.autoplay} onChange={(v) => setO({ autoplay: v || undefined, ...(v ? { muted: true } : {}) })} /></Row>
      <Row label="En boucle"><Switch label="En boucle" on={!!o.loop} onChange={(v) => setO({ loop: v || undefined })} /></Row>
      <Row label="Sans le son"><Switch label="Sans le son" on={!!o.muted || !!o.autoplay} onChange={(v) => setO({ muted: v || undefined })} /></Row>
      <Row label="Commandes"><Switch label="Commandes" on={!!o.controls} onChange={(v) => setO({ controls: v || undefined })} /></Row>
    </Group>
  );
}

function EmbedGroup({ n, change }: { n: StudioNode; change: Change }) {
  const kind = n.embed?.kind ?? 'youtube';
  const url = n.embed?.url ?? '';
  const ok = !!embedSrc(kind, url);
  return (
    <Group title={EMBED_LABEL[kind]}>
      <Row label="Lien"><Text label={EMBED_HINT[kind]} placeholder={kind === 'maps' ? 'Adresse ou lien' : 'https://…'} value={url} onChange={(v) => change((d) => updateNode(d, n.id, { embed: { kind, url: v.trim() } }))} /></Row>
      <p className={kit.hint} role="status">{!url ? EMBED_HINT[kind] + '.' : ok ? 'Lien reconnu.' : 'Lien non reconnu.'}</p>
    </Group>
  );
}

function IconGroup({ doc, n, s, set, over, change }: { doc: SiteDoc; n: StudioNode; s: Style; set: (p: Style, key?: string) => void; over: (k: StyleKey | StyleKey[]) => boolean; change: Change }) {
  const [q, setQ] = useState('');
  const list = searchIcons(q).slice(0, 48);
  return (
    <Group title="Icône">
      <input className={kit.input} type="search" aria-label="Rechercher une icône" placeholder="Rechercher" value={q} onChange={(ev) => setQ(ev.target.value)} spellCheck={false} />
      <div className={e.iconGrid} role="group" aria-label="Icônes">
        {list.map((name) => (
          <button key={name} type="button" aria-label={`Icône ${iconLabel(name)}`} title={iconLabel(name)} aria-pressed={n.icon === name}
            onClick={() => change((d) => updateNode(d, n.id, { icon: name as IconName }))}><Icon name={name} size={18} /></button>
        ))}
      </div>
      <Row label="Taille" over={over(['width', 'height'])}>
        <Num label="Taille de l’icône" pre="T" unit="px" min={8} max={400} value={s.width} onChange={(v, key) => set({ widthMode: 'fixed', heightMode: 'fixed', width: v, height: v }, key)} />
      </Row>
      <Row label="Couleur" over={over('color')}><ColorPick doc={doc} label="Couleur de l’icône" noneLabel="Celle du parent" value={s.color} onChange={(v) => set({ color: v })} /></Row>
    </Group>
  );
}

/* ------------------------------------------------------------------ « Composant » */
const OVER_LABEL: Record<string, string> = { text: 'texte', src: 'image', alt: 'texte alt', href: 'lien', hidden: 'visibilité' };
/** An instance: its component, its look (« Défaut » or « Survol » held), what it changes, « Détacher ». A part of an
 *  instance: its text, image, link and visibility of its own; the rest is the component's. */
function ComponentGroup({ doc, n, change, onEditComp, select }: { doc: SiteDoc; n: StudioNode; change: Change; onEditComp: (id: string) => void; select: (ids: string[]) => void }) {
  const root = instanceOf(doc, n.id);
  if (!root?.instance) return null;
  const comp = doc.components?.[root.instance.of];
  const overs = overridesOf(doc, root.id);
  const mine = n.over ? Object.keys(n.over) : [];
  return (
    <Group title="Composant">
      <Row label="Composant"><span className={kit.label} style={{ color: 'var(--jk-ink)' }}>{comp?.name ?? '—'}</span></Row>
      {n.instance ? (
        <Row label="Variante">
          <Seg label="Variante de l’instance" value={n.instance.variant ?? 'default'} onChange={(v) => change((d) => setVariant(d, n.id, v === 'hover' ? 'hover' : undefined))}
            options={[{ value: 'default', label: 'Défaut' }, { value: 'hover', label: 'Survol' }]} />
        </Row>
      ) : null}
      {!n.instance && n.type === 'text' ? <Row label="Texte"><Text area label="Texte de cette instance" value={n.text ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { text: v }))} /></Row> : null}
      {!n.instance && n.type === 'image' ? <Row label="Image"><Text label="Image de cette instance" placeholder="https://…" value={n.src ?? ''} onChange={(v) => change((d) => updateNode(d, n.id, { src: v.trim() }))} /></Row> : null}
      {!n.instance ? <Row label="Visible"><Switch label="Visible dans cette instance" on={!n.hidden} onChange={(v) => change((d) => updateNode(d, n.id, { hidden: v ? undefined : true }))} /></Row> : null}
      {mine.length ? (
        <div className={e.inline}>
          <span className={kit.hint} style={{ flex: 1 }}>Remplacé : {mine.map((k) => OVER_LABEL[k] ?? k).join(', ')}.</span>
          <button type="button" className={kit.btn} onClick={() => change((d) => resetOverride(d, n.id))}>Rétablir</button>
        </div>
      ) : null}
      {n.instance && overs.length ? (
        <ul className={e.overList} aria-label="Remplacements">
          {overs.map((o) => <li key={o.id}><button type="button" onClick={() => select([o.id])}>{doc.nodes[o.id]?.name}</button><span>{o.keys.map((k) => OVER_LABEL[k] ?? k).join(', ')}</span></li>)}
        </ul>
      ) : null}
      <div className={kit.cols}>
        <button type="button" className={kit.btn} onClick={() => onEditComp(root.instance!.of)}><Icon name="edit" size={14} />Modifier</button>
        <button type="button" className={kit.btn} onClick={() => { change((d) => detachInstance(d, root.id)); select([root.id]); }}><Icon name="link" size={14} />Détacher</button>
      </div>
      <p className={kit.hint}>{n.instance ? 'Le style vient du composant : modifié là-bas, modifié partout.' : 'Partie du composant. Texte, image, lien et visibilité : propres à cette instance.'}</p>
    </Group>
  );
}
