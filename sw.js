const C = 'comics-v6';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;

  if (same) {
    // ملفات التطبيق: من النت الأول، ولو مفيش نت من الكاش
    const req = e.request.mode === 'navigate' ? e.request.url : e.request;
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(res => { const cl = res.clone(); caches.open(C).then(c => c.put(e.request, cl)); return res; })
        .catch(() => caches.match(e.request))
    );
  } else {
    // المكتبات والخطوط: من الكاش الأول لأنها مش بتتغير
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
      if (res.ok || res.type === 'opaque') { const cl = res.clone(); caches.open(C).then(c => c.put(e.request, cl)); }
      return res;
    })));
  }
});
