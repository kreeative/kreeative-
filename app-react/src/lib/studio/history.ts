/* Jehre Studio — undo / redo. The documents are never changed in place (doc.ts), so the history only keeps
   references. Changes of the same kind made in a row (dragging a number, typing a colour: same `key`, less than a
   second apart) count as one step. */

export interface History<T> { past: T[]; present: T; future: T[]; key: string | null; at: number }

const LIMIT = 200;
const MERGE_MS = 1000;

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], key: null, at: 0 });

/** A new state. `key`: changes with the same key in a row merge into one step. */
export function push<T>(h: History<T>, next: T, key: string | null = null, now = Date.now()): History<T> {
  if (next === h.present) return h;
  if (key && key === h.key && now - h.at < MERGE_MS && h.past.length) return { ...h, present: next, future: [], at: now };
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], key, at: now };
}
export const canUndo = <T>(h: History<T>): boolean => h.past.length > 0;
export const canRedo = <T>(h: History<T>): boolean => h.future.length > 0;
export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future], key: null, at: 0 };
}
export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), key: null, at: 0 };
}
/** A state that replaces everything (a version restored, the document reloaded): one step, still undoable. */
export const reset = <T>(h: History<T>, next: T): History<T> => push(h, next, null);
