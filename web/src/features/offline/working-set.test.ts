import { beforeEach, afterEach, expect, test, vi } from "vitest";
import {
  adoptOfflineScope, beginOfflineValidation, saveOfflineScene,
  readOfflineWorkingSet, invalidateOfflineWorkingSet, type OfflineScene,
} from "./working-set";
import { adoptDraftScope, listDrafts, writeDraft } from "@/features/scenes/drafts/draft-store";

const start = Date.parse("2026-10-27T12:00:00Z");
const grant: OfflineScene = {
  scope: "synthetic-account-workspace-a", sceneId: "scene-a", bookId: "book-a",
  title: "Synthetic scene", contentText: "SYNTHETIC PRIVATE CANARY", contentRevision: 2,
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + 86400_000).toISOString(),
};
beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(start); adoptOfflineScope(grant.scope); });
afterEach(() => vi.useRealTimers());

test("reads and reloads cannot renew the server's fixed 24 hour deadline", async () => {
  expect(saveOfflineScene(grant, beginOfflineValidation(grant.scope))).toBe(true);
  vi.setSystemTime(start + 86400_000 - 1);
  expect(readOfflineWorkingSet().scenes).toHaveLength(1);
  vi.resetModules(); // Recreating the reader cannot extend a persisted grant.
  const reloaded = await import("./working-set");
  expect(reloaded.readOfflineWorkingSet().scenes).toHaveLength(1);
  vi.setSystemTime(start + 86400_000);
  expect(readOfflineWorkingSet()).toEqual({ scenes: [], expired: true });
  vi.setSystemTime(start + 86400_000 + 1);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});

test("late validation responses cannot refill an invalidated working set, even for the same account", () => {
  const pending = beginOfflineValidation(grant.scope);
  invalidateOfflineWorkingSet();
  adoptOfflineScope(grant.scope);
  expect(saveOfflineScene(grant, pending)).toBe(false);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});

test("account and workspace scopes isolate content and reject mismatched responses", () => {
  const pending = beginOfflineValidation(grant.scope);
  expect(saveOfflineScene(grant, pending)).toBe(true);
  adoptOfflineScope("synthetic-account-workspace-b");
  expect(readOfflineWorkingSet().scenes).toEqual([]);
  expect(saveOfflineScene(grant, beginOfflineValidation("synthetic-account-workspace-b"))).toBe(false);
  expect(JSON.stringify(localStorage)).not.toContain(grant.contentText);
});

test("a delayed response or a future server clock never adds time to the lease", () => {
  const pending = beginOfflineValidation(grant.scope);
  vi.setSystemTime(start + 3600_000);
  const future = { ...grant, validatedAt: new Date(start + 3600_000).toISOString(), expiresAt: new Date(start + 90000_000).toISOString() };
  expect(saveOfflineScene(future, pending)).toBe(true);
  vi.setSystemTime(start + 86400_000);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});

test("expiration and working-set cleanup preserve pending drafts and their independent retention", () => {
  adoptDraftScope(grant.scope);
  writeDraft({ id: "pending", scope: grant.scope, bookId: grant.bookId, sceneId: grant.sceneId,
    contentJson: "{}", contentText: "SYNTHETIC DRAFT", baseRevision: 2, updatedAt: start, pending: null });
  saveOfflineScene(grant, beginOfflineValidation(grant.scope));
  vi.setSystemTime(start + 86400_000);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
  invalidateOfflineWorkingSet();
  expect(listDrafts(grant.scope, grant.bookId, grant.sceneId)).toHaveLength(1);
});

test("malformed, excessive-duration and oversized responses fail closed", () => {
  const token = beginOfflineValidation(grant.scope);
  expect(saveOfflineScene({ ...grant, expiresAt: new Date(start + 86400_001).toISOString() }, token)).toBe(false);
  expect(saveOfflineScene({ ...grant, contentText: "x".repeat(1024 * 1024) }, token)).toBe(false);
  expect(saveOfflineScene({ ...grant, expiresAt: "invalid" }, token)).toBe(false);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});
