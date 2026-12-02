const CACHE = 'now-entering-b22';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!sameOrigin && !fonts) return; // let place lookups go straight to the network
  e.respondWith(caches.open(CACHE).then(cache => {
    if (!sameOrigin) {
      // fonts: show the saved copy, refresh it quietly
      return cache.match(req).then(hit => {
        const net = fetch(req).then(res => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(() => hit);
        return hit || net;
      });
    }
    // the app itself: newest copy when online (skips the 10-minute web cache), saved copy when offline or slow
    const saved = () => cache.match(req, { ignoreSearch: true });
    const net = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    });
    const slow = new Promise(r => setTimeout(r, 3500)).then(saved).then(hit => hit || new Promise(() => {}));
    return Promise.race([net.catch(saved).then(r => r || Promise.reject(new Error('offline'))), slow]).catch(() => net);
  }));
});
