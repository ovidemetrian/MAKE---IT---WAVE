// Make It Wave: offline shell. Every file comes fresh from GitHub when online (no stale mix of old and new files);
// the saved copy is only for offline.
const CACHE = "make-it-wave-v7";
const SHELL = ["./", "./index.html", "./scene.js?v=7", "./render.js?v=7", "./mp4-muxer.js?v=7", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./butterchurn.min.js?v=7", "./butterchurnPresets.min.js?v=7"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
