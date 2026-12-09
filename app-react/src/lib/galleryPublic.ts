import { fileLinks, type TemplateKind } from './gallery';
import { MODELS, modelDemo, modelThumb } from './models';
import { supabase } from './supabase';

/* The public gallery (jehre.com/modeles/): the 7 models of Kreeative and the designers' templates Jehre validated.
   Read with the publishable key from two views only (migration 20261213100000_jeere_gallery.sql): a template that is
   not validated is never in them. */

export interface PublicDesigner { id: string; handle: string; public_name: string; country: string; portfolio: string; bio: string | null; photo: string | null }
interface Row { id: string; designer_id: string; name: string; trade: string; kind: TemplateKind; style: string | null; price: number; demo_url: string | null; pages: { path: string; name: string; role?: string }[]; shots: string[]; published_at: string | null }
/** One card of the gallery. */
export interface GalleryItem {
  id: string; by: 'kreeative' | 'designer'; name: string; trade: string; kind: TemplateKind; style: string; price: number;
  /** where its card leads */ href: string; demo: string | null; thumb: string | null; pages: { path: string; name: string }[];
  designer: { name: string; handle: string | null; photo: string | null }; publishedAt: string | null;
}
export const KREEATIVE = { name: 'Kreeative', handle: null, photo: null };
/** The style of each model of Kreeative (the gallery's filter). */
const KREEATIVE_STYLE: Record<string, string> = { seve: 'Doux', soyeuse: 'Coloré', michou: 'Audacieux', anse: 'Luxe', regard: 'Minimal', vernie: 'Doux', minuit: 'Luxe' };
/** Their order in « Populaires » until there are sales to count: the premium ones first. */
const RANK: Record<string, number> = { gold: 0, silver: 1 };

export const kreeativeItems = (): GalleryItem[] => MODELS
  .map((m, i) => ({ m, i }))
  .sort((a, b) => (RANK[a.m.tier ?? ''] ?? 2) - (RANK[b.m.tier ?? ''] ?? 2) || a.i - b.i)
  .map(({ m }) => ({
    id: m.slug, by: 'kreeative' as const, name: m.name, trade: m.kind.replace(/ · rendez-vous$/, ''), kind: (m.rdv ? 'rendez-vous' : 'boutique') as TemplateKind,
    style: KREEATIVE_STYLE[m.slug] ?? 'Minimal', price: m.price, href: `/modeles/${m.slug}/`, demo: modelDemo(m.slug), thumb: modelThumb(m.slug), pages: [],
    designer: KREEATIVE, publishedAt: null,
  }));

export const templatePage = (id: string): string => `/modeles/t/${id}/`;
function item(r: Row, d: PublicDesigner | undefined, links: Record<string, string>): GalleryItem {
  return {
    id: r.id, by: 'designer', name: r.name, trade: r.trade, kind: r.kind, style: r.style ?? 'Minimal', price: r.price, href: templatePage(r.id), demo: r.demo_url,
    thumb: r.shots[0] ? links[r.shots[0]] ?? null : null, pages: (r.pages ?? []).map((p) => ({ path: p.path, name: p.name })),
    designer: { name: d?.public_name ?? '', handle: d?.handle ?? null, photo: d?.photo ?? null }, publishedAt: r.published_at,
  };
}
const COLS = 'id, designer_id, name, trade, kind, style, price, demo_url, pages, shots, published_at';
const DCOLS = 'id, handle, public_name, country, portfolio, bio, photo';
async function withDesigners(rows: Row[], known?: PublicDesigner[]): Promise<GalleryItem[]> {
  const ids = Array.from(new Set(rows.map((r) => r.designer_id)));
  const people = known ?? (ids.length ? ((await supabase().from('gallery_designers').select(DCOLS).in('id', ids)).data ?? []) as PublicDesigner[] : []);
  const links = await fileLinks(rows.map((r) => r.shots[0]).filter((x): x is string => !!x));
  const by = new Map(people.map((p) => [p.id, p]));
  return rows.map((r) => item(r, by.get(r.designer_id), links));
}

/** Every validated template of the designers (null when the server did not answer). */
export async function designerItems(): Promise<GalleryItem[] | null> {
  const { data, error } = await supabase().from('gallery_templates').select(COLS).order('published_at', { ascending: false });
  if (error) return null;
  return withDesigners((data ?? []) as Row[]);
}
/** A designer's public page: her profile and her validated templates; null when there is no such page. */
export async function designerPage(handle: string): Promise<{ designer: PublicDesigner; items: GalleryItem[] } | null | undefined> {
  const { data, error } = await supabase().from('gallery_designers').select(DCOLS).eq('handle', handle).maybeSingle();
  if (error) return undefined;
  if (!data) return null;
  const d = data as PublicDesigner;
  const t = await supabase().from('gallery_templates').select(COLS).eq('designer_id', d.id).order('published_at', { ascending: false });
  return { designer: d, items: await withDesigners((t.data ?? []) as Row[], [d]) };
}
/** One validated template, its designer, and her other templates. */
export async function templateById(id: string): Promise<{ item: GalleryItem; designer: PublicDesigner | null; others: GalleryItem[]; shots: string[] } | null | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await supabase().from('gallery_templates').select(COLS).eq('id', id).maybeSingle();
  if (error) return undefined;
  if (!data) return null;
  const r = data as Row;
  const page = await supabase().from('gallery_designers').select(DCOLS).eq('id', r.designer_id).maybeSingle();
  const d = (page.data ?? null) as PublicDesigner | null;
  const rest = await supabase().from('gallery_templates').select(COLS).eq('designer_id', r.designer_id).neq('id', r.id).limit(6);
  const [mine, others] = await Promise.all([withDesigners([r], d ? [d] : []), withDesigners((rest.data ?? []) as Row[], d ? [d] : [])]);
  const links = await fileLinks(r.shots);
  return { item: mine[0]!, designer: d, others, shots: r.shots.map((p) => links[p]).filter((x): x is string => !!x) };
}

/* ---------------------------------------------------------------- the filters */
export type Tab = 'populaires' | 'nouveaux' | 'kreeative' | 'petits';
export const TABS: [Tab, string][] = [['populaires', 'Populaires'], ['nouveaux', 'Nouveaux'], ['kreeative', 'Par Kreeative'], ['petits', 'Petits prix']];
export const PRICES: [string, string, (n: number) => boolean][] = [
  ['bas', 'Moins de 50 000', (n) => n < 50000], ['moyen', '50 000 à 150 000', (n) => n >= 50000 && n <= 150000], ['haut', 'Plus de 150 000', (n) => n > 150000],
];
/** « Petits prix »: up to 50 000 F. */
export const SMALL_PRICE = 50000;
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Each filter is a list: several trades (or types, prices, styles) at once; empty: no filter. */
export interface Filters { q: string; tab: Tab; trade: string[]; kind: string[]; price: string[]; style: string[] }
export function filterGallery(all: GalleryItem[], f: Filters): GalleryItem[] {
  const words = fold(f.q).split(/\s+/).filter(Boolean);
  let out = all.filter((x) => {
    const text = fold(`${x.name} ${x.trade} ${x.style} ${x.designer.name} ${x.kind}`);
    if (words.some((w) => !text.includes(w))) return false;
    if (f.trade.length && !f.trade.includes(x.trade)) return false;
    if (f.kind.length && !f.kind.includes(x.kind)) return false;
    if (f.style.length && !f.style.includes(x.style)) return false;
    if (f.price.length && !PRICES.some((y) => f.price.includes(y[0]) && y[2](x.price))) return false;
    if (f.tab === 'kreeative' && x.by !== 'kreeative') return false;
    if (f.tab === 'petits' && x.price > SMALL_PRICE) return false;
    return true;
  });
  if (f.tab === 'nouveaux') out = out.slice().sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  if (f.tab === 'petits') out = out.slice().sort((a, b) => a.price - b.price);
  return out;
}
