/* Server code only. The frozen copies of the designer models (public/modeles/<modèle>/<empreinte>/, made by
   scripts/figer-modele.mjs). A client's store reads the copy she bought: it is named by its content, never written
   again, and never falls back on the model at its source. Changing a model changes no store already sold. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import versions from '../../public/modeles/versions.json';

type Version = { version: number; hash: string; date: string };
const ALL = versions as Record<string, Version[]>;
/** Where the browser takes the pictures, styles and scripts of a copy (an address that does not depend on hers). */
const ORIGIN = (process.env.JEERE_MODELS_ORIGIN || 'https://admin.jehre.com').replace(/\/+$/, '') + '/modeles/';
const DIR = join(process.cwd(), 'public', 'modeles');

export const isFrozen = (model: string, hash: unknown): boolean => typeof hash === 'string' && !!ALL[model]?.some((v) => v.hash === hash);
/** The last copy of a model: the one a new buyer receives. */
export const latestFrozen = (model: string): string | null => ALL[model]?.at(-1)?.hash ?? null;
export const frozenBase = (model: string, hash: string): string => `${ORIGIN}${model}/${hash}/`;

const kept = new Map<string, string>();
/** A text file of a copy (a page, a script), or null when the copy has no such file. */
export async function frozenFile(model: string, hash: string, path: string): Promise<string | null> {
  if (!isFrozen(model, hash) || !/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:html|js)$/i.test(path)) return null;
  const key = `${model}/${hash}/${path}`;
  const had = kept.get(key);
  if (had !== undefined) return had;
  try {
    const text = await readFile(join(DIR, model, hash, path), 'utf8');
    kept.set(key, text);
    return text;
  } catch { return null; }
}
