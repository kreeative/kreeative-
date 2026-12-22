import { catalogueResponse, fetchPreview, fetchRow, JEHRE_HOST, MODEL_NAMES, modelNamed, modelOf, modelPage, ownOrigin, SHOP_HOST, siteOf, STUDIO, studioPage, studioRedirect, studioRedirects, withStudioStore } from '@/lib/storeServer';

/* A store's own address: <slug>.store.jehre.com, or her domain once verified (étape 3: the work of the current site's
   api/store.js for these hosts). The current site's project, which holds those domains, passes each request here
   with the host it was asked for (?hote=); else the request's own host is read.
   - her site: the model she bought, or the site made for her, with her store in it (lib/storeServer modelPage);
   - /catalogue.csv: her products for Meta;
   - /panier, /paiement, /confirmation: the cart and the payment, on jehre.com/b/<slug>/ (as her site's buttons do);
   - her Studio site: its redirections first (« Réglages du site › Redirections »; never for a model store);
     any page it published (/en/… for its other languages) (one page per path, up to 40); /produits/<id>/ that it did not publish
     goes to /produits/?p=<id> (her product template); any other unknown path to her home page;
   - no site to show, or no store: jehre.com/b/<slug>/ says which (« Boutique en préparation » / « introuvable »). */

export const dynamic = 'force-dynamic';

const page = (html: string, cache: string) => new Response(html, {
  status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
});
const go = (url: string, status: 302 | 307 | 308, cache = 'no-store') => new Response(null, { status, headers: { Location: url, 'Cache-Control': cache } });
const unreachable = () => new Response('Boutique momentanément indisponible. Réessayez dans un instant.', {
  status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '30' },
});

export async function GET(req: Request, { params }: { params: Promise<{ chemin?: string[] }> }) {
  const u = new URL(req.url);
  const { chemin = [] } = await params;
  const asked = u.searchParams.get('hote') || req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const host = (asked.split(',')[0] || '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host || JEHRE_HOST.test(host)) return go('https://jehre.com/', 302);
  const fromHost = (SHOP_HOST.exec(host) || [])[1] || '';
  const rest = chemin.map((p) => decodeURIComponent(p)).join('/');

  if (rest === 'catalogue.csv') return fromHost ? catalogueResponse(fromHost) : new Response('Boutique introuvable', { status: 404 });

  const apercu = u.searchParams.get('apercu') || '';
  const got = apercu && fromHost ? await fetchPreview(fromHost, apercu) : await fetchRow(fromHost ? { slug: fromHost } : { host });
  if (!got.ok) {
    if (got.code === 'network') return unreachable();
    return go('https://jehre.com/b/' + (fromHost || '') + (fromHost ? '/' : ''), 302, 'public, max-age=0, s-maxage=10');
  }
  const row = got.row;
  const query = new URLSearchParams(u.searchParams);
  query.delete('hote');
  const qs = query.toString() ? '?' + query.toString() : '';

  // the cart and the payment stay on Jehre's address (her site's buttons already send there)
  const flow = /^(panier|paiement|confirmation)(?:\/|$)/.exec(rest);
  if (flow) return go('https://jehre.com/b/' + row.slug + '/' + flow[1] + '/' + qs, 307);

  // the editor and « Aperçu » (?apercu=<token>&edition=1, her private token only): her model's page prepared as her
  // site online, her draft drawn on it by the connector (lib/storeServer modelPage, edit). The model is the one the
  // editor works on (?modele=), else hers; never her Studio site (it has its own editor).
  if (row.preview && u.searchParams.get('edition') === '1') {
    const asked = (u.searchParams.get('modele') || '').toLowerCase();
    const model = MODEL_NAMES[asked] ? await modelNamed(row.slug, asked) : await modelOf(row.slug);
    const html = model ? await modelPage(model, rest, row, ownOrigin(row), { edit: true }) : null;
    if (html) return page(html, 'private, no-store');
    // a page her model does not have: her home page, as online (the private link kept)
    return model && rest ? go('/' + qs, 302) : unreachable();
  }

  const site = await siteOf(row.slug);
  if (!site) return go('https://jehre.com/b/' + row.slug + '/', 302);
  // her Studio site: its redirections first (/blog/* → /journal/*; a loop is never followed). A model store never
  // reads them: its answer is unchanged.
  const studio = site.model === STUDIO;
  if (studio) {
    const [rules, own] = await Promise.all([studioRedirects(row.slug), studioPage(row.slug, rest)]);
    const hit = studioRedirect(rules, rest);
    if (hit) return new Response(null, { status: hit.code, headers: { Location: hit.to + (hit.to.includes('?') ? '' : qs), 'Cache-Control': row.preview ? 'no-store' : 'public, max-age=0, s-maxage=60' } });
    const studioHtml = withStudioStore(own, row);
    if (studioHtml) return page(studioHtml, row.preview ? 'private, no-store' : 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
  }
  const html = studio ? null : await modelPage(site, rest, row, ownOrigin(row));
  if (html) return page(html, row.preview ? 'private, no-store' : 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
  // her Studio site: a product with no page of its own (added since, or a site of more than 40 pages) is shown by
  // her product template, /produits/?p=<id> (its connector reads the product there)
  const product = studio ? /^produits\/([A-Za-z0-9_-]{1,64})\/?$/.exec(rest) : null;
  if (product) {
    query.set('p', product[1]!);
    return go('/produits/?' + query.toString(), 302, 'public, max-age=0, s-maxage=60');
  }
  // a page her site does not have: her home page; her home page out of reach: try again in a moment
  if (rest) return go('/' + qs, 302);
  return unreachable();
}
