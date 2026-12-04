const CACHE = 'now-entering-b75';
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
  if (sameOrigin && url.pathname.indexOf('/data/') !== -1) {
    // place data (one file per province or nation, named by build): saved copy first, otherwise fetch and keep it
    e.respondWith(caches.open(CACHE).then(cache => cache.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }))));
    return;
  }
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

// once the page is up it asks us to quietly save every region, so the app still works with no signal
self.addEventListener('message', e => {
  const d = e.data;
  if (!d || d.type !== 'warm' || !Array.isArray(d.urls)) return;
  e.waitUntil(caches.open(CACHE).then(async cache => {
    for (const u of d.urls) {
      try {
        const url = new URL(u, self.location.href);
        if (url.origin !== self.location.origin || url.pathname.indexOf('/data/') === -1) continue;
        if (await cache.match(url.href)) continue;
        const res = await fetch(url.href);
        if (res && res.ok) await cache.put(url.href, res);
      } catch (err) { /* offline or slow: stop quietly, the page will fetch it when needed */ break; }
    }
  }));
});
