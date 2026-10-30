import { mkdtemp, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test, type BrowserContext } from "@playwright/test";
import { localPassword, unlock } from "./helpers/offline-fixture";
import { loginOwner, prepareOwnerScene, withOwnerScene } from "./helpers/offline-owner-fixture";

// Explicit host gate. A missing graphical Chrome is VALIDATION_BLOCKED_HOST,
// never a successful manifest check or a synthetic local authorization.
test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
for (const boundary of ["within original lease", "exactly 72h", "73h", "observable rollback"] as const) {
  test(`installed Owner PWA survives full browser exit: ${boundary}`, async ({ page: fixture, baseURL }) => {
    test.skip(process.env.IWRITE_PWA_INSTALL_E2E !== "1", "VALIDATION_BLOCKED_HOST: opt-in graphical Chrome installation and process relaunch required.");
    test.setTimeout(150_000);
    expect(baseURL).toBeTruthy();
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    const manifestId = new URL("/offline/", baseURL).href;
    const profile = await mkdtemp(join(tmpdir(), "iwrite-304-pwa-"));
    const evidence: Record<string, unknown> = { sha, boundary, clockControl: "document wall time; no storage restoration or artificial grants" };
    let context: BrowserContext | undefined;
    const launch = () => chromium.launchPersistentContext(profile, {
      ...(process.env.IWRITE_TEST_CHROME_EXECUTABLE ? { executablePath: process.env.IWRITE_TEST_CHROME_EXECUTABLE } : { channel: "chrome" }),
      headless: false, baseURL, serviceWorkers: "allow",
      args: ["--no-first-run", "--no-default-browser-check"],
      env: { ...process.env, XDG_DATA_HOME: join(profile, "xdg-data"),
        XDG_CONFIG_HOME: join(profile, "xdg-config"), XDG_CACHE_HOME: join(profile, "xdg-cache") },
    });
    const ciphertextHash = async (page: import("@playwright/test").Page) => createHash("sha256").update(
      await page.evaluate(() => localStorage.getItem("iwrite.offline.v2") ?? "")).digest("hex");
    try {
      await withOwnerScene(fixture, async scene => {
        context = await launch();
        const preparing = context.pages()[0] ?? await context.newPage();
        await loginOwner(preparing, "A");
        const grant = await prepareOwnerScene(preparing, scene);
        evidence.validatedAt = grant.validatedAt; evidence.expiresAt = grant.expiresAt;
        const originalHash = await ciphertextHash(preparing);
        evidence.ciphertextBefore = originalHash;
        const cdp = await context.newCDPSession(preparing);
        await cdp.send("PWA.install", { manifestId, installUrlOrBundleUrl: new URL("/offline/index.html", baseURL).href });
        evidence.install = "PWA.install acknowledged by real Chrome";
        const browserSession = await context.browser()!.newBrowserCDPSession();
        const processes = await browserSession.send("SystemInfo.getProcessInfo");
        const browserPid = processes.processInfo.find(p => p.type === "browser")?.id;
        expect(browserPid).toBeTruthy();
        evidence.closedBrowserPid = browserPid;
        await context.close(); context = undefined;
        // This verifies process death, not just ServiceWorker.stopAllWorkers.
        await expect.poll(() => {
          try { process.kill(browserPid!, 0); return false; }
          catch (error) { if ((error as NodeJS.ErrnoException).code === "ESRCH") return true; throw error; }
        }).toBe(true);
        evidence.fullProcessExit = true;
        context = await launch();
        // launchPersistentContext opens about:blank, not a restored IWrite page.
        // Go offline before PWA.launch or any app navigation on this process.
        expect(context.pages().every(p => p.url() === "about:blank")).toBe(true);
        await context.setOffline(true);
        let authorizedResponses = 0;
        context.on("response", response => { if (new URL(response.url()).pathname.startsWith("/api/") && response.ok()) authorizedResponses++; });
        const launcher = context.pages()[0] ?? await context.newPage();
        const relaunch = await context.newCDPSession(launcher);
        const opened = context.waitForEvent("page");
        await relaunch.send("PWA.launch", { manifestId });
        const app = await opened;
        await expect(app.getByRole("heading", { name: "Consulta offline", exact: true })).toBeVisible();
        expect(await app.evaluate(() => matchMedia("(display-mode: standalone)").matches)).toBe(true);
        expect(await app.evaluate(() => navigator.onLine)).toBe(false);
        const validated = Date.parse(grant.validatedAt);
        await app.clock.install({ time: validated + (boundary === "exactly 72h" ? 72 : boundary === "73h" ? 73 : 1) * 3600000 });
        if (boundary === "within original lease" || boundary === "observable rollback") {
          await unlock(app);
          expect(await ciphertextHash(app)).toBe(originalHash);
          const originalStatus = await app.getByRole("status").textContent();
          evidence.originalDeadlineStatus = originalStatus;
          if (boundary === "observable rollback") {
            await app.clock.setSystemTime(validated + 30 * 60000);
          } else {
            await app.getByRole("button", { name: "Bloquear", exact: true }).click();
            await unlock(app);
            expect(await app.getByRole("status").textContent()).toBe(originalStatus);
            await app.clock.setSystemTime(validated + 72 * 3600000);
          }
          await app.clock.runFor(15001);
        } else {
          await app.getByLabel("Senha local da consulta offline").fill(localPassword);
          await app.getByRole("button", { name: "Desbloquear cena" }).click();
        }
        await expect(app.getByRole("status")).toContainText("expirada");
        await expect(app.locator("article#scene")).toBeHidden();
        evidence.successfulApiResponsesAfterRelaunch = authorizedResponses;
        expect(authorizedResponses).toBe(0);
        await relaunch.send("PWA.uninstall", { manifestId });
      });
    } finally {
      try { await context?.close(); }
      finally {
        await rm(profile, { recursive: true, force: true });
        await test.info().attach("installed-owner-process-evidence", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
      }
    }
  });
}
