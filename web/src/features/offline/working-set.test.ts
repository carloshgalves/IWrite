import { offlineRuntime } from "@/test/offline-runtime";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { adoptOfflineScope, beginOfflineValidation, saveOfflineScene, openOfflineScene,
  checkOfflineReading, invalidateOfflineWorkingSet, rejectOfflineValidation, suspendOfflineWorkingSet } from "../../../public/offline/vault.js";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { listDrafts, writeDraft } from "@/features/scenes/drafts/draft-store";

const start = Date.parse("2026-10-28T12:00:00Z"), hours72 = 259200000;
const password = "synthetic offline passphrase";
const scene = { scope: "identity-workspace", sceneId: "scene", bookId: "book", title: "PRIVATE TITLE CANARY",
  contentText: "PRIVATE MANUSCRIPT CANARY", contentRevision: 2, capabilities: ["READ_MANUSCRIPT"],
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + hours72).toISOString() };
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(Date, "now").mockReturnValue(start);
  vi.spyOn(performance, "now").mockReturnValue(0);
  offlineRuntime();
  localStorage.clear(); adoptOfflineScope(scene.scope);
});
async function prepare() {
  expect(await saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)).toBe(true);
}
function vaultDocument() {
  const source = readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "");
  return runInNewContext(`${source}\n({ openOfflineScene, checkOfflineReading, suspendOfflineWorkingSet })`, {
    window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
    performance, Date, btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout,
  }) as { openOfflineScene: typeof openOfflineScene; checkOfflineReading: typeof checkOfflineReading;
    suspendOfflineWorkingSet: typeof suspendOfflineWorkingSet };
}
test("a server-authorized scene survives reload encrypted, without unrelated fields or a persisted key", async () => {
  await prepare();
  const stored = JSON.stringify(localStorage);
  expect(stored).not.toContain(scene.title); expect(stored).not.toContain(scene.contentText);
  expect(stored).not.toContain(password); expect(stored).not.toContain("contentRevision");
  expect((await openOfflineScene("wrong passphrase")).scene).toBeNull();
  expect((await openOfflineScene(password)).scene).toEqual(scene);
});
test("reload and local reads never renew the exact 72-hour deadline", async () => {
  await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + hours72 - 1);
  const reading = await openOfflineScene(password);
  expect(reading.scene).toEqual(scene);
  expect(checkOfflineReading(reading)).toBe(true);
  vi.spyOn(Date, "now").mockReturnValue(start + hours72);
  expect(checkOfflineReading(reading)).toBe(false);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("a clock rollback after a read fails closed across reload", async () => {
  await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  expect((await openOfflineScene(password)).scene).toEqual(scene);
  vi.spyOn(Date, "now").mockReturnValue(start + 1000);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("expiry after suspension does not delete seven-day pending drafts", async () => {
  const draft = { id: "pending", scope: scene.scope, bookId: "book", sceneId: "scene", baseRevision: 2,
    contentJson: "{}", contentText: "SYNTHETIC DRAFT", updatedAt: start, pending: null };
  writeDraft(draft); await prepare();
  const reading = await openOfflineScene(password);
  vi.spyOn(Date, "now").mockReturnValue(start + hours72 + 1);
  expect(checkOfflineReading(reading)).toBe(false);
  expect(listDrafts(scene.scope, "book", "scene")).toEqual([draft]);
});
test("invalidation and identity/workspace changes reject already opened and late responses", async () => {
  await prepare(); const reading = await openOfflineScene(password);
  const pending = saveOfflineScene(scene, beginOfflineValidation(scene.scope), password);
  adoptOfflineScope("different-identity-workspace");
  expect(await pending).toBe(false); expect(checkOfflineReading(reading)).toBe(false);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("a late response cannot undo observed revocation in the same scope", async () => {
  await prepare(); const token = beginOfflineValidation(scene.scope);
  invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
  expect(await saveOfflineScene(scene, token, password)).toBe(false);
});
test("only reauthorization begun after the denial is applied survives an older denial", async () => {
  await prepare();
  const denied = beginOfflineValidation(scene.scope);
  const pending = beginOfflineValidation(scene.scope);
  rejectOfflineValidation(denied);
  expect((await openOfflineScene(password)).scene).toBeNull();
  adoptOfflineScope(scene.scope);
  expect(await saveOfflineScene(scene, pending, password)).toBe(false);
  // A fresh backend request begins after the observed denial's epoch was persisted.
  const reauthorized = { ...scene, contentRevision: 3 };
  expect(await saveOfflineScene(reauthorized, beginOfflineValidation(scene.scope), password)).toBe(true);
  rejectOfflineValidation(denied);
  expect((await openOfflineScene(password)).scene).toEqual(reauthorized);
});
test("storage quota failure keeps the last usable ciphertext", async () => {
  await prepare();
  const original = localStorage.getItem("iwrite.offline.v2");
  const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  expect(await saveOfflineScene({ ...scene, contentText: "replacement" }, beginOfflineValidation(scene.scope), password)).toBe(false);
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(original);
  quota.mockRestore();
  expect((await openOfflineScene(password)).scene).toEqual(scene);
});
test("a frozen wall clock cannot outlive the monotonic 72-hour budget", async () => {
  await prepare(); const reading = await openOfflineScene(password);
  vi.spyOn(performance, "now").mockReturnValue(hours72);
  expect(checkOfflineReading(reading)).toBe(false);
});

test.each([
  ["processing", 0], ["processing", 72], ["processing", 73],
  ["reply", 0], ["reply", 72], ["reply", 73],
] as const)("preparation with seed %s delayed by %sh enforces the original budget", async (stage, hours) => {
  const runtime = offlineRuntime(), held = runtime.holdSeedClock(stage);
  let settled = false;
  const saving = saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)
    .finally(() => { settled = true; });
  try {
    await held.reached;
    expect(settled).toBe(false); // Neither transport timeout nor a missing worker is the denial.
    expect(localStorage.getItem("iwrite.offline.v2")).toBeNull();
    if (hours) {
      vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
      vi.spyOn(performance, "now").mockReturnValue(hours * 3600000);
    }
  } finally { held.release(); }
  expect(await saving).toBe(hours === 0);
  expect(settled).toBe(true);
  expect((await openOfflineScene(password)).scene).toEqual(hours === 0 ? scene : null);
  if (hours) {
    expect(localStorage.getItem("iwrite.offline.v2")).toBeNull();
    // Losing worker/document evidence and restoring wall time must not revive a denied write.
    offlineRuntime();
    vi.spyOn(Date, "now").mockReturnValue(start);
    vi.spyOn(performance, "now").mockReturnValue(0);
    expect((await vaultDocument().openOfflineScene(password)).scene).toBeNull();
  }
});

test.each([
  ["processing", "document"], ["processing", "storage"],
  ["reply", "document"], ["reply", "storage"],
] as const)("preparation retains seed %s delay in the %s budget", async (stage, evidence) => {
  const runtime = offlineRuntime(), held = runtime.holdSeedClock(stage);
  const saving = saveOfflineScene(scene, beginOfflineValidation(scene.scope), password);
  try {
    await held.reached;
    vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
    vi.spyOn(performance, "now").mockReturnValue(71 * 3600000);
  } finally { held.release(); }
  expect(await saving).toBe(true); // Still within the original budget.
  offlineRuntime(); // Worker evidence cannot mask loss in either committed anchor.
  if (evidence === "document") {
    vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
    vi.spyOn(performance, "now").mockReturnValue(hours72);
    expect((await openOfflineScene(password)).scene).toBeNull();
  } else {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const restarted = vaultDocument();
    const reading = await restarted.openOfflineScene(password);
    expect(reading.scene).toEqual(scene);
    vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
    vi.spyOn(performance, "now").mockReturnValue(3600000);
    expect(restarted.checkOfflineReading(reading)).toBe(false);
  }
});

test.each([
  ["expiry", "committed", false], ["wall rollback", "committed", false], ["monotonic rollback", "committed", false],
  ["expiry", "committed", true], ["expiry", "queued", false], ["expiry", "queued", true],
  ["expiry", "none", false], ["wall rollback", "none", false], ["monotonic rollback", "none", false],
] as const)("stale reader %s preserves replacement=%s across identity change=%s", async (reason, replacement, switchIdentity) => {
  const runtime = offlineRuntime();
  await prepare();
  const barrier: { pause?: () => Promise<void> } = {};
  const time = { wall: start, mono: 0 };
  // Schedule a process pause after the real record() read. Only the test document's
  // synchronous check becomes awaitable; storage, crypto, decisions and mutex stay real.
  const source = readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "")
    .replace("function checkOfflineReading(", "async function checkOfflineReading(")
    .replace("return checkOfflineReading(reading) ?", "return await checkOfflineReading(reading) ?")
    .replace("const value = record(), now = Date.now(), mono = performance.now();", "$& await pause();");
  const a = runInNewContext(`${source}\n({ openOfflineScene, checkOfflineReading })`, {
    window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
    performance: { now: () => time.mono }, Date: { now: () => time.wall, parse: Date.parse },
    btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout, pause: () => barrier.pause?.(),
  }) as { openOfflineScene: typeof openOfflineScene; checkOfflineReading: (reading: Awaited<ReturnType<typeof openOfflineScene>>) => Promise<boolean> };
  const reading = await a.openOfflineScene(password);
  expect(reading.scene).toEqual(scene);
  if (reason === "expiry") { time.wall += hours72; time.mono = hours72; }
  if (reason === "wall rollback") time.wall--;
  if (reason === "monotonic rollback") time.mono = hours72;
  let reached!: () => void, resume!: () => void;
  const paused = new Promise<void>(resolve => { reached = resolve; });
  const resumed = new Promise<void>(resolve => { resume = resolve; });
  barrier.pause = () => { reached(); return resumed; };
  const checking = a.checkOfflineReading(reading);
  await paused;
  const newer = { ...scene, scope: switchIdentity ? "identity-workspace-b" : scene.scope,
    sceneId: "scene-b", contentText: "SYNTHETIC AUTHORIZED SCENE B", contentRevision: 3 };
  let ciphertext: string | null = null;
  try {
    if (replacement !== "none") {
      adoptOfflineScope(newer.scope);
      if (replacement === "queued") {
        const held = await runtime.hold(), before = runtime.queued;
        const preparing = saveOfflineScene(newer, beginOfflineValidation(newer.scope), password);
        try {
          await vi.waitFor(() => expect(runtime.queued).toBeGreaterThan(before));
          resume();
          expect(await checking).toBe(false);
        } finally { held.release(); await held.pending; }
        expect(await preparing).toBe(true);
      } else expect(await saveOfflineScene(newer, beginOfflineValidation(newer.scope), password)).toBe(true);
      ciphertext = localStorage.getItem("iwrite.offline.v2");
      expect(ciphertext).not.toContain(newer.contentText);
      expect(ciphertext).not.toContain(password);
    }
  } finally { resume(); }
  expect(await checking).toBe(false); // Expired/rolled-back A is always denied.
  const expected = replacement === "none" ? null : newer;
  expect((await openOfflineScene(password)).scene).toEqual(expected);
  if (expected) expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  time.wall = start; time.mono = 0;
  expect((await vaultDocument().openOfflineScene(password)).scene).toEqual(expected);
});

test("rolling the clock back after observed expiry never reopens the snapshot", async () => {
  await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + hours72);
  expect((await openOfflineScene(password)).scene).toBeNull();
  vi.spyOn(Date, "now").mockReturnValue(start);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("an invalidation interleaved at storage commit cannot give an old response the new generation", async () => {
  const setItem = Storage.prototype.setItem;
  let interleave = true;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key === "iwrite.offline.v2" && interleave) {
      interleave = false; invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
    }
    setItem.call(this, key, value);
  });
  expect(await saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)).toBe(false);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("invalidation between the final check and record construction cannot relabel a delayed response", async () => {
  const getItem = Storage.prototype.getItem;
  let ownerReads = 0;
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(function(this: Storage, key) {
    const value = getItem.call(this, key);
    // The first OWNER read is before encryption, the second is the final current(token) check.
    if (key === "iwrite.offline-owner.v2" && ++ownerReads === 2) {
      invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
    }
    return value;
  });
  expect(await saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)).toBe(false);
  expect((await openOfflineScene(password)).scene).toBeNull();
});

test("a stale commit queued across invalidation cannot destroy the newer preparation", async () => {
  const runtime = offlineRuntime();
  const held = await runtime.hold();
  let settled = false;
  const old = saveOfflineScene(scene, beginOfflineValidation(scene.scope), password).finally(() => { settled = true; });
  // Old code ignores the mutex and settles; fixed code waits for its commit turn.
  await vi.waitFor(() => expect(settled || runtime.queued > 1).toBe(true));
  invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
  const newer = { ...scene, contentText: "NEWER SYNTHETIC COPY", contentRevision: 3 };
  const replacement = saveOfflineScene(newer, beginOfflineValidation(scene.scope), password);
  held.release(); await held.pending;
  expect(await old).toBe(false);
  expect(await replacement).toBe(true);
  expect((await openOfflineScene(password)).scene).toEqual(newer);
});
test("Owner reopens after worker and browser restart within the original lease without renewal", async () => {
  await prepare();
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  expect((await openOfflineScene(password)).scene).toEqual(scene);
  offlineRuntime(); // No surviving worker anchor.
  vi.resetModules();
  const restarted = await import("../../../public/offline/vault.js");
  vi.spyOn(Date, "now").mockReturnValue(start + hours72 - 1);
  vi.spyOn(performance, "now").mockReturnValue(0);
  const reading = await restarted.openOfflineScene(password);
  expect(reading.scene).toEqual(scene);
  expect(reading.deadline).toBe(start + hours72);
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  vi.spyOn(Date, "now").mockReturnValue(start + hours72);
  expect(restarted.checkOfflineReading(reading)).toBe(false);
});

test("a restarted worker rejects observable rollback below a persisted high-water reading", async () => {
  await prepare();
  vi.spyOn(Date, "now").mockReturnValue(start + 3 * 3600000);
  expect((await openOfflineScene(password)).scene).toEqual(scene);
  offlineRuntime();
  vi.spyOn(performance, "now").mockReturnValue(0);
  vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
  expect((await openOfflineScene(password)).scene).toBeNull();
  vi.spyOn(Date, "now").mockReturnValue(start + 4 * 3600000);
  expect((await openOfflineScene(password)).scene).toBeNull();
});

test("restart at 73h rejects expiry and restoring the wall clock cannot reopen the observed expired lease", async () => {
  await prepare();
  offlineRuntime();
  vi.spyOn(Date, "now").mockReturnValue(start + 73 * 3600000);
  expect((await openOfflineScene(password)).scene).toBeNull();
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  offlineRuntime();
  expect((await openOfflineScene(password)).scene).toBeNull();
});

test("a surviving worker detects 73 elapsed hours despite a restored document wall clock", async () => {
  await prepare();
  // No reading checkpoint observes wall time advancing, but the live worker has
  // monotonic evidence. This observable case remains denied under Option B.
  vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
  vi.spyOn(performance, "now").mockReturnValue(73 * 3600000);
  expect((await openOfflineScene(password)).scene).toBeNull();
  offlineRuntime();
  vi.spyOn(performance, "now").mockReturnValue(0);
  expect((await openOfflineScene(password)).scene).toBeNull();
});

test.each(["none", "suspension", "replacement", "queued replacement"] as const)("observed worker expiry stays binding across %s and restart", async interleaving => {
  const runtime = offlineRuntime();
  await prepare();
  const held = runtime.holdInvalidClockReply();
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  vi.spyOn(performance, "now").mockReturnValue(73 * 3600000);
  let openingSettled = false;
  const opening = openOfflineScene(password).finally(() => { openingSettled = true; });
  let replacement: typeof scene | undefined;
  try {
    await held.reached; // The live worker has already observed expiry, before suspension.
    if (interleaving !== "none") vaultDocument().suspendOfflineWorkingSet();
    if (interleaving.includes("replacement")) {
      replacement = { ...scene, sceneId: "new-scene", bookId: "new-book",
        validatedAt: new Date(start + 3600000).toISOString(),
        expiresAt: new Date(start + 3600000 + hours72).toISOString() };
      if (interleaving === "queued replacement") {
        const mutex = await runtime.hold(), queued = runtime.queued;
        const preparing = saveOfflineScene(replacement, beginOfflineValidation(scene.scope), password);
        try {
          await vi.waitFor(() => expect(runtime.queued).toBeGreaterThan(queued), { timeout: 5000 });
          expect(openingSettled).toBe(false); // A transport timeout cannot stand in for the held denial.
          const beforeExpiry = runtime.queued;
          held.release(); // B is queued first; expiry must compare after B's commit.
          await vi.waitFor(() => expect(openingSettled || runtime.queued > beforeExpiry).toBe(true));
        } finally { mutex.release(); await mutex.pending; }
        expect(await preparing).toBe(true);
      } else expect(await saveOfflineScene(replacement, beginOfflineValidation(scene.scope), password)).toBe(true);
    }
  } finally { held.release(); }
  expect((await opening).scene).toBeNull();
  // Discard both worker and document memory, retaining only actual origin storage.
  offlineRuntime(); vi.resetModules();
  const restarted = await import("../../../public/offline/vault.js");
  vi.spyOn(performance, "now").mockReturnValue(0);
  for (const wall of [start + 3600000, start + 2 * 3600000]) {
    vi.spyOn(Date, "now").mockReturnValue(wall);
    expect((await restarted.openOfflineScene(password)).scene).toEqual(replacement ?? null);
  }
});

test.each([false, true])("retained expiry survives a different scene's quota failure=%s and clock restoration", async failedReplacement => {
  await prepare();
  const other = vaultDocument(); // A separate live tab, sharing the same live worker.
  const original = localStorage.getItem("iwrite.offline.v2");
  vi.spyOn(Date, "now").mockReturnValue(start + 73 * 3600000);
  vi.spyOn(performance, "now").mockReturnValue(73 * 3600000);
  if (failedReplacement) {
    const next = { ...scene, sceneId: "scene-b", bookId: "book-b",
      validatedAt: new Date(start + 73 * 3600000).toISOString(),
      expiresAt: new Date(start + 73 * 3600000 + hours72).toISOString() };
    const setItem = Storage.prototype.setItem;
    const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
      if (key === "iwrite.offline.v2") throw new DOMException("quota", "QuotaExceededError");
      setItem.call(this, key, value);
    });
    try { expect(await saveOfflineScene(next, beginOfflineValidation(scene.scope), password)).toBe(false); }
    finally { quota.mockRestore(); }
  }
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(original);
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  // No worker/document restart or storage edits before the first denial.
  expect((await other.openOfflineScene(password)).scene).toBeNull();
  offlineRuntime();
  vi.spyOn(performance, "now").mockReturnValue(0);
  expect((await vaultDocument().openOfflineScene(password)).scene).toBeNull();
  vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
  expect((await vaultDocument().openOfflineScene(password)).scene).toBeNull();
});

test.each([false, true])("reader checkpoints retain the greatest observed time; interleaved=%s", async interleaved => {
  await prepare();
  offlineRuntime(); // No shared worker anchor can mask a regressing storage checkpoint.
  const source = readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "");
  function tab() {
    const time = { wall: start, mono: 0 };
    const api = runInNewContext(`${source}\n({ openOfflineScene, checkOfflineReading })`, {
      window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
      performance: { now: () => time.mono }, Date: { now: () => time.wall, parse: Date.parse },
      btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout,
    }) as { openOfflineScene: typeof openOfflineScene; checkOfflineReading: typeof checkOfflineReading };
    return { time, ...api };
  }
  const a = tab(), b = tab();
  const aReading = await a.openOfflineScene(password), bReading = await b.openOfflineScene(password);
  expect(aReading.scene).toEqual(scene); expect(bReading.scene).toEqual(scene);
  a.time.wall = start + 3600000; a.time.mono = 3600000;
  b.time.wall = start + 2 * 3600000; b.time.mono = 2 * 3600000;
  const setItem = Storage.prototype.setItem;
  let paused = false;
  if (interleaved) vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key.startsWith("iwrite.offline-clock.v2") && !paused) {
      paused = true;
      // A has computed +1h but is paused immediately before the atomic write.
      // B's separate document observes and commits +2h before A resumes.
      expect(b.checkOfflineReading(bReading)).toBe(true);
    }
    setItem.call(this, key, value);
  });
  expect(a.checkOfflineReading(aReading)).toBe(true);
  if (interleaved) expect(paused).toBe(true);
  else expect(b.checkOfflineReading(bReading)).toBe(true);
  const id = JSON.parse(localStorage.getItem("iwrite.offline.v2")!).id;
  const checkpoints = Object.keys(localStorage).filter(key => key.startsWith("iwrite.offline-clock.v2"))
    .map(key => JSON.parse(localStorage.getItem(key)!)).filter(clock => clock.id === id);
  expect(Math.max(...checkpoints.map(clock => clock.wall))).toBe(start + 2 * 3600000);
  expect(Math.max(...checkpoints.map(clock => clock.elapsed))).toBe(2 * 3600000);
  a.time.wall = start + 1.5 * 3600000; a.time.mono = 1.5 * 3600000;
  expect((await a.openOfflineScene(password)).scene).toBeNull();
  a.time.wall = start + 3 * 3600000; a.time.mono = 3 * 3600000;
  expect((await a.openOfflineScene(password)).scene).toBeNull();
});

test("an invalidation at A's storage write cannot overwrite B's already authorized replacement", async () => {
  const runtime = offlineRuntime();
  const newer = { ...scene, contentText: "NEWER COMMITTED COPY B", contentRevision: 3 };
  // Precompute valid ciphertext/worker continuity for B. This test controls the commit seam;
  // cryptography and the backend projection are unchanged by the interleaving.
  expect(await saveOfflineScene(newer, beginOfflineValidation(scene.scope), password)).toBe(true);
  const replacement = JSON.parse(localStorage.getItem("iwrite.offline.v2")!);
  invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
  const setItem = Storage.prototype.setItem;
  let interleave = true, bCommit: Promise<unknown> | undefined;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key === "iwrite.offline.v2" && interleave) {
      interleave = false;
      invalidateOfflineWorkingSet(); adoptOfflineScope(scene.scope);
      replacement.epoch = localStorage.getItem("iwrite.offline-epoch.v2");
      // B can commit immediately if A omitted the mutex; otherwise B waits until A exits.
      bCommit = runtime.locks.request("iwrite-offline-commit", () => setItem.call(this, key, JSON.stringify(replacement)));
    }
    setItem.call(this, key, value);
  });
  expect(await saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)).toBe(false);
  await bCommit;
  expect((await openOfflineScene(password)).scene).toEqual(newer);
});

test("unsupported Web Locks cannot replace a protected working set through an unlocked fallback", async () => {
  await prepare();
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  Object.defineProperty(navigator, "locks", { configurable: true, value: undefined });
  expect(await saveOfflineScene({ ...scene, contentText: "replacement" }, beginOfflineValidation(scene.scope), password)).toBe(false);
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  expect((await openOfflineScene(password)).scene).toEqual(scene);
});

function anotherContext(pause: () => Promise<void>, beforeRemoval = false) {
  // Separate module generation, shared origin storage, worker and Web Locks. The barrier
  // models a process pause after EPOCH; it does not replace storage or authorization code.
  let source = readFileSync("public/offline/vault.js", "utf8").replaceAll("export ", "")
    .replace("function invalidateOfflineWorkingSet()", "async function invalidateOfflineWorkingSet()");
  source = beforeRemoval
    ? source.replaceAll('request("iwrite-offline-commit", () => {', 'request("iwrite-offline-commit", async () => {')
      .replace("localStorage.removeItem(RECORD);", "await pause(); localStorage.removeItem(RECORD);")
    : source.replace(/localStorage\.setItem\(EPOCH,[^;]*;/, "$& await pause();");
  return runInNewContext(`${source}\n({ invalidateOfflineWorkingSet })`,
    { window: new EventTarget(), Event, localStorage, crypto, navigator, TextEncoder, TextDecoder,
      performance, Date, btoa, atob, Uint8Array, MessageChannel, setTimeout, clearTimeout, pause });
}

test.each([false, true])("cleanup paused after EPOCH cannot remove a later authorized preparation; same scope=%s", async sameScope => {
  await prepare();
  let paused!: () => void, release!: () => void;
  const reached = new Promise<void>(resolve => { paused = resolve; });
  const resumed = new Promise<void>(resolve => { release = resolve; });
  const a = anotherContext(() => { paused(); return resumed; });
  const oldCleanup = a.invalidateOfflineWorkingSet();
  await reached;
  const newer = { ...scene, scope: sameScope ? scene.scope : "identity-workspace-b", contentRevision: 3,
    contentText: "SYNTHETIC LATER AUTHORIZED COPY B" };
  try {
    adoptOfflineScope(newer.scope);
    expect(await saveOfflineScene(newer, beginOfflineValidation(newer.scope), password)).toBe(true);
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    release(); await oldCleanup;
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    expect((await openOfflineScene(password)).scene).toEqual(newer);
  } finally { release(); await oldCleanup; }
});

test("a commit waits for cleanup paused immediately before removals and remains readable afterward", async () => {
  await prepare();
  const runtime = offlineRuntime();
  let paused!: () => void, release!: () => void;
  const reached = new Promise<void>(resolve => { paused = resolve; });
  const resumed = new Promise<void>(resolve => { release = resolve; });
  const a = anotherContext(() => { paused(); return resumed; }, true);
  const cleanup = a.invalidateOfflineWorkingSet();
  await reached;
  adoptOfflineScope(scene.scope);
  const newer = { ...scene, contentText: "SYNTHETIC COPY AFTER REMOVAL", contentRevision: 4 };
  let settled = false;
  const queued = runtime.queued;
  const preparation = saveOfflineScene(newer, beginOfflineValidation(scene.scope), password)
    .finally(() => { settled = true; });
  try {
    await vi.waitFor(() => expect(settled || runtime.queued > queued).toBe(true));
  } finally { release(); await cleanup; }
  expect(await preparation).toBe(true);
  expect((await openOfflineScene(password)).scene).toEqual(newer);
});

test("an observed denial awaiting the commit mutex cannot be bypassed by a new unlock", async () => {
  const runtime = offlineRuntime();
  await prepare();
  const validation = beginOfflineValidation(scene.scope);
  const held = await runtime.hold();
  rejectOfflineValidation(validation);
  const queued = runtime.queued;
  let settled = false;
  const opening = openOfflineScene(password).finally(() => { settled = true; });
  try {
    await vi.waitFor(() => expect(settled || runtime.queued > queued).toBe(true));
  } finally { held.release(); await held.pending; }
  expect((await opening).scene).toBeNull();
});

test("a failed persistent fence write still removes the captured revoked copy under the mutex", async () => {
  await prepare();
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function(this: Storage, key, value) {
    if (key === "iwrite.offline-epoch.v2") throw new Error("storage write unavailable");
    setItem.call(this, key, value);
  });
  await invalidateOfflineWorkingSet();
  expect((await openOfflineScene(password)).scene).toBeNull();
});
