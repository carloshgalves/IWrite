import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { adoptOfflineScope, beginOfflineValidation, saveOfflineScene, openOfflineScene,
  checkOfflineReading, invalidateOfflineWorkingSet } from "../../../public/offline/vault.js";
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
  localStorage.clear(); adoptOfflineScope(scene.scope);
});
async function prepare() {
  expect(await saveOfflineScene(scene, beginOfflineValidation(scene.scope), password)).toBe(true);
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
