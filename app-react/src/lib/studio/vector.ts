/* Jehre Studio — the vectors (doc.ts › VectorData): an oval, a polygon, a star or a path drawn with the pen, each
   drawn as ONE SVG path in a 0–100 box stretched to the element (preserveAspectRatio="none"; its outline keeps its
   width: vector-effect="non-scaling-stroke"). Pure functions: the renderer, the canvas and the tests use them. */

import type { PathPoint, VectorData } from './doc';

const r2 = (n: number): number => Math.round(n * 100) / 100;
const pt = (x: number, y: number): string => `${r2(x)} ${r2(y)}`;
const ok = (n: unknown): n is number => typeof n === 'number' && isFinite(n);

/** the corners of a regular polygon (`n` sides) or of a star (`n` points, its inner radius `depth` % of the outer) */
function corners(n: number, star: boolean, depth: number): [number, number][] {
  const out: [number, number][] = [];
  const k = star ? n * 2 : n;
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / k;
    const r = star && i % 2 ? depth / 100 : 1;
    out.push([50 + 50 * r * Math.cos(a), 50 + 50 * r * Math.sin(a)]);
  }
  return out;
}

/** a path's points, kept if they are figures (a document may come from anywhere) */
export function cleanPoints(v: unknown): PathPoint[] {
  if (!Array.isArray(v)) return [];
  const out: PathPoint[] = [];
  for (const p of v.slice(0, 400) as PathPoint[]) {
    if (!p || !ok(p.x) || !ok(p.y)) continue;
    const q: PathPoint = { x: p.x, y: p.y };
    if (ok(p.ix) && ok(p.iy)) { q.ix = p.ix; q.iy = p.iy; }
    if (ok(p.ox) && ok(p.oy)) { q.ox = p.ox; q.oy = p.oy; }
    out.push(q);
  }
  return out;
}

/** a path's `d` from its points: a straight line between two corners, a curve when a handle is there */
export function pointsPath(pts: PathPoint[], closed: boolean): string {
  if (!pts.length) return '';
  let d = `M${pt(pts[0]!.x, pts[0]!.y)}`;
  const seg = (a: PathPoint, b: PathPoint) => {
    if (a.ox === undefined && b.ix === undefined) return `L${pt(b.x, b.y)}`;
    return `C${pt(a.ox ?? a.x, a.oy ?? a.y)} ${pt(b.ix ?? b.x, b.iy ?? b.y)} ${pt(b.x, b.y)}`;
  };
  for (let i = 1; i < pts.length; i++) d += seg(pts[i - 1]!, pts[i]!);
  if (closed && pts.length > 2) d += seg(pts[pts.length - 1]!, pts[0]!) + 'Z';
  return d;
}

/** The SVG path of a vector, in its 0–100 box. */
export function vectorPath(v: VectorData | undefined): string {
  const kind = v?.kind ?? 'oval';
  if (kind === 'oval') return 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z';
  if (kind === 'polygon' || kind === 'star') {
    const star = kind === 'star';
    const n = Math.max(3, Math.min(60, Math.round((star ? v?.points : v?.sides) ?? 5)));
    const c = corners(n, star, Math.max(5, Math.min(100, v?.depth ?? 45)));
    return 'M' + c.map(([x, y]) => pt(x, y)).join('L') + 'Z';
  }
  return pointsPath(cleanPoints(v?.pts), !!v?.closed);
}

/** Points drawn in some unit (the frame's pixels) → the element's box (left, top, width, height in that unit) and
 *  the points in its 0–100 box. Handles count in the box (a curve stays inside it). */
export function fitPoints(pts: PathPoint[]): { left: number; top: number; w: number; h: number; pts: PathPoint[] } {
  const xs: number[] = [], ys: number[] = [];
  for (const p of pts) { xs.push(p.x); ys.push(p.y); if (p.ix !== undefined) { xs.push(p.ix); ys.push(p.iy!); } if (p.ox !== undefined) { xs.push(p.ox); ys.push(p.oy!); } }
  const left = Math.min(...xs), top = Math.min(...ys);
  const w = Math.max(1, Math.max(...xs) - left), h = Math.max(1, Math.max(...ys) - top);
  const nx = (x: number) => r2(((x - left) / w) * 100), ny = (y: number) => r2(((y - top) / h) * 100);
  return {
    left: Math.round(left), top: Math.round(top), w: Math.round(w), h: Math.round(h),
    pts: pts.map((p) => {
      const q: PathPoint = { x: nx(p.x), y: ny(p.y) };
      if (p.ix !== undefined) { q.ix = nx(p.ix); q.iy = ny(p.iy!); }
      if (p.ox !== undefined) { q.ox = nx(p.ox); q.oy = ny(p.oy!); }
      return q;
    }),
  };
}

/** An oval, a polygon or a star as a path (« Modifier les points » on a shape that is not a path yet). */
export function toPathPoints(v: VectorData | undefined): { pts: PathPoint[]; closed: boolean } {
  const kind = v?.kind ?? 'oval';
  if (kind === 'path') return { pts: cleanPoints(v?.pts), closed: !!v?.closed };
  if (kind === 'oval') {
    const k = 0.5523 * 50;
    return {
      closed: true,
      pts: [
        { x: 50, y: 0, ix: 50 - k, iy: 0, ox: 50 + k, oy: 0 }, { x: 100, y: 50, ix: 100, iy: 50 - k, ox: 100, oy: 50 + k },
        { x: 50, y: 100, ix: 50 + k, iy: 100, ox: 50 - k, oy: 100 }, { x: 0, y: 50, ix: 0, iy: 50 + k, ox: 0, oy: 50 - k },
      ],
    };
  }
  const star = kind === 'star';
  const n = Math.max(3, Math.min(60, Math.round((star ? v?.points : v?.sides) ?? 5)));
  return { closed: true, pts: corners(n, star, Math.max(5, Math.min(100, v?.depth ?? 45))).map(([x, y]) => ({ x: r2(x), y: r2(y) })) };
}
