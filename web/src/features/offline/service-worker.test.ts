import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";

function worker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const cache = { match: vi.fn().mockResolvedValue("public shell"), addAll: vi.fn().mockResolvedValue(undefined) };
  const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
  runInNewContext(readFileSync(resolve("public/offline-sw.js"), "utf8"), {
    self: { location: { origin: "https://iwrite.test" }, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; }, skipWaiting: vi.fn(), clients: { claim: vi.fn() } },
    caches: { open: vi.fn().mockResolvedValue(cache) }, fetch, URL,
  });
  return { handlers, cache, fetch };
}
test("the installed cache contains only public shell assets, with no authenticated documents or API responses", async () => {
  const { handlers, cache } = worker(); let installed: Promise<void> | undefined;
  handlers.install({ waitUntil: (value: Promise<void>) => { installed = value; } }); await installed;
  const urls = cache.addAll.mock.calls[0][0] as string[];
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.every(url => url.startsWith("/offline/"))).toBe(true);
  expect(urls).not.toContain("/library"); expect(urls).not.toContain("/api/auth/me");
});
test("real failed navigation receives the static reader, while authenticated API requests remain uncached", async () => {
  const { handlers, cache } = worker(); let response: Promise<string> | undefined;
  handlers.fetch({ request: { method: "GET", mode: "navigate", url: "https://iwrite.test/books/synthetic" }, respondWith: (value: Promise<string>) => { response = value; } });
  expect(await response).toBe("public shell"); expect(cache.match).toHaveBeenCalledWith("/offline/index.html");
  const respondWith = vi.fn();
  for (const path of ["/api/scenes/synthetic/offline", "/api/books", "/api/auth/me"]) {
    handlers.fetch({ request: { method: "GET", url: `https://iwrite.test${path}` }, respondWith });
  }
  expect(respondWith).not.toHaveBeenCalled();
});
test("preparation restores evicted shell assets and reports quota/cache failure instead of success", async () => {
  const { handlers, cache } = worker(); const postMessage = vi.fn();
  let pending: Promise<void> | undefined;
  const prepare = () => handlers.message({ data: "PREPARE_OFFLINE_SHELL", ports: [{ postMessage }], waitUntil: (value: Promise<void>) => { pending = value; } });
  prepare(); await pending;
  expect(postMessage).toHaveBeenLastCalledWith(true);
  cache.addAll.mockRejectedValueOnce(new Error("quota"));
  prepare(); await pending;
  expect(postMessage).toHaveBeenLastCalledWith(false);
});
