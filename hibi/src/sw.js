// Keeps a copy of the page so Hibi still opens without a connection.
// The network always wins when it answers in time; the copy is only a fallback.
const CACHE = 'hibi-shell-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const shell = req.mode === 'navigate' && url.pathname === new URL(self.registration.scope).pathname;
  const fixed = url.pathname === '/icon-180.png' || url.pathname === '/icon.svg' || url.pathname.endsWith('/manifest.webmanifest');
  if (!shell && !fixed) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const fresh = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (!cached) return fresh;
    fresh.catch(() => {});
    const slow = new Promise((resolve) => setTimeout(() => resolve(cached), 3500));
    return Promise.race([fresh.catch(() => cached), slow]);
  })());
});
