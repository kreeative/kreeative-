/* Jehre Studio — « Réglages du site › Redirections » (version 8). Pure: the editor checks them, her address serves
   them (lib/storeServer › studioRedirect, the vitrine route), for a Studio site only: a model store never reads them.

   A redirection { id, from, to, code }:
     from   a path of her address: /ancienne-page/ (the final slash is added), or a beginning ending with * :
            /blog/* takes every address under /blog/
     to     a path (/journal/, /journal/* : what * took is put back there), or an https address
     code   301 (for good: search engines keep the new address) or 302 (for a while)
   An exact `from` wins over a beginning; of two beginnings, the longer wins. A chain that comes back to its start (a
   loop) is refused: checkRedirects says which, and resolveRedirect never follows more than 10 steps. */

export interface RedirectRule { id: string; from: string; to: string; code: 301 | 302 }
export type RedirectError = 'from' | 'to' | 'same' | 'twice' | 'loop' | 'star';
export const REDIRECT_ERROR: Record<RedirectError, string> = {
  from: 'Départ : une adresse comme /ancienne-page/ ou /blog/*.',
  to: 'Arrivée : une adresse comme /nouvelle-page/ ou https://…',
  same: 'Le départ et l’arrivée sont la même adresse.',
  twice: 'Ce départ a déjà une redirection.',
  loop: 'Ces redirections tournent en rond.',
  star: 'L’étoile * de l’arrivée demande une étoile au départ.',
};
const SEG = '[a-z0-9._~%-]+';
const FROM_RE = new RegExp(`^/(${SEG}/)*(${SEG}/?|\\*)?$`, 'i');
const TO_PATH_RE = new RegExp(`^/(${SEG}/)*(${SEG}/?|\\*)?$`, 'i');

/** what she typed → a path: « ancienne page » → /ancienne-page/, « /blog/* » stays; an https address stays */
export function cleanFrom(v: string): string {
  let s = v.trim();
  if (!s) return '';
  try { if (/^https?:\/\//i.test(s)) s = new URL(s).pathname; } catch { /* as typed */ }
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/{2,}/g, '/').replace(/\s+/g, '-');
  if (!s.endsWith('*') && !s.endsWith('/') && !/\.[a-z0-9]{2,5}$/i.test(s)) s += '/';
  return s.toLowerCase();
}
export function cleanTo(v: string): string {
  const s = v.trim();
  if (/^https:\/\//i.test(s)) return s;
  if (/^http:\/\//i.test(s)) return 'https://' + s.slice(7);
  return s ? cleanFrom(s) : '';
}
const isWild = (from: string) => from.endsWith('*');
const okTo = (to: string) => /^https:\/\/[a-z0-9.-]+(\/[^\s"<>]*)?$/i.test(to) || TO_PATH_RE.test(to);

/** The redirection an address follows (its new address, its code), or null. `path` starts with / (a final slash or
 *  not: both are tried). Exact first, then the longest beginning; one step only. */
export function matchRedirect(list: RedirectRule[] | undefined, path: string): { to: string; code: 301 | 302; id: string } | null {
  if (!list?.length) return null;
  const p = path.endsWith('/') ? path : path + '/';
  const bare = p.replace(/\/$/, '');
  const exact = list.find((r) => !isWild(r.from) && (r.from === p || r.from === bare || r.from === path));
  if (exact) return { to: exact.to, code: exact.code, id: exact.id };
  let best: RedirectRule | null = null;
  for (const r of list) {
    if (!isWild(r.from)) continue;
    const stem = r.from.slice(0, -1);
    if ((p.startsWith(stem) || bare === stem.replace(/\/$/, '')) && (!best || stem.length > best.from.length - 1)) best = r;
  }
  if (!best) return null;
  const stem = best.from.slice(0, -1);
  const rest = p.startsWith(stem) ? p.slice(stem.length) : '';
  const to = best.to.endsWith('*') ? best.to.slice(0, -1) + rest : best.to;
  return { to, code: best.code, id: best.id };
}

/** Where an address ends after its redirections (at most 10 steps): null when none applies, 'loop' when it comes back. */
export function resolveRedirect(list: RedirectRule[] | undefined, path: string): { to: string; code: 301 | 302 } | 'loop' | null {
  let cur = path, code: 301 | 302 = 301, any = false;
  const seen = new Set<string>([norm(path)]);
  for (let i = 0; i < 10; i++) {
    const m = matchRedirect(list, cur);
    if (!m) break;
    any = true;
    if (m.code === 302) code = 302;
    if (/^https:\/\//i.test(m.to)) return { to: m.to, code };
    cur = m.to;
    if (seen.has(norm(cur))) return 'loop';
    seen.add(norm(cur));
  }
  return any ? (matchRedirect(list, cur) ? 'loop' : { to: cur, code }) : null;
}
const norm = (p: string) => (p.endsWith('/') ? p : p + '/');

/** What is wrong with each redirection (by id): its form, a same start twice, a loop. */
export function checkRedirects(list: RedirectRule[] | undefined): Record<string, RedirectError> {
  const out: Record<string, RedirectError> = {};
  const rules = list ?? [];
  rules.forEach((r, i) => {
    if (!FROM_RE.test(r.from) || r.from === '/' || r.from === '/*') { out[r.id] = 'from'; return; }
    if (!r.to || !okTo(r.to)) { out[r.id] = 'to'; return; }
    if (r.to.endsWith('*') && !isWild(r.from)) { out[r.id] = 'star'; return; }
    if (norm(r.from) === norm(r.to)) { out[r.id] = 'same'; return; }
    if (rules.slice(0, i).some((x) => x.from === r.from)) { out[r.id] = 'twice'; return; }
  });
  const ok = rules.filter((r) => !out[r.id]);
  for (const r of ok) {
    // a loop: from this start (its own sample address when it is a beginning), the chain comes back
    const sample = isWild(r.from) ? r.from.slice(0, -1) + 'x/' : r.from;
    if (resolveRedirect(ok, sample) === 'loop') out[r.id] = 'loop';
  }
  return out;
}
