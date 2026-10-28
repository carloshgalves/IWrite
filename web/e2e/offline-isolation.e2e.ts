import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { localPassword, manuscriptCanary, prepareSyntheticScene, unlock } from "./helpers/offline-fixture";

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });

test("backgrounding removes plaintext; resume after 72h cannot display it", async ({ page, context }) => {
  await prepareSyntheticScene(page);
  await context.setOffline(true);
  await page.clock.install();
  await unlock(page);
  const other = await context.newPage();
  await other.goto("/offline/index.html");
  await other.bringToFront();
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe("hidden");
  await expect(page.locator("article#scene")).toBeHidden();
  await expect(page.locator("article#scene")).not.toContainText(manuscriptCanary);
  await page.clock.fastForward(73 * 3600000);
  await page.bringToFront();
  await page.getByLabel("Senha local da consulta offline").fill(localPassword);
  await page.getByRole("button", { name: "Desbloquear cena" }).click();
  await expect(page.locator("article#scene")).toBeHidden();
  await expect(page.getByRole("status")).toContainText(/expirada|Continuidade/);
});

for (const reason of ["logout", "identity/workspace switch", "observed revocation"]) {
  test(`an open reader clears when another tab applies ${reason}`, async ({ page, context }) => {
    await prepareSyntheticScene(page);
    const other = await context.newPage();
    await other.goto("/offline/index.html");
    await context.setOffline(true);
    await page.bringToFront(); await unlock(page);
    // Apply the accepted authority outcome at the storage boundary, not a browser-invented grant.
    await other.evaluate(async reason => {
      const path = "/offline/vault.js", vault = await import(path);
      if (reason === "identity/workspace switch") vault.adoptOfflineScope("synthetic-identity-workspace-b");
      else vault.invalidateOfflineWorkingSet();
    }, reason);
    await expect(page.locator("article#scene")).toBeHidden();
    await expect(page.locator("article#scene")).not.toContainText(manuscriptCanary);
    await page.getByLabel("Senha local da consulta offline").fill(localPassword);
    await page.getByRole("button", { name: "Desbloquear cena" }).click();
    await expect(page.getByRole("status")).toContainText("indisponível");
  });
}

test("a delayed HTTP preparation after an identity/workspace change cannot repopulate storage", async ({ page, context }) => {
  await prepareSyntheticScene(page);
  let release!: () => void, arrived!: () => void;
  const received = new Promise<void>(resolve => { arrived = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/scenes/synthetic-scene/offline", async route => {
    arrived(); await held;
    const now = Date.now();
    await route.fulfill({ json: { scope: "synthetic-identity-workspace-a", sceneId: "synthetic-scene", bookId: "synthetic-book",
      title: "OLD_SYNTHETIC_TITLE", contentText: manuscriptCanary, contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() } });
  });
  const delayed = page.evaluate(async password => {
    const path = "/offline/vault.js", vault = await import(path);
    const token = vault.beginOfflineValidation("synthetic-identity-workspace-a");
    const scene = await (await fetch("/api/scenes/synthetic-scene/offline")).json();
    return vault.saveOfflineScene(scene, token, password);
  }, localPassword);
  try {
    await received;
    const other = await context.newPage();
    await prepareSyntheticScene(other, "synthetic-identity-workspace-b", "SYNTHETIC_NEW_IDENTITY_CANARY");
    const ciphertext = await other.evaluate(() => localStorage.getItem("iwrite.offline.v2"));
    release(); expect(await delayed).toBe(false);
    expect(await other.evaluate(() => localStorage.getItem("iwrite.offline.v2"))).toBe(ciphertext);
    await context.setOffline(true); await other.bringToFront();
    await unlock(other, "SYNTHETIC_NEW_IDENTITY_CANARY");
  } finally { release(); await delayed.catch(() => undefined); }
});

test("invalidation between A's generation check and storage write preserves B's newer ciphertext", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Deterministic interleaving requires the Chromium debugger.");
  await prepareSyntheticScene(page);
  const other = await context.newPage(); await other.goto("/offline/index.html");
  // Read B before A holds the commit mutex. Unlocking while A is paused would wait
  // for that same mutex and prevent this test from ever reaching Debugger.resume.
  const replacement = await other.evaluate(async password => {
    const path = "/offline/vault.js", vault = await import(path);
    return (await vault.openOfflineScene(password)).scene;
  }, localPassword);
  expect(replacement).toBeTruthy();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Debugger.enable");
  const lineNumber = readFileSync("public/offline/vault.js", "utf8").split("\n")
    .findIndex(line => line.includes("localStorage.setItem(RECORD"));
  expect(lineNumber).toBeGreaterThan(0);
  const breakpoint = await cdp.send("Debugger.setBreakpointByUrl", { urlRegex: "/offline/vault\\.js$", lineNumber });
  const paused = new Promise<void>(resolve => { cdp.once("Debugger.paused", () => resolve()); });
  const old = page.evaluate(async password => {
    const path = "/offline/vault.js", vault = await import(path);
    const current = await vault.openOfflineScene(password);
    return vault.saveOfflineScene(current.scene, vault.beginOfflineValidation(current.scene.scope), password);
  }, localPassword);
  try {
    await paused;
    // B invalidates synchronously, then its ciphertext commit must wait for A's lock to release.
    await other.evaluate(async ({ scene, password }) => {
      const path = "/offline/vault.js", vault = await import(path);
      vault.invalidateOfflineWorkingSet(); vault.adoptOfflineScope(scene.scope);
      const state = globalThis as typeof globalThis & { commit?: Promise<boolean>; settled?: boolean };
      state.commit = vault.saveOfflineScene({ ...scene, contentText: "SYNTHETIC_NEW_COPY_B" },
        vault.beginOfflineValidation(scene.scope), password).finally(() => { state.settled = true; });
    }, { scene: replacement, password: localPassword });
    await other.waitForFunction(async () => {
      const state = globalThis as typeof globalThis & { settled?: boolean };
      return state.settled || (await navigator.locks.query()).pending?.some(lock => lock.name === "iwrite-offline-commit");
    });
    await cdp.send("Debugger.removeBreakpoint", { breakpointId: breakpoint.breakpointId });
    await cdp.send("Debugger.resume");
    expect(await old).toBe(false);
    expect(await other.evaluate(() => (globalThis as typeof globalThis & { commit?: Promise<boolean> }).commit)).toBe(true);
    await context.setOffline(true); await other.bringToFront(); await unlock(other, "SYNTHETIC_NEW_COPY_B");
  } finally {
    await cdp.send("Debugger.disable"); await old.catch(() => undefined); await cdp.detach();
  }
});

test("reader telemetry collection detects a negative canary control and stays free of private content", async ({ page, context }) => {
  const outgoing: string[] = [], consoleOutput: string[] = [];
  context.on("request", request => outgoing.push(`${request.url()} ${request.postData() ?? ""}`));
  page.on("console", message => consoleOutput.push(message.text()));
  await prepareSyntheticScene(page);
  await page.route("**/api/telemetry-canary", route => route.fulfill({ status: 204 }));
  // Prove the collector is active before inspecting an otherwise silent reader.
  await page.evaluate(async canary => { await fetch("/api/telemetry-canary", { method: "POST", body: canary }); }, manuscriptCanary);
  expect(outgoing.some(value => value.includes(manuscriptCanary))).toBe(true);
  outgoing.length = 0; consoleOutput.length = 0;
  await context.setOffline(true); await page.reload({ waitUntil: "domcontentloaded" });
  await unlock(page);
  await page.getByRole("button", { name: "Bloquear", exact: true }).click();
  await unlock(page);
  for (const canary of [manuscriptCanary, "SYNTHETIC_PRIVATE_TITLE_304", localPassword]) {
    expect([...outgoing, ...consoleOutput].some(value => value.includes(canary))).toBe(false);
  }
  expect(outgoing.some(value => /umami|telemetry|analytics|otlp|traces|collect/i.test(value))).toBe(false);
});
