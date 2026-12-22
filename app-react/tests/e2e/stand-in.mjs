// Jehre E2E — a stand-in Supabase for what the SERVER reads (a public store's row, /b/<boutique>/): port 3199.
// The app is started with JEERE_SB_URL pointing here (playwright.config.ts). Nothing real is read or written.
import { createServer } from 'node:http';

const PORT = Number(process.env.SB_PORT ?? 3199);
const fiche = {
  version: 1, template: 'cocody', theme: { palette: 'hibiscus', fonts: 'doux', radius: 'round', buttons: 'solid', intensity: 'vivid' },
  store: { name: 'Boutique E2E', city: 'Abidjan', niche: 'hair', tagline: 'Perruques et mèches', whatsapp: '07 07 12 34 56', pay: { orange: '+2250707000001' } },
  payments: { wave: false, orange: true, mtn: false, moov: false, cod: true, card: false },
  sections: [{ id: 's2', type: 'delivery', enabled: true, settings: { title: 'Livraison', text: '', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }],
  products: [
    { id: 'p1', name: 'Perruque lisse', price: 45000, category: 'Perruques', art: 'hair', color: '#9C6B4E' },
    { id: 'p2', name: 'Mèches ondulées', price: 12000, category: 'Mèches', art: 'hair', color: '#3B2A20' },
  ],
  pages: [],
};
export const E2E_STORE = { id: 'aaaaaaaa-0000-4000-8000-0000000000e2', slug: 'boutique-e2e', fiche, show_badge: true, published: true, published_at: '2026-11-01T10:00:00Z', custom_domain: null, domain_status: 'none', updated_at: '2026-11-01T10:00:00Z' };

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (url.pathname === '/health') return send(200, { ok: true });
  if (url.pathname === '/rest/v1/stores') {
    const slug = (url.searchParams.get('slug') || '').replace(/^eq\./, '');
    return send(200, url.searchParams.get('published') === 'is.true' && slug === E2E_STORE.slug ? [E2E_STORE] : []);
  }
  if (url.pathname === '/rest/v1/rpc/store_preview') return send(200, null);
  send(404, {});
}).listen(PORT, () => console.log(`stand-in Supabase on ${PORT}`));
