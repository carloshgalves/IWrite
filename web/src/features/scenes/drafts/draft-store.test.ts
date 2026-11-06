import { beforeEach, expect, test, vi } from "vitest";
import { listDrafts, writeDraft, removeDraft, clearDrafts, adoptDraftScope, draftEpoch, type LocalDraft } from "./draft-store";

const draft: LocalDraft = {
  id: "tab-one", scope: "account-workspace-a", bookId: "book", sceneId: "scene", baseRevision: 3,
  contentJson: '{"type":"doc"}', contentText: "Synthetic pending text", updatedAt: Date.now(), pending: null,
};
beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
test("survives a new reader and isolates account/workspace, book and scene", () => {
  expect(writeDraft(draft)).toBe(true);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  expect(listDrafts("other-workspace", "book", "scene")).toEqual([]);
  expect(listDrafts(draft.scope, "other-book", "scene")).toEqual([]);
  expect(listDrafts(draft.scope, "book", "other-scene")).toEqual([]);
});
test("different tabs do not overwrite each other and confirmation removes only its own draft", () => {
  writeDraft(draft);
  writeDraft({ ...draft, id: "tab-two", contentText: "Another synthetic draft" });
  removeDraft(draft);
  expect(listDrafts(draft.scope, "book", "scene").map(d => d.id)).toEqual(["tab-two"]);
});
test("cleans expired records and every account on explicit session end", () => {
  writeDraft({ ...draft, updatedAt: Date.now() - 8 * 86400_000 });
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([]);
  writeDraft(draft);
  localStorage.setItem("unrelated", "keep");
  clearDrafts();
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([]);
  expect(localStorage.getItem("unrelated")).toBe("keep");
});
test("storage failures are explicit and do not destroy the previous recoverable copy", () => {
  writeDraft(draft);
  expect(writeDraft({ ...draft, contentText: "x".repeat(1024 * 1024) })).toBe(false);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  expect(writeDraft({ ...draft, contentText: "new" })).toBe(false);
});

test("session changes purge residues even if quota prevents writing the invalidation marker", () => {
  writeDraft(draft);
  const epoch = draftEpoch();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  clearDrafts();
  expect(draftEpoch()).not.toBe(epoch);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([]);
});
test("returning to the same authenticated scope preserves recovery; another workspace removes it", () => {
  adoptDraftScope(draft.scope); writeDraft(draft);
  adoptDraftScope(draft.scope);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  adoptDraftScope("other-workspace");
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([]);
});

test("the total budget rejects a new draft but still permits replacing one writer's snapshot", () => {
  const large = { ...draft, contentText: "s".repeat(460_000) };
  for (let index = 0; index < 4; index += 1) expect(writeDraft({ ...large, id: `copy-${index}` })).toBe(true);
  expect(writeDraft({ ...large, id: "beyond-budget" })).toBe(false);
  expect(writeDraft({ ...large, id: "updated-copy" }, { ...large, id: "copy-0" })).toBe(true);
  const copies = listDrafts(draft.scope, "book", "scene");
  expect(copies).toHaveLength(4);
  expect(copies.some(copy => copy.id === "updated-copy")).toBe(true);
  expect(copies.some(copy => copy.id === "copy-0")).toBe(false);
});

test("catalog snapshots share logout and scope-change cleanup", async () => {
  const { saveCatalogDraft, listCatalogDrafts } = await import("@/features/catalog/catalog-drafts");
  const catalog = { id: "catalog-tab", scope: "scope-a", bookId: "book", kind: "item", entityId: "new", revision: null, fields: { name: "Synthetic" }, updatedAt: Date.now() };
  adoptDraftScope("scope-a");
  expect(saveCatalogDraft(catalog)).toBe(true);
  expect(listCatalogDrafts("scope-a", "book", "item", "new")).toHaveLength(1);
  adoptDraftScope("scope-b");
  expect(listCatalogDrafts("scope-a", "book", "item", "new")).toHaveLength(0);
  expect(listCatalogDrafts("scope-b", "book", "item", "new")).toHaveLength(0);
});
