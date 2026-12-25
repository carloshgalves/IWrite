import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as vault from "./working-set";
import { offlineRuntime } from "@/test/offline-runtime";

const start = Date.parse("2026-10-28T12:00:00Z"), duration = 259200000;
const password = "synthetic offline passphrase";
const grant = { scope: "identity-workspace-a", bookId: "book", sceneId: "scene", title: "SYNTHETIC PRIVATE TITLE",
  contentText: "SYNTHETIC PRIVATE MANUSCRIPT", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + duration).toISOString() };
beforeEach(async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(Date, "now").mockReturnValue(start); vi.spyOn(performance, "now").mockReturnValue(0);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  offlineRuntime(); localStorage.clear(); vault.adoptOfflineScope(grant.scope);
  expect(await vault.saveOfflineScene(grant, vault.beginOfflineValidation(grant.scope), password)).toBe(true);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function reader(negativeTelemetryControl = false) {
  const doc = document.implementation.createHTMLDocument();
  doc.documentElement.innerHTML = readFileSync("public/offline/index.html", "utf8");
  const win = new EventTarget(), fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
  const consoleOutput = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const source = readFileSync("public/offline/reader.js", "utf8").replace(/^import .*;\n/, "");
  const weakened = negativeTelemetryControl ? source.replace("reading = result; display();",
    'reading = result; display(); void fetch("/api/telemetry", { method: "POST", body: reading.scene.contentText }).catch(() => {});') : source;
  runInNewContext(weakened, {
    ...vault, document: doc, window: win, navigator, fetch, AbortSignal, Date, console: consoleOutput,
    setTimeout: vi.fn(() => 0), clearTimeout: vi.fn(),
  });
  const article = doc.querySelector<HTMLElement>("article")!;
  const unlock = () => {
    doc.querySelector<HTMLInputElement>("#password")!.value = password;
    doc.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
  };
  return { doc, win, article, fetch, unlock, consoleOutput };
}

test("Owner reader unlocks after worker restart and still hides content at the original deadline", async () => {
  offlineRuntime();
  vi.spyOn(Date, "now").mockReturnValue(start + duration - 1);
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  expect(a.article.textContent).toContain(grant.contentText);
  vi.spyOn(Date, "now").mockReturnValue(start + duration);
  a.win.dispatchEvent(new Event("focus"));
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(grant.contentText);
});

test.each(["lock", "hide"])("%s retains document time after worker loss and denies re-unlock at 73 monotonic hours", async action => {
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  if (action === "lock") a.doc.querySelector("#lock")!.dispatchEvent(new Event("click"));
  else {
    vi.spyOn(a.doc, "visibilityState", "get").mockReturnValue("hidden");
    a.doc.dispatchEvent(new Event("visibilitychange"));
  }
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(grant.contentText);
  offlineRuntime(); // Worker memory is gone; the document is still alive.
  vi.spyOn(Date, "now").mockReturnValue(start + 3600000);
  vi.spyOn(performance, "now").mockReturnValue(73 * 3600000);
  vi.spyOn(a.doc, "visibilityState", "get").mockReturnValue("visible");
  a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("expirada"));
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(grant.contentText);
  // Neither restoring wall time nor restarting the worker erases observed expiry.
  vi.spyOn(Date, "now").mockReturnValue(start + 2 * 3600000);
  offlineRuntime(); a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("indisponível"));
  expect(a.article.hidden).toBe(true);
});

test.each(["logout", "identity/workspace switch", "observed revocation"])("an open reader loses plaintext on another tab's %s", async reason => {
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  if (reason === "identity/workspace switch") vault.adoptOfflineScope("identity-workspace-b");
  else vault.invalidateOfflineWorkingSet();
  a.win.dispatchEvent(new StorageEvent("storage", { key: "iwrite.offline-epoch.v2" }));
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(grant.contentText);
  a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("indisponível"));
});

test("suspension hides plaintext and resuming past 72h cannot reopen it or renew the deadline", async () => {
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  vi.spyOn(a.doc, "visibilityState", "get").mockReturnValue("hidden");
  a.doc.dispatchEvent(new Event("visibilitychange"));
  expect(a.article.hidden).toBe(true); expect(a.article.textContent).not.toContain(grant.contentText);
  vi.spyOn(Date, "now").mockReturnValue(start + duration + 1);
  vi.spyOn(a.doc, "visibilityState", "get").mockReturnValue("visible");
  a.doc.dispatchEvent(new Event("visibilitychange")); a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toMatch(/expirada|Continuidade/));
  expect(a.article.hidden).toBe(true);
});

test("a network-only online event blocks the reader but retains ciphertext and its original lease", async () => {
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  a.win.dispatchEvent(new Event("online"));
  expect(a.article.hidden).toBe(true);
  await vi.waitFor(() => expect(a.fetch).toHaveBeenCalledTimes(1));
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  expect(a.doc.querySelector("#status")!.textContent).toContain("Válida até");
});

test("another document's clock checkpoint keeps a valid reader visible without writing feedback", async () => {
  const a = reader(); a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  a.win.dispatchEvent(new StorageEvent("storage", { key: "iwrite.offline-clock.v2:other-document" }));
  expect(a.article.hidden).toBe(false);
  expect(a.article.textContent).toContain(grant.contentText);
  expect(setItem).not.toHaveBeenCalled();
});

test("a delayed /me response from the old reader cannot delete a newer identity's preparation", async () => {
  const a = reader();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  let finish!: (response: { ok: boolean }) => void;
  a.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  a.unlock();
  await vi.waitFor(() => expect(a.fetch).toHaveBeenCalledTimes(1));
  const newer = { ...grant, scope: "identity-workspace-b", contentText: "SYNTHETIC B MANUSCRIPT" };
  vault.adoptOfflineScope(newer.scope);
  expect(await vault.saveOfflineScene(newer, vault.beginOfflineValidation(newer.scope), password)).toBe(true);
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  finish({ ok: true });
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("Conexão restabelecida"));
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  expect((await vault.openOfflineScene(password)).scene).toEqual(newer);
});

test("an observed 401 after another context suspends still prevents offline reopening", async () => {
  const a = reader();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  let finish!: (response: { ok: boolean; status: number }) => void;
  a.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  a.unlock();
  await vi.waitFor(() => expect(a.fetch).toHaveBeenCalledTimes(1));
  vault.suspendOfflineWorkingSet();
  finish({ ok: false, status: 401 });
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("Conexão restabelecida"));
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("indisponível"));
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(grant.contentText);
});

test.each([401, 404].flatMap(status => [false, true].map(suspended => ({ status, suspended }))))(
  "a $status authorized after B's replacement still revokes it; suspended=$suspended", async ({ status, suspended }) => {
  const a = reader();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  let release!: () => void, serverAllows = true;
  const beforeAuthorization = new Promise<void>(resolve => { release = resolve; });
  // A is held before the server checks authority, rather than merely delaying an old denial.
  a.fetch.mockImplementationOnce(async () => {
    await beforeAuthorization;
    return { ok: serverAllows, status: serverAllows ? 200 : status };
  });
  a.unlock();
  await vi.waitFor(() => expect(a.fetch).toHaveBeenCalledTimes(1));
  if (suspended) vault.suspendOfflineWorkingSet();
  const newer = { ...grant, contentText: "SYNTHETIC COPY AUTHORIZED BEFORE REVOCATION", contentRevision: 2 };
  expect(await vault.saveOfflineScene(newer, vault.beginOfflineValidation(grant.scope), password)).toBe(true);
  expect((await vault.openOfflineScene(password)).scene).toEqual(newer);
  serverAllows = false; release();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("Conexão restabelecida"));
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  expect((await vault.openOfflineScene(password)).scene).toBeNull();
  a.unlock();
  await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("indisponível"));
  expect(a.article.hidden).toBe(true);
  expect(a.article.textContent).not.toContain(newer.contentText);
});

test("outbound reader telemetry contains no synthetic private values; a weakened reader is detected", async () => {
  const a = reader();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  a.unlock();
  await vi.waitFor(() => expect(a.article.hidden).toBe(false));
  expect(a.fetch).toHaveBeenCalledWith("/api/auth/me", expect.objectContaining({ cache: "no-store" }));
  const captured = JSON.stringify({ requests: a.fetch.mock.calls, console: Object.values(a.consoleOutput).map(fn => fn.mock.calls) });
  for (const value of [grant.contentText, grant.title, password, grant.scope]) expect(captured).not.toContain(value);
  const weakened = reader(true); weakened.unlock();
  await vi.waitFor(() => expect(weakened.article.hidden).toBe(false));
  expect(JSON.stringify(weakened.fetch.mock.calls)).toContain(grant.contentText);
});

// The vault notifies the document's own window; the simulated reader listens on a separate target.
function forwardVaultNotices(target: EventTarget) {
  const forward = () => target.dispatchEvent(new Event(vault.OFFLINE_CHANGED));
  window.addEventListener(vault.OFFLINE_CHANGED, forward);
  return () => window.removeEventListener(vault.OFFLINE_CHANGED, forward);
}

test.each(["while reading", "on unlock, known by the document", "on unlock, known by the worker"])(
  "the cleanup that follows expiry does not replace its reason: %s", async moment => {
  const a = reader(), stop = forwardVaultNotices(a.win);
  try {
    if (moment === "while reading") {
      a.unlock();
      await vi.waitFor(() => expect(a.article.hidden).toBe(false));
    }
    if (moment === "on unlock, known by the document") offlineRuntime();
    vi.spyOn(Date, "now").mockReturnValue(start + duration);
    if (moment === "while reading") a.win.dispatchEvent(new Event("focus")); else a.unlock();
    await vi.waitFor(() => expect(localStorage.getItem("iwrite.offline.v2")).toBeNull());
    await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toContain("expirada"));
    expect(a.article.hidden).toBe(true);
    expect(a.article.textContent).not.toContain(grant.contentText);
  } finally { stop(); }
});

test("an invalidation notice hides an open scene and cannot let an unlock in flight through", async () => {
  const a = reader(), stop = forwardVaultNotices(a.win);
  try {
    a.unlock();
    await vi.waitFor(() => expect(a.article.hidden).toBe(false));
    vault.suspendOfflineWorkingSet();
    expect(a.article.hidden).toBe(true);
    expect(a.article.textContent).not.toContain(grant.contentText);
    expect(a.doc.querySelector("#status")!.textContent).toContain("invalidada");
    const runtime = offlineRuntime(), reply = runtime.holdClockReply();
    a.unlock();
    await reply.reached;
    vault.suspendOfflineWorkingSet();
    reply.release();
    await vi.waitFor(() => expect(a.doc.querySelector("#status")!.textContent).toMatch(/expirada|indisponível/));
    expect(a.article.hidden).toBe(true);
    expect(a.article.textContent).not.toContain(grant.contentText);
  } finally { stop(); }
});
