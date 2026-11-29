/* No API, account, timesheet, voice, or authenticated HTML is cached. */
const cacheName = 'rk-public-v3';
const publicFiles = ['/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/offline.html', '/pwa/inter-latin.woff2', '/pwa/recovery.png'];
self.addEventListener('install', (event) => {
  // Activate only after the entire anonymous recovery screen is available offline.
  // Updating the worker never reloads an open form or consumes an invitation.
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(publicFiles)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('rk-public-') && key !== cacheName)
      .map((key) => caches.delete(key)))),
    self.clients.claim(),
  ]));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      // A failed navigation is not proof that the device is offline. Retry a safe
      // document GET once; API calls and form submissions are never replayed.
      for (let attempt = 0; attempt < 2; attempt++) {
        try { return await fetch(event.request, { cache: 'no-store' }); } catch { /* Try the network, then recovery. */ }
      }
      return (await caches.match('/pwa/offline.html')) || Response.error();
    })());
  } else if (publicFiles.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
  }
});
