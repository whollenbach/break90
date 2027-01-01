// Keeps the app itself on the phone so it opens with no signal. Map images are never stored.
const V = 'break90-1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/ui.js', 'js/geo.js', 'js/map.js', 'js/art.js', 'js/store.js', 'js/courses.js', 'js/osm.js', 'js/scoring.js', 'js/stats.js', 'js/drills.js', 'fonts/pixel.woff2', 'fonts/body.woff2', 'fonts/body-bold.woff2', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('break90-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
