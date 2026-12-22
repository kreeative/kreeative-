// The E2E suite's test session: a fake seller (Kady) signed in, and every call to Supabase answered here.
// Nothing is read from or written to the real database; Jehre's own live addresses are blocked outright.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const SUPABASE = 'https://aezchxfvzfoqlvzchqyk.supabase.co';
const TOKEN_KEY = 'sb-aezchxfvzfoqlvzchqyk-auth-token';
const CONNECT = readFileSync(new URL('../../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');

export const USER = {
  id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kady@exemple.com',
  created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z',
  user_metadata: { first_name: 'Kady', has_password: true }, app_metadata: {},
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
/** a session as Supabase keeps it in the browser (the token is never checked: every answer comes from this file) */
export const session = () => ({
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: now() + 3600, amr: [{ method: 'otp', timestamp: now() - 60 }] })}.sig`,
  token_type: 'bearer', expires_in: 3600, expires_at: now() + 3600, refresh_token: 'refresh', user: USER,
});

const STORE_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
/** her store: the MICHOU model bought, three products, two delivery zones, Wave and cash on delivery */
export const makeWorld = () => ({
  calls: [],
  profile: { id: USER.id, first_name: 'Kady', phone: '+2250707123456', store_name: 'Boutique Test', plan: 'gratuit', studio: null, created_at: '2026-11-01T10:00:00Z' },
  models: [{ model: 'michou', install: false }],
  stores: [{
    id: STORE_ID, slug: 'boutique-test', published: true, published_at: '2026-12-01T10:00:00Z', custom_domain: null, domain_status: 'none', plan: 'essentiel', updated_at: '2026-12-10T10:00:00.000Z', owner: USER.id,
    fiche: {
      version: 3, template: 'douce', theme: { accent: '#C2410C' },
      sections: [{ id: 's1', type: 'hero' }, { id: 's7', type: 'delivery', enabled: true, settings: { title: 'Nos frais de livraison', text: 'Texte.', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }],
      payments: { wave: true, orange: false, cod: true },
      store: { name: 'Boutique Test', city: 'Abidjan', whatsapp: '+2250707123456', model: 'michou' },
      products: [
        { id: 'p1', name: 'Beurre de karité brut', price: 6500, category: 'Corps', description: 'Pot de 250 g.', badge: 'best', art: 'jar', color: '#EFEEE5', image: null, photo: null },
        { id: 'p2', name: 'Savon noir au karité', price: 3000, category: 'Corps', description: '', badge: '', art: 'soap', color: '#DDD', image: null, photo: null },
        { id: 'p3', name: 'Huile de coco vierge', price: 4500, category: 'Cheveux', description: '', badge: 'new', art: 'bottle', color: '#EEE', image: null, photo: null },
      ],
    },
  }],
  team: [{ user_id: USER.id, email: USER.email, first_name: 'Kady', role: 'owner', mode: 'owner' }],
  invites: [],
});

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: body === undefined ? '' : JSON.stringify(body) });

/** Supabase, answered from `world` (REST, RPC, edge functions, auth) */
async function supabase(route, world) {
  const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname;
  if (method === 'OPTIONS') return json(route, 204);
  const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
  world.calls.push({ method, path: p, query: url.search, body });
  const store = world.stores[0];
  switch (p) {
    case '/auth/v1/user': return json(route, 200, USER);
    case '/auth/v1/logout': return json(route, 204);
    case '/rest/v1/profiles':
      if (method === 'PATCH') { Object.assign(world.profile, body); return json(route, 204); }
      return json(route, 200, (req.headers().accept ?? '').includes('vnd.pgrst.object') ? world.profile : [world.profile]);
    case '/rest/v1/rpc/my_two_factor': return json(route, 200, false);
    case '/rest/v1/rpc/accept_store_invites': return json(route, 200, []);
    case '/rest/v1/rpc/my_store_preview': return json(route, 200, null);
    case '/rest/v1/rpc/my_stores': return json(route, 200, world.stores.map((s) => ({ id: s.id, slug: s.slug })));
    case '/rest/v1/rpc/my_models': return json(route, 200, world.models);
    case '/rest/v1/rpc/my_product_stock': return json(route, 200, {});
    case '/rest/v1/rpc/my_ext_stores': return json(route, 200, []);
    case '/rest/v1/rpc/store_team': return json(route, 200, world.team);
    case '/rest/v1/rpc/store_visits_live': return json(route, 200, { ok: false, reason: 'plan' });
    case '/rest/v1/rpc/slug_available': return json(route, 200, { available: true, reason: 'ok' });
    case '/rest/v1/rpc/my_referral_code': return json(route, 200, 'boutique-test');
    case '/rest/v1/rpc/my_referral_offer': return json(route, 200, null);
    case '/rest/v1/rpc/my_referrals': return json(route, 200, []);
    case '/rest/v1/rpc/my_ambassador': return json(route, 200, { name: '', photo: '', paypal: '', welcomed: true, code: 'boutique-test', codeFree: false });
    case '/rest/v1/rpc/my_ambassador_quiz': return json(route, 200, true);
    case '/rest/v1/rpc/my_earnings': return json(route, 200, { balances: [], earnings: [], payouts: [] });
    case '/rest/v1/rpc/my_milestones': return json(route, 200, []);
    case '/rest/v1/rpc/my_tier': return json(route, 200, { tier: 'etoile', sales: 0, value: 0, quarterEnd: '2027-01-01T00:00:00+00:00' });
    case '/rest/v1/stores':
      if (method === 'GET') return json(route, 200, /id=in\./.test(url.search) ? world.stores : []);
      if (method === 'PATCH') { Object.assign(store, body, { updated_at: new Date().toISOString() }); return json(route, 200, [store]); }
      return json(route, 201, []);
    case '/rest/v1/store_members': return json(route, method === 'DELETE' ? 204 : 200, method === 'DELETE' ? undefined : []);
    case '/rest/v1/store_invites': return json(route, 200, world.invites);
    case '/rest/v1/store_drafts': return json(route, method === 'DELETE' ? 204 : 200, method === 'DELETE' ? undefined : []);
    case '/rest/v1/orders':
      if (method === 'HEAD') return route.fulfill({ status: 200, headers: { ...CORS, 'content-range': '*/0' }, body: '' });
      return json(route, 200, []);
    case '/functions/v1/payments':
      return json(route, 200, body.action === 'status' ? { ok: true, configured: true, connected: false, chargesEnabled: false, detailsSubmitted: false, country: '' } : { ok: true });
    case '/functions/v1/domains':
      if (body.action === 'search') return json(route, 200, { ok: true, configured: true, label: body.name, results: [] });
      return json(route, 200, { ok: true, configured: true, domain: store.custom_domain, status: store.domain_status, records: [] });
    case '/functions/v1/push':
      return json(route, 200, body.action === 'key' ? { ok: true, publicKey: 'BNTVXLn_c6cRMVKbkpr1BduaKTraR6SiIdrmdERlPkz5dHN4cMITxqqfd6WqVzOv6qo83g8xnqedUt3hHZuQ57c' } : { ok: true });
    case '/functions/v1/sites-publish': return json(route, 200, { ok: true, editor: false });
    case '/functions/v1/parrain-agent': return json(route, 200, { ok: true, enabled: false });
  }
  // anything else: an empty answer, never a real one
  return json(route, 200, method === 'GET' ? [] : {});
}

/**
 * `world`: the data of the test session (change it in a test before `page.goto`).
 * `context`: a browser context already signed in, with Supabase and every outside service answered locally.
 * `errors`: the script errors of the page (a test ends by checking it is empty).
 */
export const test = base.extend({
  world: async ({}, use) => { await use(makeWorld()); },
  context: async ({ context, world }, use) => {
    await context.addInitScript(([key, s]) => {
      // a sandboxed frame (her site in the editor) has no storage: it simply has no session
      try {
        window.localStorage.setItem(key, JSON.stringify(s));
        window.localStorage.setItem('jehre-editor-tour', '1');      // the guided visit of the editor: already seen
        window.localStorage.setItem('jeere-pay-guide-seen', '1');   // the payments guide: already seen
      } catch { /* no storage here */ }
    }, [TOKEN_KEY, session()]);
    await context.route(`${SUPABASE}/**`, (route) => supabase(route, world));
    await context.route('**/api/geo', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"pay":"xof","show":"XOF","rate":1}' }));
    await context.route('**/connect/jeere-connect.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', headers: CORS, body: CONNECT }));
    await context.route('https://connect-js.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.StripeConnect={init:()=>({create:()=>document.createElement("div")})};' }));
    await context.route('https://www.theivorysukundu.com/**', (route) => json(route, 404, { error: 'Not found' }));
    // the real Jehre (production) is never reached from a test
    for (const host of ['jehre.com', 'www.jehre.com', 'admin.jehre.com']) await context.route(`https://${host}/**`, (route) => route.abort('blockedbyclient'));
    await use(context);
  },
  errors: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await use(errors);
  },
});
export { expect };
