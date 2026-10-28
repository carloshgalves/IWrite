/* Only these public shell assets are cached. Authenticated responses never enter CacheStorage. */
const CACHE = "iwrite-offline-shell-v1";
const SHELL = ["/offline/index.html", "/offline/reader.js", "/offline/vault.js", "/offline/style.css", "/offline/manifest.webmanifest", "/offline/icon-192.png", "/offline/icon-512.png"];
// Explicit preparation also restores public assets evicted since the original installation.
self.addEventListener("message", event => {
  if (event.data !== "PREPARE_OFFLINE_SHELL" || !event.ports[0]) return;
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL))
    .then(() => event.ports[0].postMessage(true), () => event.ports[0].postMessage(false)));
});
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("iwrite-offline-shell-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (SHELL.includes(url.pathname) && !url.search) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(cached => cached || fetch(request)));
  } else if (request.mode === "navigate" && (url.pathname === "/library" || url.pathname.startsWith("/books/"))) {
    event.respondWith(fetch(request).catch(() => caches.open(CACHE).then(cache => cache.match("/offline/index.html"))));
  }
});
