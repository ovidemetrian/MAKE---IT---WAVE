// Make It Wave: offline shell. The page always comes fresh from the network when online; the saved copy is only for offline.
const CACHE = "make-it-wave-v5";
const SHELL = ["./", "./index.html", "./scene.js", "./render.js", "./mp4-muxer.js", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./butterchurn.min.js", "./butterchurnPresets.min.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
