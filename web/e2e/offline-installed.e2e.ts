import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test } from "@playwright/test";
import { localPassword, prepareSyntheticScene } from "./helpers/offline-fixture";

// Opt-in host verification: requires a full Chrome with PWA support and a display.
// MatchMedia emulation and manifest inspection alone are not installation evidence.
test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
test("installed standalone shell launches with no network and fails closed after worker continuity is lost", async ({ baseURL }) => {
  test.skip(process.env.IWRITE_PWA_INSTALL_E2E !== "1", "NOT_RUN: actual PWA installation requires an authorized Chrome host; no standalone emulation.");
  test.setTimeout(90_000);
  expect(baseURL).toBeTruthy();
  const manifestId = new URL("/offline/", baseURL).href;
  const profile = await mkdtemp(join(tmpdir(), "iwrite-304-pwa-"));
  let context: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined;
  let installed = false;
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.E2E_BROWSER_CHANNEL ?? "chrome", headless: false, baseURL,
      serviceWorkers: "allow",
    });
    const page = context.pages()[0] ?? await context.newPage();
    const cdp = await context.newCDPSession(page);
    await prepareSyntheticScene(page);
    try {
      await cdp.send("PWA.install", { manifestId, installUrlOrBundleUrl: new URL("/offline/index.html", baseURL).href });
      installed = true;
      await cdp.send("ServiceWorker.enable");
      await cdp.send("ServiceWorker.stopAllWorkers");
      await context.setOffline(true);
      const launched = context.waitForEvent("page");
      await cdp.send("PWA.launch", { manifestId });
      const app = await launched;
      await expect(app.getByRole("heading", { name: "Consulta offline", exact: true })).toBeVisible();
      expect(await app.evaluate(() => matchMedia("(display-mode: standalone)").matches)).toBe(true);
      await app.getByLabel("Senha local da consulta offline").fill(localPassword);
      await app.getByRole("button", { name: "Desbloquear cena" }).click();
      await expect(app.getByRole("status")).toContainText("Continuidade do relógio indisponível");
      await expect(app.locator("article#scene")).toBeHidden();
    } finally {
      if (installed) await cdp.send("PWA.uninstall", { manifestId });
      await cdp.detach();
    }
  } finally {
    try { await context?.close(); }
    finally { await rm(profile, { recursive: true, force: true }); }
  }
});
