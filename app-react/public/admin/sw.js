/* Jehre — the dashboard's service worker: shows the push notifications (new order, card payment received…)
 * and opens the dashboard on a tap. Nothing is cached here: the dashboard always loads fresh. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Jehre';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: '/admin/img/icon-192.png',
    badge: '/admin/img/badge-96.png',
    data: { url: d.url || '/admin/' },
    lang: 'fr'
  }));
});

// only a page of Jehre opens: an address of this site (or relative), or of jehre.com; anything else → the dashboard
// the server still writes the previous dashboard's addresses (/admin/#commandes): the page of today's dashboard
const PAGES = { commandes: '/admin/commandes/', 'rendez-vous': '/admin/rendez-vous/', paiements: '/admin/paiements/', produits: '/admin/produits/' };
function safeUrl(raw) {
  try {
    const u = new URL(raw || '/admin/', self.location.origin);
    const h = /^#([a-z-]+)/.exec(u.hash);
    if (u.pathname === '/admin/' && h && PAGES[h[1]]) { u.pathname = PAGES[h[1]]; u.hash = ''; }
    const jehre = u.protocol === 'https:' && (u.hostname === 'jehre.com' || u.hostname === 'www.jehre.com');
    if (u.origin === self.location.origin || jehre) return u.href;
  } catch (err) { /* not an address */ }
  return new URL('/admin/', self.location.origin).href;
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = safeUrl(e.notification.data && e.notification.data.url);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (c.url.indexOf('/admin') !== -1 && 'focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
