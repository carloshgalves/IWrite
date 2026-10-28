import { offlineRuntime } from "@/test/offline-runtime";
import { webcrypto } from "node:crypto";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { QueryProvider } from "@/components/providers/query-provider";
import { PrepareOfflineScene } from "./prepare-offline-scene";
import { adoptOfflineScope, beginOfflineValidation, openOfflineScene, saveOfflineScene, suspendOfflineWorkingSet } from "./working-set";

const api = vi.hoisted(() => ({ apiRequest: vi.fn(), installOfflineShell: vi.fn() }));
vi.mock("@/lib/api/client", async original => ({ ...await original<object>(), apiRequest: api.apiRequest }));
vi.mock("./install-shell", () => ({ installOfflineShell: api.installOfflineShell }));
const start = Date.parse("2026-10-28T12:00:00Z"), password = "synthetic offline passphrase";
const grant = { scope: "identity-workspace", sceneId: "scene", bookId: "book", title: "PRIVATE TITLE CANARY",
  contentText: "PRIVATE MANUSCRIPT CANARY", contentRevision: 2, capabilities: ["READ_MANUSCRIPT"],
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + 259200000).toISOString() };
beforeEach(() => {
  offlineRuntime();
  vi.stubGlobal("crypto", webcrypto); vi.clearAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(start); vi.spyOn(performance, "now").mockReturnValue(0);
  localStorage.clear(); adoptOfflineScope(grant.scope); api.installOfflineShell.mockResolvedValue(undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function prepare() {
  render(<QueryProvider><PrepareOfflineScene sceneId="scene" bookId="book" scope={grant.scope} /></QueryProvider>);
  fireEvent.change(screen.getByLabelText(/Senha local/), { target: { value: password } });
  fireEvent.submit(screen.getByRole("button").closest("form")!);
}
test("explicit preparation stores only the requested authorized scene after shell installation", async () => {
  api.apiRequest.mockResolvedValue({ ...grant, planningNotes: "PRIVATE PLANNING CANARY", email: "PRIVATE EMAIL CANARY" });
  prepare();
  expect(await screen.findByRole("status")).toHaveTextContent("72 horas");
  expect(api.apiRequest).toHaveBeenCalledWith("/api/scenes/scene/offline");
  expect((await openOfflineScene(password)).scene).toEqual(grant);
  expect(JSON.stringify(localStorage)).not.toContain("PRIVATE");
  expect(screen.getByLabelText(/Senha local/)).toHaveValue("");
});
test("a reachable revocation removes an earlier snapshot", async () => {
  await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password);
  api.apiRequest.mockRejectedValue(new ApiError("Scene not found", 404)); prepare();
  await screen.findByRole("status");
  expect((await openOfflineScene(password)).scene).toBeNull();
});

test.each([false, true])("a delayed preparation 404 survives suspension and a pre-denial replacement=%s", async replaced => {
  expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password)).toBe(true);
  let reject!: (error: ApiError) => void;
  api.apiRequest.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
  prepare();
  await vi.waitFor(() => expect(api.apiRequest).toHaveBeenCalled());
  suspendOfflineWorkingSet();
  const newer = { ...grant, contentText: "SYNTHETIC COPY BEFORE OBSERVED DENIAL", contentRevision: 3 };
  if (replaced) expect(await saveOfflineScene(newer, beginOfflineValidation(grant.scope), password)).toBe(true);
  reject(new ApiError("Scene not found", 404));
  await screen.findByRole("status");
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("a failed network request never renews a previous lease", async () => {
  await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password);
  vi.spyOn(Date, "now").mockReturnValue(start + 259200000 - 1);
  api.apiRequest.mockRejectedValue(new TypeError("Failed to fetch")); prepare();
  await screen.findByRole("status");
  vi.spyOn(Date, "now").mockReturnValue(start + 259200000);
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("a delayed preparation response cannot populate another workspace", async () => {
  let finish!: (value: typeof grant) => void;
  api.apiRequest.mockImplementation(() => new Promise(resolve => { finish = resolve; })); prepare();
  await vi.waitFor(() => expect(api.apiRequest).toHaveBeenCalled());
  adoptOfflineScope("different-workspace"); finish(grant);
  expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível armazenar");
  expect((await openOfflineScene(password)).scene).toBeNull();
});
test("unsupported shell installation cannot report a successfully prepared scene", async () => {
  api.installOfflineShell.mockRejectedValue(new Error("unsupported")); prepare();
  expect(await screen.findByRole("status")).toHaveTextContent("HTTPS");
  expect(api.apiRequest).not.toHaveBeenCalled();
});
