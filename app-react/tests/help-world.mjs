// The dashboard in a real browser, with Supabase answered here: nothing is read from or written to the real database,
// no e-mail is sent. The world of the « Aide » page (help.test.mjs): a trimmed copy of admin.test.mjs.
import { readFileSync } from 'node:fs';

const CONNECT = readFileSync(new URL('../../concepts/jeere/connect/jeere-connect.js', import.meta.url), 'utf8');

export const USER = { id: '11111111-2222-4333-8444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'kady@exemple.com', created_at: '2026-11-01T10:00:00Z', email_confirmed_at: '2026-11-01T10:00:00Z', user_metadata: { first_name: 'Kady', has_password: true }, app_metadata: {} };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// `amr`: how the session was opened (the token says it): 'otp' for a code received by e-mail, 'password' for the password
export const session = (amr = 'otp', user = USER) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, amr: [{ method: amr, timestamp: Math.floor(Date.now() / 1000) - 60 }] })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user });
const userOf = (w) => ({ ...USER, user_metadata: { ...USER.user_metadata, ...(w.meta ?? {}) } });
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

export const store = () => ({
  id: 'aaaaaaaa-0000-4000-8000-000000000001', slug: 'boutique-test', published: true, published_at: ago(200), custom_domain: null, domain_status: 'none', plan: 'essentiel', updated_at: '2026-11-22T10:00:00.000Z', owner: USER.id,
  fiche: { version: 3, template: 'douce', theme: { accent: '#C2410C' }, sections: [{ id: 's1', type: 'hero' }, { id: 's7', type: 'delivery', enabled: true, settings: { title: 'Nos frais de livraison', text: 'Texte.', zones: [{ name: 'Cocody', fee: 1500 }, { name: 'Abobo', fee: 2500 }] } }], payments: { wave: true, orange: false, cod: true }, store: { name: 'Boutique Test', city: 'Abidjan', whatsapp: '+2250707123456' },
    products: [
      { id: 'p1', name: 'Beurre de karité brut', price: 6500, category: 'Corps', description: 'Pot de 250 g.', badge: 'best', art: 'jar', color: '#EFEEE5', image: null, photo: null },
      { id: 'p2', name: 'Savon noir au karité', price: 3000, category: 'Corps', description: '', badge: '', art: 'soap', color: '#DDD', image: null, photo: null },
      { id: 'p3', name: 'Huile de coco vierge', price: 4500, category: 'Cheveux', description: '', badge: 'new', art: 'bottle', color: '#EEE', image: null, photo: null },
    ] },
});
export const orders = (sid) => [
  { id: 'o3', store_id: sid, number: 3, status: 'nouvelle', customer: { name: 'Mariam K.', phone: '+225 07 08 09 10 11', commune: 'Cocody', address: 'Riviera 2' }, lines: [{ id: 'p1', name: 'Beurre de karité brut', qty: 2, price: 6500, amount: 13000 }], subtotal: 13000, delivery_fee: 1500, total: 14500, currency: 'XOF', payment: 'Wave', payment_status: '', note: 'Livrer après 17 h.', source: 'boutique', created_at: new Date(Math.max(new Date().setHours(0, 0, 0, 0), Date.now() - 2 * 36e5)).toISOString() },
  { id: 'o2', store_id: sid, number: 2, status: 'confirmee', customer: { name: 'Fatou D.', phone: '+2250101020304', commune: 'Marcory' }, lines: [{ id: 'p3', name: 'Huile de coco vierge', qty: 1, price: 4500, amount: 4500 }], subtotal: 4500, delivery_fee: 1000, total: 5500, currency: 'XOF', payment: 'Orange Money', payment_status: 'payee', note: null, source: 'boutique', created_at: ago(30) },
  { id: 'o1', store_id: sid, number: 1, status: 'livree', customer: { name: 'Grâce A.' }, lines: [{ id: 'p2', name: 'Savon noir au karité', qty: 3, price: 3000, amount: 9000 }], subtotal: 9000, delivery_fee: 0, total: 9000, currency: 'XOF', payment: 'Carte bancaire', payment_status: 'payee', note: null, source: 'boutique', created_at: ago(24 * 9) },
];

export async function open(browser, viewport, world, { logged = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Africa/Abidjan' });
  // world.once: the session is put in once per tab (a logout then stays a logout across pages)
  if (logged) await ctx.addInitScript(([s, once]) => { if (once && window.sessionStorage.getItem('jehre-test-session')) return; window.sessionStorage.setItem('jehre-test-session', '1'); window.localStorage.setItem('sb-aezchxfvzfoqlvzchqyk-auth-token', JSON.stringify(s)); }, [session(world.amr, userOf(world)), !!world.once]);
  // the guided visit of the editor has its own test: elsewhere she has already seen it
  if (!world.firstVisit) await ctx.addInitScript(() => { window.localStorage.setItem('jehre-editor-tour', '1'); });
  // the payments guide too (its own test shows it the first time)
  if (!world.payGuide) await ctx.addInitScript(() => { window.localStorage.setItem('jeere-pay-guide-seen', '1'); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  // Stripe's embedded forms: a stand-in that draws a recognisable block (no request leaves for Stripe)
  await ctx.route('https://connect-js.stripe.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: `window.StripeConnect = { init: (o) => ({ create: (name) => { const d = document.createElement('div'); d.setAttribute('data-stripe', name); d.textContent = 'Formulaire sécurisé Stripe : ' + name; d.style.cssText = 'padding:24px;border-radius:12px;background:#f6f6f6;font:500 14px Poppins'; d.setOnExit = (f) => { window.__stripeExit = f; }; return d; } }) };` }));
  // her country's money (jehre.com/api/geo): the franc CFA unless the test says otherwise (never the real one)
  await ctx.route('**/api/geo', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(world.zone ?? { pay: 'xof', show: 'XOF', rate: 1 }) }));
  await ctx.route('**/connect/jeere-connect.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: CONNECT }));
  await page.route('https://aezchxfvzfoqlvzchqyk.supabase.co/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    if (method === 'OPTIONS') return json(route, 204);
    const body = (() => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } })();
    world.calls.push({ method, path: url.pathname, query: url.search, body });
    const p = url.pathname;
    if (p === '/auth/v1/user') {
      if (method === 'PUT') { (world.userPuts ??= []).push(body); if (body.data) world.meta = { ...(world.meta ?? {}), ...body.data }; }
      return json(route, 200, userOf(world));
    }
    if (p === '/auth/v1/logout') { (world.logouts ??= []).push(url.searchParams.get('scope') ?? 'global'); return json(route, 204); }
    // the double check (migration 20261210100000): read by any session; changed only right after a code received by e-mail
    if (p === '/rest/v1/rpc/my_two_factor') return world.two === 'missing' ? json(route, 404, { code: 'PGRST202', message: 'Could not find the function public.my_two_factor' }) : json(route, 200, world.two === true);
    if (p === '/rest/v1/rpc/set_my_two_factor') { if (world.lastAmr !== 'otp') return json(route, 200, { ok: false, reason: 'code' }); world.two = body.p_on; world.lastAmr = ''; return json(route, 200, { ok: true, on: body.p_on }); }
    if (p === '/rest/v1/profiles') { if (method === 'PATCH') Object.assign(world.profile, body); return method === 'GET' ? json(route, 200, (req.headers().accept ?? '').includes('vnd.pgrst.object') ? world.profile : [world.profile]) : json(route, 204); }
    if (p === '/rest/v1/rpc/accept_store_invites') return json(route, 200, []);
    if (p === '/auth/v1/otp') return json(route, 200, {});
    if (p === '/auth/v1/verify') { if (body.token !== '123456') return json(route, 403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }); if (world.atlas) world.atlas.state = 'in'; world.lastAmr = 'otp'; return json(route, 200, session('otp', userOf(world))); }
    // the referral (my_referral_code, my_referrals, my_referral_offer): read only, answered here
    if (p === '/rest/v1/rpc/my_referral_code') return json(route, 200, 'boutique-test');
    if (p === '/rest/v1/rpc/my_referrals') return json(route, 200, world.referrals ?? []);
    if (p === '/rest/v1/rpc/my_referral_offer') return json(route, 200, world.offer ?? null);
    if (p === '/functions/v1/sites-publish') return json(route, 200, { ok: true, editor: !!world.founder });
    if (p === '/rest/v1/rpc/my_ext_stores') return json(route, 200, world.extStores ?? []);
    if (p === '/rest/v1/rpc/site_visits_live') { (world.siteLive ??= []).push(body); return json(route, 200, { ok: true, now: 2, today: 14, week: 61, points: [{ lat: 45.5, lon: -73.6, city: 'Montréal', country: 'Canada', at: new Date().toISOString(), live: true }, { lat: 5.3, lon: -4.0, city: 'Abidjan', country: 'Côte d’Ivoire', at: new Date().toISOString(), live: false }] }); }
    if (p === '/rest/v1/rpc/my_models') { if (world.modelsLate > 0) { world.modelsLate--; return json(route, 200, []); } return json(route, 200, world.models ?? []); }
    if (p === '/rest/v1/rpc/my_stores') return json(route, 200, world.stores.map((x) => ({ id: x.id, slug: x.slug })));
    if (p === '/rest/v1/rpc/slug_available') return json(route, 200, { available: !(world.taken ?? []).includes(body.p_slug), reason: 'ok' });
    if (p === '/rest/v1/store_promos') {
      world.promos ??= [];
      if (method === 'GET') return json(route, 200, world.promos);
      if (method === 'POST') { if (world.promos.some((x) => x.code === body.code)) return json(route, 409, { code: '23505', message: 'duplicate' }); world.promos.unshift({ id: 'promo-' + (world.promos.length + 1), uses: 0, active: true, ...body }); return json(route, 201, []); }
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
      if (method === 'PATCH') { world.promos = world.promos.map((x) => (x.id === id ? { ...x, ...body } : x)); return json(route, 204); }
      if (method === 'DELETE') { world.promos = world.promos.filter((x) => x.id !== id); return json(route, 204); }
    }
    if (p === '/rest/v1/abandoned_carts') {
      world.carts ??= [];
      const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
      if (method === 'PATCH') { world.carts = world.carts.map((x) => (x.id === id ? { ...x, ...body } : x)); return json(route, 204); }
      return json(route, 200, world.carts.filter((x) => !x.recovered_at));
    }
    if (p === '/rest/v1/install_requests') { if (method === 'POST') { const row = { ...body, id: 'cccccccc-0000-4000-8000-00000000000' + ((world.installs ??= []).length + 1) }; world.installs.push(row); return json(route, 201, [{ id: row.id }]); } return json(route, 200, world.installs ?? []); }
    if (p === '/functions/v1/billing') {
      if (body.action === 'sync') { if (world.planAfter) Object.assign(world.stores[0], world.planAfter, { updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, applied: world.planAfter ? 1 : 0 }); }
      return json(route, 200, world.billing ?? { ok: false, message: 'Paiement simulé : rien n’est prélevé.' });
    }
    if (p === '/functions/v1/domains') {
      const st = world.stores.find((x) => x.id === body.storeId);
      const recs = (d) => [{ type: 'A', name: '@', value: '76.76.21.21', host: d }, { type: 'CNAME', name: 'www', value: 'cname.vercel-dns.com', host: 'www.' + d }];
      if (body.action === 'search') return json(route, 200, { ok: true, configured: true, label: body.name, results: [{ domain: body.name + '.com', available: true, purchaseFcfa: 12500, renewalFcfa: 14000 }, { domain: body.name + '.shop', available: false, purchaseFcfa: null, renewalFcfa: null }, { domain: body.name + '.store', available: true, purchaseFcfa: 4500, renewalFcfa: 38000 }] });
      if (!st) return json(route, 403, { ok: false, message: 'Cette boutique n’est pas à vous.' });
      if (body.action === 'attach') { if (body.domain === 'pris.com') return json(route, 409, { ok: false, code: 'taken', message: 'Ce domaine est déjà relié à une autre boutique Jehre. Si c’est le vôtre, écrivez-nous sur WhatsApp.' }); Object.assign(st, { custom_domain: body.domain, domain_status: 'attached', updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true, domain: body.domain, status: 'attached', records: recs(body.domain) }); }
      if (body.action === 'verify') { const status = world.dnsReady ? 'verified' : 'attached'; Object.assign(st, { domain_status: status, updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true, domain: st.custom_domain, status, records: recs(st.custom_domain) }); }
      if (body.action === 'detach') { Object.assign(st, { custom_domain: null, domain_status: 'none', updated_at: new Date().toISOString() }); return json(route, 200, { ok: true, configured: true }); }
      return json(route, 400, { ok: false });
    }
    if (p === '/functions/v1/appel') return json(route, 200, { ok: true });
    if (p === '/functions/v1/payments') {
      const C = world.card ?? (world.card = { ok: true, configured: true, connected: false, chargesEnabled: false, detailsSubmitted: false, country: '' });
      if (!world.stores.some((x) => x.id === body.storeId)) return json(route, 403, { ok: false, code: 'forbidden' });
      if (body.action === 'status') return json(route, 200, C);
      if (body.action === 'session') { C.connected = true; C.country = body.country || C.country; return json(route, 200, { ok: true, clientSecret: 'cs_test', publishableKey: 'pk_test', accountId: 'acct_test' }); }
      return json(route, 200, { ok: true, url: 'https://connect.stripe.com/test' });
    }
    if (p === '/functions/v1/bookings') {
      const B = world.booking ?? (world.booking = { settings: bookingSettings(), appts: [] });
      const mine = world.stores.some((x) => x.id === body.storeId) || B.appts.some((a) => a.id === body.id) || (B.blocks ?? []).some((x) => x.id === body.id);
      if (!mine) return json(route, 403, { ok: false, message: 'Cette boutique n’est pas à vous.' });
      if (body.action === 'settings') return json(route, 200, { ok: true, settings: B.settings, configured: B.settings.services.length > 0, store: { id: body.storeId, slug: 'boutique-test', currency: 'XOF' }, bookingUrl: 'https://jehre.com/rdv/?b=boutique-test', payments: ['Wave', 'Orange Money', 'MTN MoMo', 'Moov Money', 'Sur place', 'Carte bancaire'] });
      if (body.action === 'save') { let n = 0; B.settings = { ...body.settings, services: body.settings.services.map((x) => ({ ...x, id: x.id || `s${++n + 10}` })) }; return json(route, 200, { ok: true, settings: B.settings }); }
      if (body.action === 'list') return json(route, 200, { ok: true, appointments: B.appts, blocks: B.blocks ?? [], pending: B.appts.filter((a) => a.status === 'en_attente'), timezone: 'Africa/Abidjan', today: new Date().toISOString().slice(0, 10) });
      if (body.action === 'clients') return json(route, 200, { ok: true, currency: 'XOF', clients: [{ name: 'Mariam K.', phone: '+225 07 08 09 10 11', email: '', visits: 4, upcoming: 1, noShows: 0, cancelled: 0, spent: 80000, last: '', next: '', lastService: 'Pose classique' }, { name: 'Fatou D.', phone: '', email: 'fatou@exemple.com', visits: 1, upcoming: 0, noShows: 1, cancelled: 0, spent: 15000, last: '', next: '', lastService: 'Rehaussement' }] });
      if (body.action === 'create') {
        const sv = B.settings.services.find((x) => x.id === body.serviceId);
        if (B.appts.some((x) => x.starts_at === body.start && x.status !== 'annule')) return json(route, 409, { ok: false, message: 'Ce créneau est déjà occupé (un autre rendez-vous ou un blocage).' });
        const n = { id: `new${B.appts.length}`, number: 20 + B.appts.length, status: 'confirme', starts_at: body.start, ends_at: new Date(Date.parse(body.start) + sv.duration * 60000).toISOString(), service: { name: sv.name, duration: sv.duration, price: sv.price }, customer: body.customer, total: sv.price, deposit: 0, deposit_status: '', currency: 'XOF', memo: body.note, source: 'manuel' };
        B.appts.push(n); return json(route, 200, { ok: true, appointment: n });
      }
      if (body.action === 'block') { const bl = { id: `bl${(B.blocks ?? []).length + 1}`, staff_id: '', starts_at: body.from, ends_at: body.to, reason: body.reason }; B.blocks = [...(B.blocks ?? []), bl]; return json(route, 200, { ok: true, block: bl }); }
      if (body.action === 'unblock') { B.blocks = (B.blocks ?? []).filter((x) => x.id !== body.id); return json(route, 200, { ok: true }); }
      const a = B.appts.find((x) => x.id === body.id);
      if (body.action === 'move') { if (B.appts.some((x) => x.id !== a.id && x.starts_at === body.start && x.status !== 'annule')) return json(route, 409, { ok: false, message: 'Ce créneau est déjà occupé.' }); a.starts_at = body.start; a.ends_at = new Date(Date.parse(body.start) + 90 * 60000).toISOString(); return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'memo') { a.memo = body.memo; return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'status') { if (world.bookingFails) return json(route, 409, { ok: false, message: 'Ce créneau a été repris par un autre rendez-vous.' }); a.status = body.status; return json(route, 200, { ok: true, appointment: a }); }
      if (body.action === 'deposit') { a.deposit_status = body.depositStatus; return json(route, 200, { ok: true, appointment: a }); }
      return json(route, 400, { ok: false });
    }
    if (p === '/rest/v1/rpc/store_team') return json(route, 200, world.team ?? []);
    if (p === '/rest/v1/rpc/store_visits_live') return json(route, 200, world.live ?? { ok: false, reason: 'plan' });
    if (p === '/rest/v1/store_invites') {
      world.invites ??= [];
      if (method === 'GET') return json(route, 200, world.invites);
      if (method === 'POST') { const inv = { id: `inv${world.invites.length + 1}`, email: body.email, mode: body.mode, store_id: body.store_id, created_at: new Date().toISOString() }; world.invites.unshift(inv); return json(route, 201, [inv]); }
      if (method === 'DELETE') { world.invites = world.invites.filter((x) => !url.search.includes(`id=eq.${x.id}`)); return json(route, 204); }
    }
    if (p === '/rest/v1/store_members') {
      if (method === 'DELETE') { world.team = (world.team ?? []).filter((x) => !url.search.includes(`user_id=eq.${x.user_id}`)); return json(route, 204); }
      return json(route, 200, []);
    }
    // her uploaded photos, shown back (a colour per file) so the captures show real pictures
    if (p.startsWith('/storage/v1/object/public/store-media/')) { const c = ['#E8467C', '#1E9BE0', '#22C97E', '#F0C414', '#6A4CFF'][[...p].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 5]; return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${c}"/></svg>` }); }
    if (p.startsWith('/storage/v1/object/store-media/')) { world.uploads.push(p.replace('/storage/v1/object/store-media/', '')); return json(route, 200, { Key: p }); }
    if (p === '/rest/v1/stores') {
      // the dashboard must ask for HER stores only: a query without the owner filter would return every public store
      if (method === 'GET' && /owner=/.test(url.search)) return json(route, 403, { code: '42501', message: 'permission denied for table stores' });   // as the real database answers
      if (method === 'GET') { if (!/id=in\./.test(url.search)) return json(route, 200, [{ id: 'someone-else', slug: 'autre', fiche: {}, published: true }]); return json(route, 200, world.stores); }
      if (method === 'POST') { const row = { id: `bbbbbbbb-0000-4000-8000-00000000000${world.stores.length + 1}`, owner: USER.id, published: false, published_at: null, custom_domain: null, domain_status: 'none', plan: 'gratuit', updated_at: new Date().toISOString(), ...body }; world.stores.push(row); return json(route, 201, [row]); }
      if (method === 'PATCH') {
        const s = world.stores.find((x) => url.search.includes(`id=eq.${x.id}`));
        const guard = /updated_at=eq\.([^&]+)/.exec(url.search);
        if (!s || world.conflict || (guard && decodeURIComponent(guard[1]) !== s.updated_at)) return json(route, 200, []);
        Object.assign(s, body, { updated_at: new Date().toISOString() });
        return json(route, 200, [s]);
      }
    }
    // the draft of a site online: one row per store, her team only (world.drafts: store id → row)
    if (p === '/rest/v1/store_drafts') {
      const d = (world.drafts ??= {}), id = /store_id=eq\.([^&]+)/.exec(url.search)?.[1] ?? body.store_id;
      if (world.draftDown) return json(route, 503, { message: 'unavailable' });
      if (method === 'GET') return json(route, 200, d[id] ? [d[id]] : []);
      if (method === 'POST') { if (d[body.store_id]) return json(route, 409, { code: '23505', message: 'duplicate key' }); d[body.store_id] = { ...body, updated_at: new Date().toISOString() }; return json(route, 201, [d[body.store_id]]); }
      if (method === 'PATCH') { const g = /updated_at=eq\.([^&]+)/.exec(url.search); if (!d[id] || (g && decodeURIComponent(g[1]) !== d[id].updated_at)) return json(route, 200, []); Object.assign(d[id], body); return json(route, 200, [d[id]]); }
      if (method === 'DELETE') { delete d[id]; return json(route, 204); }
    }
    if (p === '/rest/v1/orders') {
      if (method === 'HEAD') { const n = world.monthOrders ?? world.orders.length; return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'content-range': n ? `0-${n - 1}/${n}` : '*/0' }, body: '' }); }
      if (method === 'GET') return json(route, 200, world.orders);
      if (method === 'PATCH') { const o = world.orders.find((x) => url.search.includes(`id=eq.${x.id}`)); if (!o) return json(route, 200, []); Object.assign(o, body); return json(route, 200, [{ id: o.id }]); }
    }
    return json(route, 404, { message: 'not mocked' });
  });
  return { ctx, page, errors };
}
export const bookingSettings = (services = []) => ({ enabled: true, timezone: 'Africa/Abidjan', step: 30, buffer: 0, lead: 120, horizon: 60, openUntil: '', autoConfirm: true, cancelWindow: 24,
  deposit: { mode: 'none', value: 0 }, payments: ['Sur place'], address: '', intro: '', mapUrl: '', policies: { deposit: '', late: '', cancel: '', payment: '', prep: '' },
  hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ open: d !== 0, from: d === 6 ? '10:00' : '09:00', to: '18:00', breaks: [] })), services, addons: [], staff: [{ id: 'e1', name: 'Kady', role: '', photo: '', active: true, hours: null }], special: [] });
export const world = (over = {}) => { const s = store(); return { calls: [], uploads: [], conflict: false, profile: { id: USER.id, first_name: 'Kady', phone: '+2250707123456', store_name: 'Boutique Test', plan: 'gratuit', studio: null, created_at: '2026-11-01T10:00:00Z' }, stores: [s], orders: orders(s.id), ...over }; };
/** a colour by its code, through the « + » picker of a colour field */
export const withModel = (w, slug) => { w.models = [{ model: slug, install: false }]; w.stores[0].fiche.store.model = slug; return w; };
