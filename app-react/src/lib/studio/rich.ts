/* Jehre Studio — the rich text of a text (doc.ts › RichBlock): bold, italic, underline, strike and a link on PART of
   a text, bulleted and numbered lists, a quote. It is kept as plain data (never HTML): the canvas sends what was
   written in place (frame.ts reads its DOM into blocks), cleanRich keeps only what is known, and richHtml draws it
   with every word escaped and every address made safe (render.ts safeUrl): nothing the visitor's browser could run. */

import type { RichBlock, Span } from './doc';

const MAX_BLOCKS = 200, MAX_CHARS = 20000;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const same = (a: Span, b: Span): boolean => !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u && !!a.s === !!b.s && (a.href ?? '') === (b.href ?? '');

/** what was sent (by the canvas, or a document from anywhere) → only known blocks and marks; null: nothing */
export function cleanRich(v: unknown): RichBlock[] | undefined {
  if (!Array.isArray(v)) return undefined;
  let chars = 0;
  const out: RichBlock[] = [];
  for (const b of v.slice(0, MAX_BLOCKS) as RichBlock[]) {
    if (!b || typeof b !== 'object' || !['p', 'li', 'quote'].includes(b.k) || !Array.isArray(b.s)) continue;
    const blk: RichBlock = { k: b.k, s: [] };
    if (b.k === 'li') blk.list = b.list === 'ol' ? 'ol' : 'ul';
    for (const sp of b.s.slice(0, 400) as Span[]) {
      if (!sp || typeof sp.t !== 'string' || !sp.t) continue;
      const t = sp.t.replace(/\r/g, '').slice(0, Math.max(0, MAX_CHARS - chars));
      if (!t) break;
      chars += t.length;
      const s: Span = { t };
      if (sp.b) s.b = true; if (sp.i) s.i = true; if (sp.u) s.u = true; if (sp.s) s.s = true;
      if (typeof sp.href === 'string' && sp.href.trim()) s.href = sp.href.trim().slice(0, 500);
      const last = blk.s[blk.s.length - 1];
      if (last && same(last, s)) last.t += s.t; else blk.s.push(s);
    }
    out.push(blk);
  }
  // no empty lines at the end
  while (out.length && !out[out.length - 1]!.s.length && out[out.length - 1]!.k === 'p') out.pop();
  return out.length ? out : undefined;
}

/** its words, as plain text (a block per line) */
export const richText = (r: RichBlock[]): string => r.map((b) => b.s.map((s) => s.t).join('')).join('\n');
/** does it need more than plain text (a mark, a link, a list, a quote)? */
export const isRich = (r: RichBlock[] | undefined): boolean => !!r?.some((b) => b.k !== 'p' || b.s.some((s) => s.b || s.i || s.u || s.s || s.href));
/** does it need blocks of its own (a list, a quote): the text is then drawn as a <div> holding them */
export const hasBlocks = (r: RichBlock[] | undefined): boolean => !!r?.some((b) => b.k !== 'p');

function spans(list: Span[], link: (href: string) => string | undefined): string {
  return list.map((s) => {
    let h = esc(s.t).replace(/\n/g, '<br>');
    if (s.b) h = `<strong>${h}</strong>`;
    if (s.i) h = `<em>${h}</em>`;
    if (s.u) h = `<u>${h}</u>`;
    if (s.s) h = `<s>${h}</s>`;
    const href = s.href ? link(s.href) : undefined;
    if (href) h = `<a href="${esc(href)}">${h}</a>`;
    return h;
  }).join('');
}
/** Its HTML: inline (blocks joined by <br>, inside the text's own tag) or, with a list or a quote, its blocks.
 *  `link`: an address made safe (undefined: no link, its words stay). */
export function richHtml(r: RichBlock[], link: (href: string) => string | undefined): string {
  if (!hasBlocks(r)) return r.map((b) => spans(b.s, link)).join('<br>');
  let out = '', list: 'ul' | 'ol' | null = null;
  for (const b of r) {
    if (b.k === 'li') {
      if (list !== b.list) { if (list) out += `</${list}>`; list = b.list ?? 'ul'; out += `<${list}>`; }
      out += `<li>${spans(b.s, link)}</li>`;
      continue;
    }
    if (list) { out += `</${list}>`; list = null; }
    out += b.k === 'quote' ? `<blockquote>${spans(b.s, link)}</blockquote>` : `<p>${spans(b.s, link) || '<br>'}</p>`;
  }
  if (list) out += `</${list}>`;
  return out;
}
/** plain text → its blocks (a line each) */
export const plainRich = (text: string): RichBlock[] => text.split('\n').map((t) => ({ k: 'p' as const, s: t ? [{ t }] : [] }));
