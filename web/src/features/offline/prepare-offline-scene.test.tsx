import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { PrepareOfflineScene } from "./prepare-offline-scene";
import { adoptOfflineScope, beginOfflineValidation, readOfflineWorkingSet, saveOfflineScene } from "./working-set";

const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock("@/lib/api/client", async importOriginal => ({ ...await importOriginal<object>(), ...api }));
const start = Date.parse("2026-10-27T12:00:00Z");
const grant = {
  scope: "synthetic-scope", sceneId: "scene", bookId: "book", title: "Synthetic scene",
  contentText: "SYNTHETIC MANUSCRIPT CANARY", contentRevision: 1,
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + 86400_000).toISOString(),
};
beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(start);
  adoptOfflineScope(grant.scope);
});
afterEach(() => vi.useRealTimers());
function prepare() {
  render(<PrepareOfflineScene sceneId={grant.sceneId} scope={grant.scope} />);
  fireEvent.click(screen.getByRole("button"));
}
test("explicitly prepares only the server's authorized scene, without persisting unrelated private fields", async () => {
  api.apiRequest.mockResolvedValue({ ...grant, email: "PRIVATE EMAIL CANARY", planningNotes: "PRIVATE PLANNING CANARY", canEditContent: true });
  prepare();
  expect(await screen.findByRole("status")).toHaveTextContent("Cena disponível");
  expect(api.apiRequest).toHaveBeenCalledWith("/api/scenes/scene/offline");
  expect(readOfflineWorkingSet().scenes[0].scene).toEqual(grant);
  const persisted = JSON.stringify(localStorage);
  expect(persisted).not.toContain("PRIVATE EMAIL CANARY");
  expect(persisted).not.toContain("PRIVATE PLANNING CANARY");
  expect(persisted).not.toContain("canEditContent");
});
test("network failure cannot renew a previously validated scene", async () => {
  saveOfflineScene(grant, beginOfflineValidation(grant.scope));
  vi.setSystemTime(start + 86400_000 - 1);
  api.apiRequest.mockRejectedValue(new TypeError("Failed to fetch"));
  prepare();
  expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível validar");
  vi.setSystemTime(start + 86400_000);
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});
test("observed revocation clears previous snapshots", async () => {
  saveOfflineScene(grant, beginOfflineValidation(grant.scope));
  api.apiRequest.mockRejectedValue(new ApiError("Scene not found", 404));
  prepare();
  await screen.findByRole("status");
  expect(readOfflineWorkingSet().scenes).toEqual([]);
});
test("a delayed response after identity change cannot populate either account's cache", async () => {
  let resolve!: (value: typeof grant) => void;
  api.apiRequest.mockImplementation(() => new Promise(value => { resolve = value; }));
  prepare();
  adoptOfflineScope("another-account-workspace");
  await act(async () => resolve(grant));
  expect(readOfflineWorkingSet().scenes).toEqual([]);
  expect(JSON.stringify(localStorage)).not.toContain(grant.contentText);
});
