// Crystal Tears service worker: makes the app installable and keeps the app shell
// and artwork available offline. Live data (API, Tenrai, TMDB, sockets, cross-origin)
// is never cached, so the site-password gate and fresh listings are unaffected.
const CACHE = "ct-shell-v2";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/site-icon.jpg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).catch(() => undefined)
  );
  // Take over immediately instead of waiting for every tab to close. A new build
  // must not keep serving the old bundle (the old all-episodes renderer) to users.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== "ct-tmdb-images-v1").map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // TMDB image paths are content-addressed. Keep a bounded, separate image cache
  // across visits on every deployment (including direct CDN rewrites).
  if (url.pathname.startsWith("/tmdb-img/")) {
    event.respondWith(caches.open("ct-tmdb-images-v1").then((cache) =>
      cache.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (!res.ok || !(res.headers.get("content-type") || "").startsWith("image/")) return res;
        return cache.put(req, res.clone())
          .then(() => cache.keys())
          .then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - 60)).map((key) => cache.delete(key))))
          .catch(() => undefined) // quota/storage failures must not hide a downloaded image
          .then(() => res);
      }))
    ));
    return;
  }
  if (url.pathname.startsWith("/api") || url.pathname.startsWith("/socket.io")) return;
  if (url.pathname.startsWith("/tenrai-api") || url.pathname.startsWith("/tmdb-")) return;

  // Pages: network first so updates arrive, cached shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/", copy)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match("/").then((hit) => hit || Response.error()))
    );
    return;
  }

  // Hashed build assets and artwork: cache first.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/") || url.pathname === "/site-icon.jpg") {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => undefined);
        }
        return res;
      }))
    );
  }
});
