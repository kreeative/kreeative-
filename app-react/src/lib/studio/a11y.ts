/* Jehre Studio — « Accessibilité »: the live warnings of an element (a text hard to read on its background, a click
   target smaller than 44 px, an image without its words). Pure: the panel shows them, the tests check them. */

import { parentOf, resolveStyle, type Breakpoint, type SiteDoc, type Style, type StudioNode } from './doc';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
/** #hex (3, 6 or 8 figures; a token: its value) → [r, g, b, a] */
export function rgba(doc: SiteDoc, v: string | undefined): [number, number, number, number] | null {
  let s = v;
  const t = /^token:([a-z0-9]{6})$/.exec(v ?? '');
  if (t) s = doc.colors?.find((c) => c.id === t[1])?.value;
  if (!s || !HEX.test(s)) return null;
  let h = s.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
}
const lum = ([r, g, b]: number[]): number => {
  const f = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
};
/** the WCAG contrast of two opaque colours (1 to 21) */
export function contrast(a: number[], b: number[]): number {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** a colour over another (its opacity) */
const over = (top: number[], bottom: number[]): number[] => { const a = top[3] ?? 1; return [0, 1, 2].map((i) => top[i]! * a + bottom[i]! * (1 - a)); };

/** the plain colour behind an element at a size (its own, then its parents'); null: a picture or a gradient */
function background(doc: SiteDoc, n: StudioNode, bp: Breakpoint): number[] | null {
  const layers: number[][] = [];
  let cur: StudioNode | undefined = n;
  while (cur) {
    const s: Style = resolveStyle(cur, bp);
    if (Array.isArray(s.fills)) {
      const vis = s.fills.filter((f) => f && !f.off);
      if (vis.some((f) => f.kind !== 'solid')) return null;
      for (const f of vis) { const c = rgba(doc, f.color); if (c) layers.push(c); }
    } else {
      if (s.bgImage) return null;
      const c = rgba(doc, s.fill); if (c) layers.push(c);
    }
    if (layers.length && (layers[layers.length - 1]![3] ?? 1) >= 1) break;
    cur = parentOf(doc, cur.id);
  }
  let out = [255, 255, 255];
  for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i]!, out);
  return out;
}
/** the text colour an element shows (its own, its text style's, its parents') */
function inkOf(doc: SiteDoc, n: StudioNode, bp: Breakpoint): number[] {
  let cur: StudioNode | undefined = n;
  while (cur) {
    const s = resolveStyle(cur, bp);
    const c = rgba(doc, s.color) ?? rgba(doc, doc.textStyles?.find((t) => t.id === cur!.textStyle)?.color);
    if (c) return c;
    cur = parentOf(doc, cur.id);
  }
  return [17, 17, 17, 1];
}
function fontSize(doc: SiteDoc, n: StudioNode, bp: Breakpoint): { size: number; weight: number } {
  let size = 0, weight = 0;
  let cur: StudioNode | undefined = n;
  while (cur && (!size || !weight)) {
    const s = resolveStyle(cur, bp);
    const ts = doc.textStyles?.find((t) => t.id === cur!.textStyle);
    size ||= s.size ?? ts?.size ?? 0; weight ||= s.weight ?? ts?.weight ?? 0;
    cur = parentOf(doc, cur.id);
  }
  return { size: size || 16, weight: weight || 400 };
}

export interface A11yWarning { kind: 'contrast' | 'target' | 'alt'; text: string }
const fmt = (x: number) => x.toFixed(1).replace('.', ',');
/** The warnings of an element at a size. `box`: its size on the canvas (the frame measures it), for its click target. */
export function a11yWarnings(doc: SiteDoc, id: string, bp: Breakpoint, box?: { w: number; h: number } | null): A11yWarning[] {
  const n = doc.nodes[id]; if (!n || n.hidden) return [];
  const out: A11yWarning[] = [];
  if (n.type === 'text' && (n.text ?? '').trim()) {
    const bg = background(doc, n, bp);
    if (bg) {
      const ink = over(inkOf(doc, n, bp), bg);
      const r = contrast(ink, bg);
      const { size, weight } = fontSize(doc, n, bp);
      const big = size >= 24 || (size >= 18.6 && weight >= 700);
      if (r < (big ? 3 : 4.5)) out.push({ kind: 'contrast', text: `Contraste faible : ${fmt(r)}:1 (${big ? 3 : 4.5}:1 au moins).` });
    }
  }
  const clickable = !!n.href || !!n.overlay || n.tag === 'button' || n.tag === 'a';
  if (clickable && box && (box.w < 44 || box.h < 44)) out.push({ kind: 'target', text: `Zone cliquable petite : ${Math.round(box.w)} × ${Math.round(box.h)} (44 × 44 au moins).` });
  if (n.type === 'image' && n.src && !n.role && !(n.alt ?? '').trim()) out.push({ kind: 'alt', text: 'Image sans texte alternatif.' });
  return out;
}
