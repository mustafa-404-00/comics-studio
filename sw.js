const C = 'comics-v5';
const F = ['./', 'index.html', 'css/app.css', 'css/editor.css', 'js/app.js', 'js/state.js', 'js/image.js', 'js/io.js', 'js/editor.js', 'js/text.js', 'js/store.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const cl = res.clone(); caches.open(C).then(c => c.put(e.request, cl)); }
    return res;
  })));
});
