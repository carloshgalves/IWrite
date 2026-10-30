import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { offlineRuntime } from "@/test/offline-runtime";
import * as vault from "./working-set";

const start = Date.parse("2026-10-28T12:00:00Z"), hour = 3600000, lease = 72 * hour;
const password = "synthetic offline passphrase";
const scene = { scope: "account-a", bookId: "book-a", sceneId: "scene-a", title: "SYNTHETIC TITLE",
  contentText: "SYNTHETIC MANUSCRIPT", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + lease).toISOString() };
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(Date, "now").mockReturnValue(start);
  vi.spyOn(performance, "now").mockReturnValue(0);
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function documentVault() {
  return runInNewContext(`${readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "")}\n({ openOfflineScene })`, {
    window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
    performance: { now: () => 0 }, Date, btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout,
  }) as Pick<typeof vault, "openOfflineScene">;
}
async function prepare(value = scene) {
  expect(await vault.saveOfflineScene(value, vault.beginOfflineValidation(value.scope), password)).toBe(true);
}
test("140 authorized replacements in one worker remain readable with the original deadline", async () => {
  offlineRuntime(); vault.adoptOfflineScope(scene.scope);
  for (let revision = 1; revision <= 140; revision++) await prepare({ ...scene, contentRevision: revision });
  const reading = await documentVault().openOfflineScene(password);
  expect(reading.scene?.contentRevision).toBe(140);
  expect(reading.deadline).toBe(start + lease);
}, 90_000);

test.each(["quota", "write", "timeout-processing", "timeout-reply"])(
  "retained worker expiry survives failed replacement (%s), even with restored wall and a fresh document", async failure => {
    const runtime = offlineRuntime(); vault.adoptOfflineScope(scene.scope); await prepare();
    const original = localStorage.getItem("iwrite.offline.v2");
    vi.spyOn(Date, "now").mockReturnValue(start + 73 * hour);
    vi.spyOn(performance, "now").mockReturnValue(73 * hour);
    const replacement = { ...scene, validatedAt: new Date(start + 73 * hour).toISOString(),
      expiresAt: new Date(start + 145 * hour).toISOString() };
    const held = failure.startsWith("timeout") ? runtime.holdSeedClock(failure.endsWith("processing") ? "processing" : "reply") : undefined;
    const setItem = Storage.prototype.setItem;
    const writing = failure === "quota" || failure === "write" ? vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
      if (key === "iwrite.offline.v2") throw failure === "quota" ? new DOMException("synthetic quota", "QuotaExceededError") : new Error("synthetic write failure");
      setItem.call(this, key, value);
    }) : undefined;
    if (held) vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const saving = vault.saveOfflineScene(replacement, vault.beginOfflineValidation(scene.scope), password);
      if (held) { await held.reached; await vi.advanceTimersByTimeAsync(3001); }
      expect(await saving).toBe(false);
    } finally { writing?.mockRestore(); held?.release(); vi.useRealTimers(); }
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(original);
    vi.spyOn(Date, "now").mockReturnValue(start + hour);
    expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
  });

function workerMessages() {
  const handlers: ((event: unknown) => void)[] = [];
  runInNewContext(readFileSync("public/offline-sw.js", "utf8"), {
    self: { addEventListener: (name: string, handler: (event: unknown) => void) => { if (name === "message") handlers.push(handler); } },
    performance, Date, Map, Number,
  });
  return (type: string, id: string) => {
    let reply: unknown;
    handlers.forEach(handler => handler({ data: { type: `OFFLINE_CLOCK_${type}`, id, elapsed: 0, duration: lease },
      ports: [{ postMessage: (value: unknown) => { reply = value; } }] }));
    return reply;
  };
}
test("delayed A confirmations and aborts cannot retire newer B's expiry evidence", () => {
  const send = workerMessages(), a = crypto.randomUUID(), b = crypto.randomUUID();
  expect(send("SEED", a)).toEqual({ elapsed: 0 });
  expect(send("SEED", b)).toEqual({ elapsed: 0 });
  send("COMMIT", a); // A's confirmation arrives after B's seed.
  expect(send("READ", b)).toEqual({ elapsed: 0 });
  send("COMMIT", b); send("COMMIT", a); send("ABORT", a);
  vi.spyOn(Date, "now").mockReturnValue(start + hour);
  vi.spyOn(performance, "now").mockReturnValue(73 * hour);
  expect(send("READ", b)).toEqual({ invalid: true });
});
test("300 aborted candidates do not exhaust the worker or erase the retained anchor", () => {
  const send = workerMessages(), retained = crypto.randomUUID();
  send("SEED", retained); send("COMMIT", retained);
  for (let i = 0; i < 300; i++) {
    const candidate = crypto.randomUUID();
    expect(send("SEED", candidate)).toEqual({ elapsed: 0 });
    send("ABORT", candidate);
  }
  vi.spyOn(Date, "now").mockReturnValue(start + hour);
  vi.spyOn(performance, "now").mockReturnValue(73 * hour);
  expect(send("READ", retained)).toEqual({ invalid: true });
});
