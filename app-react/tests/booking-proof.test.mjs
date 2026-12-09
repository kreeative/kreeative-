// The booking page (jehre.com/rdv): a deposit by Orange Money needs the capture of the transfer before the request
// leaves; Wave with the store's link needs none, and the link comes back at the end. Run with the app on :3100 (npm start).
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const DIR = new URL('../../concepts/jeere/connect/', import.meta.url);
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const JS = readFileSync(new URL('jeere-booking.js', DIR), 'utf8'), CSS = readFileSync(new URL('jeere-booking.css', DIR), 'utf8');
const browser = await chromium.launch();
// the capture the client adds
const pg = await browser.newPage({ viewport: { width: 360, height: 640 } });
await pg.setContent(`<body style="margin:0;font:15px Arial;background:#f2f2f2"><div style="background:#ff7900;color:#fff;padding:18px;font-weight:700">Orange Money</div><div style="margin:16px;background:#fff;border-radius:12px;padding:20px;text-align:center"><div style="font-size:42px;color:#2e9e44">✓</div><b>Transfert réussi</b><p>6 000 FCFA envoyés</p></div></body>`);
const CAPTURE = await pg.screenshot({ type: 'png' }); await pg.close();
const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const cfg = { ok: true, enabled: true, store: { slug: 'cils-aicha', name: 'Cils by Aïcha', currency: 'XOF' }, timezone: 'Africa/Abidjan', step: 30, horizon: 30, autoConfirm: false, cancelWindow: 24,
  deposit: { mode: 'percent', value: 30 }, intro: '', address: '', mapUrl: '', hours: [], policies: {}, payments: ['Orange Money', 'Wave', 'Sur place'], staff: [], today, until: '', special: [],
  pay: { orange: '+2250707000001', wave: 'https://pay.wave.com/m/M_ci_test/c/ci/' }, proofFor: ['Orange Money'],
  services: [{ id: 's1', name: 'Pose volume russe', category: 'Cils', duration: 120, price: 20000, from: false, deposit: null, desc: '', photo: '', staff: [] }], addons: [] };
const calls = [];
for (const [name, vp] of [['telephone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await ctx.route('**/connect/jeere-booking.js*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: JS }));
  await ctx.route('**/connect/jeere-booking.css*', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: CSS }));
  await ctx.route('https://aezchxfvzfoqlvzchqyk.supabase.co/functions/v1/bookings', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const b = JSON.parse(route.request().postData() || '{}'); calls.push(b);
    const reply = b.action === 'config' ? cfg : b.action === 'slots' ? { ok: true, days: { [tomorrow]: [{ start: tomorrow + 'T10:00:00Z', t: '10:00' }, { start: tomorrow + 'T14:00:00Z', t: '14:00' }] } }
      : b.action === 'book' ? { ok: true, manageUrl: 'https://jehre.com/rdv/?t=x', appointment: { number: 7, status: 'en_attente', start: tomorrow + 'T10:00:00Z', end: tomorrow + 'T12:00:00Z', service: { name: 'Pose volume russe', duration: 120, addons: [] }, firstName: 'Awa', total: 20000, deposit: 6000, depositStatus: b.proof ? 'a_verifier' : 'en_attente', payment: b.payment } } : { ok: false };
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(reply) });
  });
  await page.goto('http://localhost:3100/rdv/?b=cils-aicha');
  await page.locator('[data-jb="service"]').first().click();
  await page.locator('[data-jb="next"]').first().click();
  await page.locator(`[data-jb="day"][data-date="${tomorrow}"]`).click();
  await page.locator('[data-jb="time"]').first().click();
  await page.locator('[data-jb="next"]').first().click();
  await page.locator('#jb-name').fill('Awa Koné'); await page.locator('#jb-phone').fill('07 08 09 10 11'); await page.locator('#jb-email').fill('awa@exemple.com');
  const proof = page.locator('.jb-proof');
  await proof.waitFor();
  await proof.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}321-rdv-client-capture.png` });
  // send without the capture: blocked
  const agree = page.locator('input[name="agree"]'); if (await agree.count()) await agree.check();
  await page.locator('[data-jb-form] button[type="submit"]').click();
  await page.locator('.jb-alert').getByText('Ajoutez la capture du transfert de votre acompte').waitFor();
  assert.equal(calls.filter((c) => c.action === 'book').length, 0);
  await page.screenshot({ path: `${SHOTS}322-rdv-client-sans-capture.png` });
  // Wave (with her link): a link to pay, no capture
  await page.locator('input[name="payment"][value="Wave"]').check({ force: true });
  await page.locator('.jb a', { hasText: 'avec Wave' }).waitFor();
  assert.equal(await page.locator('[data-jb-proof]').count(), 0);
  await page.locator('.jb a', { hasText: 'avec Wave' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}323-rdv-client-wave.png` });
  // back to Orange Money, the capture is added
  await page.locator('input[name="payment"][value="Orange Money"]').check({ force: true });
  await page.locator('[data-jb-proof]').setInputFiles({ name: 'capture.png', mimeType: 'image/png', buffer: CAPTURE });
  await page.locator('.jb-proof img').waitFor();
  await page.locator('.jb-proof').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}324-rdv-client-capture-ajoutee.png` });
  if (await agree.count()) await agree.check();
  await page.locator('[data-jb-form] button[type="submit"]').click();
  await page.getByText('Demande envoyée').waitFor();
  const book = calls.find((c) => c.action === 'book');
  assert.equal(book.payment, 'Orange Money'); assert.match(book.proof, /^data:image\/jpeg;base64,/);
  await page.screenshot({ path: `${SHOTS}325-rdv-client-envoyee.png` });
  // a second client pays her deposit with the Wave link: no capture, the link is there again at the end
  await page.goto('http://localhost:3100/rdv/?b=cils-aicha');
  await page.locator('[data-jb="service"]').first().click();
  await page.locator('[data-jb="next"]').first().click();
  await page.locator(`[data-jb="day"][data-date="${tomorrow}"]`).click();
  await page.locator('[data-jb="time"]').first().click();
  await page.locator('[data-jb="next"]').first().click();
  await page.locator('#jb-name').fill('Mariam Traoré'); await page.locator('#jb-phone').fill('07 01 02 03 04'); await page.locator('#jb-email').fill('mariam@exemple.com');
  await page.locator('input[name="payment"][value="Wave"]').check({ force: true });
  if (await agree.count()) await agree.check();
  await page.locator('[data-jb-form] button[type="submit"]').click();
  await page.getByText('Demande envoyée').waitFor();
  const wave = page.locator('.jb-done a', { hasText: 'avec Wave' });
  assert.match(await wave.getAttribute('href'), /^https:\/\/pay\.wave\.com\/m\/M_ci_test\/c\/ci\/\?amount=6000$/);
  assert.equal(calls.filter((c) => c.action === 'book').pop().proof, undefined);
  const color = await page.locator('.jb-done .jb-btn--primary').first().evaluate((e) => getComputedStyle(e).color);
  assert.notEqual(color, 'rgb(17, 17, 17)', 'the text of a black button is not black');
  await wave.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}326-rdv-client-wave-envoyee.png` });
  assert.deepEqual(errors, []);
  await ctx.close();
}
await browser.close();
console.log('  ✓ booking: the capture of a deposit, and the Wave link\n\n1 / 1 tests passés');
