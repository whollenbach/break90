// Keeps the app itself on the phone so it opens with no signal. Aerial photos you have seen are kept too, for holes with no signal.
const V = 'break90-4';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/ui.js', 'js/geo.js', 'js/map.js', 'js/art.js', 'js/store.js', 'js/courses.js', 'js/osm.js', 'js/scoring.js', 'js/stats.js', 'js/drills.js', 'js/holes.js', 'js/shots.js', 'js/track.js', 'js/friends.js', 'js/wind.js', 'js/advice.js', 'fonts/display.woff2', 'fonts/body.woff2', 'fonts/body-bold.woff2', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('break90-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && u.hostname === 'aerial.openstreetmap.org.za') { e.respondWith(photo(e.request)); return; }
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
async function photo(q) {
  const c = await caches.open('photos-1'), hit = await c.match(q); if (hit) return hit;
  const r = await fetch(q); if (r.ok || r.type === 'opaque') c.put(q, r.clone()).then(async () => { const k = await c.keys(); if (k.length > 1500) for (const x of k.slice(0, 200)) await c.delete(x); }).catch(() => {});
  return r;
}
