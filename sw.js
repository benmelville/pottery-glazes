/* Works offline: the app and all small photos are saved on first visit,
   and large photos, previews and bare tiles are saved once they have been opened. */
const SHELL = "glaze-shell-v16";
const PHOTOS = "glaze-photos-v1";
const FILES = ["./", "styles.css", "app.js", "store.js", "data.js", "colours.js", "previews.js", "manifest.webmanifest", "fonts/instrument-sans.woff2", "icons/icon-192.png"];

self.window = self;
importScripts("data.js");
const thumbs = self.TILES.filter(t => t.photo).map(t => `photos/thumb/${t.photo}.webp`);

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(FILES.map(f => new Request(f, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith("glaze-") && name !== SHELL && name !== PHOTOS) await caches.delete(name);
    await self.clients.claim();
    const cache = await caches.open(PHOTOS);
    const current = new Set(self.TILES.filter(t => t.photo).map(t => `${t.photo}.webp`));
    for (const req of await cache.keys()) if (!current.has(req.url.split("/").pop())) await cache.delete(req);
    await Promise.allSettled(thumbs.map(async u => (await cache.match(u)) || cache.add(u)));
  })());
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/\/photos\/(thumb|full)\//.test(url.pathname)) {
    // Photo names change whenever the photo does, so a saved copy is always right.
    e.respondWith((async () => {
      const cache = await caches.open(PHOTOS);
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.status === 200) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    })());
    return;
  }
  // Everything else: newest from the network (never the browser's own older copy), saved copy when offline.
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try {
      const res = await fetch(e.request, { cache: "no-cache" });
      if (res.status === 200) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    } catch (err) {
      return (await cache.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" && await cache.match("./")) || Promise.reject(err);
    }
  })());
});
