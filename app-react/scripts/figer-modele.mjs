// Fige un modèle : une copie complète et définitive du modèle, tel qu'il est sur kreeative.xyz, dans
// public/modeles/<modèle>/<empreinte>/. Les boutiques des clientes lisent cette copie, jamais le modèle d'origine :
// le modifier ne change donc aucune boutique. L'empreinte vient du contenu : le même modèle donne la même copie, et une
// copie déjà faite n'est jamais réécrite.
//
//   node scripts/figer-modele.mjs soyeuse [michou …]   fige ces modèles (tous : --tous)
//   node scripts/figer-modele.mjs --verifier           dit si le modèle d'origine a changé depuis sa dernière copie, et
//                                                      contrôle que les copies n'ont pas été retouchées
//
// La liste des fichiers vient de la branche du portfolio (lue seulement, jamais modifiée) ; chaque fichier est comparé à
// ce que kreeative.xyz sert vraiment. Ensuite : mettre l'app en ligne, PUIS passer la migration écrite par ce script
// (public.model_versions), qui donne cette copie aux prochaines acheteuses.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(APP, 'public/modeles');
const LIST = join(OUT, 'versions.json');
const MIGRATIONS = join(APP, '../concepts/jeere/supabase/migrations');
const BRANCH = process.env.PORTFOLIO_BRANCH || 'origin/claude/kreeative-portfolio-design-n2a770';
const LIVE = 'https://kreeative.xyz/concepts/';
const MODELS = ['seve', 'soyeuse', 'michou', 'anse', 'regard', 'vernie', 'minuit'];
const KEEP = /\.(html|css|js|mjs|json|webp|avif|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|mp4|webm)$/i;

const git = (...a) => execFileSync('git', a, { cwd: APP, maxBuffer: 256e6 });
const sha = (b) => createHash('sha256').update(b).digest('hex');
const printOf = (files) => sha([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, b]) => `${p}\0${sha(b)}\n`).join('')).slice(0, 12);
const list = () => (existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : {});

function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), base) : [[relative(base, join(dir, e.name)).split('\\').join('/'), readFileSync(join(dir, e.name))]]));
}

/** The files of a model as kreeative.xyz serves them now. */
async function source(model) {
  const root = `concepts/${model}/`;
  const names = git('ls-tree', '-r', '--name-only', '--full-tree', BRANCH, '--', root).toString().split('\n').filter((f) => KEEP.test(f)).map((f) => f.slice(root.length));
  if (!names.includes('index.html')) throw new Error(`${model} : modèle introuvable sur ${BRANCH}`);
  const files = new Map();
  for (const name of names) {
    const own = git('show', `${BRANCH}:${root}${name}`);
    const r = await fetch(LIVE + model + '/' + name.replace(/(^|\/)index\.html$/, '$1'));
    if (!r.ok) throw new Error(`${model}/${name} : kreeative.xyz répond ${r.status}`);
    const live = Buffer.from(await r.arrayBuffer());
    if (!own.equals(live)) throw new Error(`${model}/${name} : la branche et kreeative.xyz diffèrent (le modèle n'est pas encore en ligne ?)`);
    files.set(name, live);
  }
  return files;
}

const args = process.argv.slice(2);
if (args.includes('--verifier')) {
  const all = list();
  let bad = 0;
  for (const [model, versions] of Object.entries(all)) {
    for (const v of versions) {
      const dir = join(OUT, model, v.hash);
      const now = existsSync(dir) ? printOf(new Map(walk(dir))) : 'absente';
      if (now !== v.hash) { bad++; console.log(`✗ ${model} version ${v.version} : la copie a été retouchée (${now})`); }
    }
    if (args.includes('--local')) continue;
    const last = versions[versions.length - 1];
    const live = printOf(await source(model));
    console.log(live === last.hash ? `✓ ${model} : version ${last.version}, à jour` : `• ${model} : le modèle a changé depuis la version ${last.version} — à figer pour les prochaines acheteuses`);
  }
  if (bad) process.exit(1);
  console.log('Les copies sont intactes.');
  process.exit(0);
}

const want = args.includes('--tous') ? MODELS : args.filter((a) => MODELS.includes(a));
if (!want.length) { console.log(`Quel modèle ? ${MODELS.join(', ')} ou --tous`); process.exit(1); }
const all = list(), made = [];
for (const model of want) {
  const files = await source(model), hash = printOf(files), had = all[model] ?? [];
  if (had.some((v) => v.hash === hash)) { console.log(`${model} : déjà figé (${hash})`); continue; }
  for (const [name, body] of files) { const to = join(OUT, model, hash, name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, body); }
  const v = { version: had.length + 1, hash, date: new Date().toISOString().slice(0, 10) };
  all[model] = [...had, v]; made.push({ model, ...v });
  console.log(`${model} : version ${v.version} (${hash}), ${files.size} fichiers`);
}
if (made.length) {
  writeFileSync(LIST, JSON.stringify(all, null, 2) + '\n');
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const file = join(MIGRATIONS, `${stamp}_jeere_modeles_figes_${made.map((m) => `${m.model}_v${m.version}`).join('_').slice(0, 80)}.sql`);
  writeFileSync(file, `-- Les copies figées faites par app-react/scripts/figer-modele.mjs. À passer APRÈS la mise en ligne de l'app.\ninsert into public.model_versions (model, version, hash) values\n${made.map((m) => `  ('${m.model}', ${m.version}, '${m.hash}')`).join(',\n')}\non conflict do nothing;\n`);
  console.log('Migration écrite :', relative(process.cwd(), file));
}
