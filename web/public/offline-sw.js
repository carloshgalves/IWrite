/* Only these public shell assets are cached. Authenticated responses never enter CacheStorage. */
const CACHE = "iwrite-offline-shell-v10";
const SHELL = ["/offline/index.html", "/offline/reader.js", "/offline/vault.js", "/offline/style.css", "/offline/manifest.webmanifest", "/offline/icon-192.png", "/offline/icon-512.png"];
// This is continuity evidence within one live worker, never a persisted/trusted offline clock.
// A stopped/replaced worker has no anchors. Owner reads can still use the original
// protected deadline and best-effort persisted high-water checks (Option B, #304).
const clocks = new Map(), MAX_LEASE_MS = 259200000;
self.addEventListener("message", event => {
  const data = event.data, port = event.ports[0];
  if (!port || !["OFFLINE_CLOCK_SEED", "OFFLINE_CLOCK_READ"].includes(data?.type)) return;
  if (typeof data.id !== "string" || data.id.length !== 36) { port.postMessage(null); return; }
  const now = Date.now(), mono = performance.now();
  // The caller holds the commit mutex and identifies the still-stored snapshot.
  // Its expiry evidence must survive a replacement that fails quota. Older callers
  // omit retainedId: conservatively keep their anchors (the map is still bounded).
  if (data.type === "OFFLINE_CLOCK_SEED" && (data.retainedId === null || typeof data.retainedId === "string")) {
    for (const [id, clock] of clocks) {
      if (id !== data.id && id !== data.retainedId &&
        Math.max(now - clock.wall, mono - clock.mono) + clock.elapsed >= clock.duration) clocks.delete(id);
    }
  }
  if (data.type === "OFFLINE_CLOCK_SEED" && !clocks.has(data.id) && clocks.size < 128 &&
    Number.isFinite(data.elapsed) && data.elapsed >= 0 && Number.isFinite(data.duration) &&
    data.duration > data.elapsed && data.duration <= MAX_LEASE_MS) {
    clocks.set(data.id, { wall: now, mono, elapsed: data.elapsed, duration: data.duration });
  }
  const clock = clocks.get(data.id);
  if (!clock) { port.postMessage(null); return; }
  if (now < clock.wall || mono < clock.mono || now - clock.wall + 2000 < mono - clock.mono) {
    port.postMessage({ invalid: true }); return;
  }
  const elapsed = clock.elapsed + Math.max(now - clock.wall, mono - clock.mono);
  if (elapsed >= clock.duration) { port.postMessage({ invalid: true }); return; }
  port.postMessage({ elapsed });
});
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
