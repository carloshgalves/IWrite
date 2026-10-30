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
async function prepare() {
  const runtime = offlineRuntime();
  vault.adoptOfflineScope(scene.scope);
  expect(await vault.saveOfflineScene(scene, vault.beginOfflineValidation(scene.scope), password)).toBe(true);
  return runtime;
}
// A new document has its own monotonic origin; the worker keeps its real anchor.
function documentVault() {
  const source = readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "");
  return runInNewContext(`${source}\n({ openOfflineScene, checkOfflineReading })`, {
    window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
    performance: { now: () => 0 }, Date, btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout,
  }) as Pick<typeof vault, "openOfflineScene" | "checkOfflineReading">;
}

test.each([false, true])("73h worker denial with restored wall stays binding beyond timeout; suspended=%s", async suspended => {
  const runtime = await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + hour);
  vi.spyOn(performance, "now").mockReturnValue(73 * hour);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const held = runtime.holdClockReply(), a = documentVault();
  let settled = false;
  const opening = a.openOfflineScene(password).finally(() => { settled = true; });
  try {
    await held.reached;
    expect(held.response).toEqual({ invalid: true }); // Calculated by the real surviving worker.
    if (suspended) vault.suspendOfflineWorkingSet();
    await vi.advanceTimersByTimeAsync(2999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect((await opening).scene).toBeNull();
  } finally { held.release(); }
  offlineRuntime(); // Lost reply cannot become permission after worker/document loss.
  vi.spyOn(performance, "now").mockReturnValue(0);
  expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
});

test("immediate 73h worker denial with restored wall also denies a fresh document", async () => {
  await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + hour);
  vi.spyOn(performance, "now").mockReturnValue(73 * hour);
  expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
  offlineRuntime();
  expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
});

test.each(["before timeout", "after timeout"])("a later authorization for account B survives A's denial %s", async timing => {
  const runtime = await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + hour);
  vi.spyOn(performance, "now").mockReturnValue(73 * hour);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const held = runtime.holdClockReply(), opening = documentVault().openOfflineScene(password);
  const b = { ...scene, scope: "account-b", sceneId: "scene-b",
    validatedAt: new Date(start + hour).toISOString(), expiresAt: new Date(start + hour + lease).toISOString() };
  try {
    await held.reached;
    expect(held.response).toEqual({ invalid: true });
    vault.suspendOfflineWorkingSet();
    if (timing === "after timeout") {
      await vi.advanceTimersByTimeAsync(3001);
      expect((await opening).scene).toBeNull();
    }
    vault.adoptOfflineScope(b.scope);
    expect(await vault.saveOfflineScene(b, vault.beginOfflineValidation(b.scope), password)).toBe(true);
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    if (timing === "before timeout") await vi.advanceTimersByTimeAsync(3001);
    expect((await opening).scene).toBeNull();
    held.release(); // A's response is now beyond timeout, after B's commit.
    expect((await documentVault().openOfflineScene(password)).scene).toEqual(b);
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    offlineRuntime();
    const reading = await documentVault().openOfflineScene(password);
    expect(reading.scene).toEqual(b);
    expect(reading.deadline).toBe(start + hour + lease);
  } finally { held.release(); }
});

test.each(["absent anchor", "no registration", "no active worker", "no worker API"])(
  "legitimate restart with %s keeps the exact original 72h limit", async availability => {
    await prepare();
    offlineRuntime(); // Real fresh worker responds null: explicit absence, not silence.
    if (availability !== "absent anchor") Object.defineProperty(navigator, "serviceWorker", {
      configurable: true, value: availability === "no worker API" ? undefined : {
        getRegistration: async () => availability === "no registration" ? undefined : { active: null },
      },
    });
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    vi.spyOn(Date, "now").mockReturnValue(start + lease - 1);
    const a = documentVault(), reading = await a.openOfflineScene(password);
    expect(reading.scene).toEqual(scene);
    expect(reading.deadline).toBe(start + lease);
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    vi.spyOn(Date, "now").mockReturnValue(start + lease);
    expect(a.checkOfflineReading(reading)).toBe(false);
    expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
  });

test.each(["valid anchor", "absent anchor"])("even a delayed %s is indeterminate at timeout", async kind => {
  let runtime = await prepare();
  if (kind === "absent anchor") runtime = offlineRuntime();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const held = runtime.holdClockReply(), opening = documentVault().openOfflineScene(password);
  try {
    await held.reached;
    expect(held.response).toEqual(kind === "absent anchor" ? null : { elapsed: 0 });
    await vi.advanceTimersByTimeAsync(3001);
    expect((await opening).scene).toBeNull();
  } finally { held.release(); }
  offlineRuntime();
  expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
});

test.each(["registration rejection", "registration throw", "postMessage throw", "messageerror", "undefined", "malformed", "negative elapsed"])(
  "communication failure (%s) cannot authorize or revive the snapshot after restart", async failure => {
    await prepare();
    if (failure.startsWith("registration") || failure === "postMessage throw") {
      Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
        getRegistration: () => {
          if (failure === "registration throw") throw new Error("synthetic lookup error");
          if (failure === "registration rejection") return Promise.reject(new Error("synthetic lookup error"));
          return Promise.resolve({ active: { postMessage: () => { throw new Error("synthetic send error"); } } });
        },
      } });
    } else {
      const RealChannel = MessageChannel;
      vi.stubGlobal("MessageChannel", class extends RealChannel {
        constructor() {
          super();
          this.port2.postMessage = () => {
            if (failure === "messageerror") this.port1.onmessageerror?.call(this.port1, new MessageEvent("messageerror"));
            else this.port1.onmessage?.call(this.port1, {
              data: failure === "undefined" ? undefined : failure === "negative elapsed" ? { elapsed: -1 } : { elapsed: "0" },
            } as MessageEvent);
          };
        }
      });
    }
    expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
    offlineRuntime();
    expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
  });

test("a stalled registration lookup times out without granting absence", async () => {
  await prepare();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let reached!: () => void;
  const lookup = new Promise<void>(resolve => { reached = resolve; });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
    getRegistration: () => { reached(); return new Promise(() => {}); },
  } });
  const opening = documentVault().openOfflineScene(password);
  await lookup;
  await vi.advanceTimersByTimeAsync(3001);
  expect((await opening).scene).toBeNull();
  offlineRuntime();
  expect((await documentVault().openOfflineScene(password)).scene).toBeNull();
});
