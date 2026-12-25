// Make It Wave: offline shell. Every file comes fresh from GitHub when online (no stale mix of old and new files);
// the saved copy is only for offline.
const CACHE = "make-it-wave-v38-r2";
const SHELL = ["./", "./index.html", "./scene.js?v=37", "./render.js?v=37", "./edit.js?v=37", "./mp4-muxer.js?v=37", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png", "./butterchurn.min.js?v=37", "./butterchurnPresets.min.js?v=37"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("make-it-wave-v") && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  // SAVE: stream the finished video straight out of the phone's storage as a normal download.
  // No blob: link in between, which Chrome on Android can drop halfway ("Pending", then "Network error").
  const u = new URL(e.request.url);
  if (u.origin === location.origin && u.pathname.includes("/save/")) {
    e.respondWith((async () => {
      try {
        const out = decodeURIComponent(u.pathname.split("/save/").pop());
        if (!/^out-[\w-]+\.(mp4|wav)$/.test(out)) return new Response("Not found", { status: 404 });
        const name = u.searchParams.get("n") || out;
        const file = await (await (await navigator.storage.getDirectory()).getFileHandle(out)).getFile();
        return new Response(file, { headers: {
          "Content-Type": out.endsWith(".wav") ? "audio/wav" : "video/mp4",
          "Content-Length": String(file.size),
          "Content-Disposition": "attachment; filename=\"" + name.replace(/[^\x20-\x7e]|"/g, "_") + "\"; filename*=UTF-8''" + encodeURIComponent(name) } });
      } catch { return new Response("That file isn't there any more. Make it again.", { status: 404 }); }
    })());
    return;
  }
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
