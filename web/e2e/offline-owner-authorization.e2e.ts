import { expect, test } from "@playwright/test";
import { localPassword, manuscriptCanary, unlock } from "./helpers/offline-fixture";
import { loginOwner, ownerMutation, prepareOwnerScene, submitOwnerPreparation, withOwnerScene } from "./helpers/offline-owner-fixture";

// Run only on a fresh, isolated authorized backend with this worktree's frontend.
// These journeys consume real session and authorization responses; no storage grants.
test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
test.setTimeout(90_000);

test("a backend-prepared Owner lease remains readable after worker stop and a truly disconnected reload", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Stopping only the worker requires Chromium CDP.");
  test.info().annotations.push({ type: "product-decision", description: "#304 Option B: Owner reading survives worker restart within the original lease." });
  await withOwnerScene(page, async scene => {
    await prepareOwnerScene(page, scene);
    const cdp = await context.newCDPSession(page);
    try {
      await context.setOffline(true);
      await cdp.send("ServiceWorker.enable");
      await cdp.send("ServiceWorker.stopAllWorkers");
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Consulta offline", exact: true })).toBeVisible();
      // The acceptance criterion is successful reading, not a successful installation or denial.
      await unlock(page);
    } finally { await cdp.detach(); }
  });
});

for (const boundary of ["73h expiry", "observable rollback"] as const) {
  test(`a restarted Owner reader denies ${boundary} and clock restoration cannot recover access`, async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Stopping only the worker requires Chromium CDP.");
    await withOwnerScene(page, async scene => {
      const grant = await prepareOwnerScene(page, scene);
      const validatedAt = Date.parse(grant.validatedAt);
      const cdp = await context.newCDPSession(page);
      try {
        await context.setOffline(true);
        await cdp.send("ServiceWorker.enable");
        if (boundary === "observable rollback") {
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.clock.install({ time: validatedAt + 3 * 3600000 });
          await unlock(page); // Persist a high-water reading before restarting.
        }
        await cdp.send("ServiceWorker.stopAllWorkers");
        await page.reload({ waitUntil: "domcontentloaded" });
        if (boundary === "73h expiry") await page.clock.install({ time: validatedAt + 73 * 3600000 });
        else await page.clock.setSystemTime(validatedAt + 2 * 3600000);
        await page.getByLabel("Senha local da consulta offline").fill(localPassword);
        await page.getByRole("button", { name: "Desbloquear cena" }).click();
        await expect(page.getByRole("status")).toContainText("expirada");
        await expect(page.locator("article#scene")).toBeHidden();
        await page.clock.setSystemTime(validatedAt + 4 * 3600000);
        await cdp.send("ServiceWorker.stopAllWorkers");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByLabel("Senha local da consulta offline").fill(localPassword);
        await page.getByRole("button", { name: "Desbloquear cena" }).click();
        await expect(page.getByRole("status")).toContainText("indisponível");
        await expect(page.locator("article#scene")).toBeHidden();
        await expect(page.locator("article#scene")).not.toContainText(manuscriptCanary);
      } finally { await cdp.detach(); }
    });
  });
}

test("real session revocation followed by 401 cannot be lost to another tab's suspension", async ({ page, context }) => {
  await withOwnerScene(page, async scene => {
    await prepareOwnerScene(page, scene);
    await page.goto("/offline/index.html");
    expect(await page.evaluate(() => localStorage.getItem("iwrite.offline.v2") !== null)).toBe(true);
    const other = await context.newPage();
    await other.goto("/offline/index.html");
    const logout = await ownerMutation(page, "/api/auth/logout", "POST");
    expect(logout.status()).toBe(204);
    let arrived!: () => void, release!: () => void;
    const received = new Promise<void>(resolve => { arrived = resolve; });
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/auth/me", async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(401);
      arrived(); await held; await route.fulfill({ response });
    });
    try {
      await page.getByLabel("Senha local da consulta offline").fill(localPassword);
      await page.getByRole("button", { name: "Desbloquear cena" }).click();
      await received;
      await other.evaluate(async () => {
        const path = "/offline/vault.js", vault = await import(path);
        vault.suspendOfflineWorkingSet();
      });
      release();
      // The 401 first announces reconnection; its asynchronous locked deletion can then
      // announce invalidation. Wait for that security effect instead of the transient text.
      await expect.poll(() => page.evaluate(() => localStorage.getItem("iwrite.offline.v2") === null)).toBe(true);
      await expect(page.getByRole("status")).toHaveText("Consulta invalidada. Revalide online.");
      await expect(page.locator("article#scene")).toBeHidden();
      await context.setOffline(true);
      await page.getByLabel("Senha local da consulta offline").fill(localPassword);
      await page.getByRole("button", { name: "Desbloquear cena" }).click();
      await expect(page.getByRole("status")).toContainText("indisponível");
      await expect(page.locator("article#scene")).not.toContainText(manuscriptCanary);
    } finally { release(); await page.unrouteAll({ behavior: "wait" }); await other.close(); }
  });
});

for (const revocation of ["session", "scene"] as const) {
  test(`a real ${revocation} denial checked after B's completed preparation prevents offline reopening`, async ({ page, context }) => {
    await withOwnerScene(page, async scene => {
      await prepareOwnerScene(page, scene);
      const other = await context.newPage();
      let arrived!: () => void, release!: () => void;
      const received = new Promise<void>(resolve => { arrived = resolve; });
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route(`**/api/scenes/${scene.sceneId}/offline`, async route => {
        // Hold A before the backend authorization check. B's response is therefore
        // genuinely authorized before the revocation that A is about to observe.
        arrived(); await held;
        const response = await route.fetch();
        expect(response.status()).toBe(revocation === "session" ? 401 : 404);
        await route.fulfill({ response });
      });
      try {
        await submitOwnerPreparation(page);
        await received;
        await prepareOwnerScene(other, scene);
        expect((await ownerMutation(other, revocation === "session" ? "/api/auth/logout" : `/api/scenes/${scene.sceneId}`,
          revocation === "session" ? "POST" : "DELETE")).status()).toBe(204);
        release();
        // Losing the session leaves the book for the login screen, taking the form's message with it.
        if (revocation === "session") await expect(page).toHaveURL(/\/login/);
        else await expect(page.getByRole("status").filter({ hasText: "Não foi possível validar" })).toBeVisible();
        await context.setOffline(true);
        if (revocation === "session") await page.goto("/offline/index.html");
        else await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByLabel("Senha local da consulta offline").fill(localPassword);
        await page.getByRole("button", { name: "Desbloquear cena" }).click();
        await expect(page.getByRole("status")).toContainText("indisponível");
        await expect(page.locator("article#scene")).toBeHidden();
        await expect(page.locator("article#scene")).not.toContainText(manuscriptCanary);
      } finally { release(); await page.unrouteAll({ behavior: "wait" }); await other.close(); }
    });
  });
}

test("a real preparation 404 after resource removal survives a concurrent suspension", async ({ page, context }) => {
  await withOwnerScene(page, async scene => {
    await prepareOwnerScene(page, scene);
    const other = await context.newPage();
    await other.goto("/offline/index.html");
    expect((await ownerMutation(page, `/api/scenes/${scene.sceneId}`, "DELETE")).status()).toBe(204);
    let arrived!: () => void, release!: () => void;
    const received = new Promise<void>(resolve => { arrived = resolve; });
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(`**/api/scenes/${scene.sceneId}/offline`, async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(404);
      arrived(); await held; await route.fulfill({ response });
    });
    try {
      await page.bringToFront();
      await submitOwnerPreparation(page);
      await received;
      await other.evaluate(async () => {
        const path = "/offline/vault.js", vault = await import(path);
        vault.suspendOfflineWorkingSet();
      });
      release();
      await expect(page.getByRole("status").filter({ hasText: "Não foi possível validar" })).toBeVisible();
      await context.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByLabel("Senha local da consulta offline").fill(localPassword);
      await page.getByRole("button", { name: "Desbloquear cena" }).click();
      await expect(page.getByRole("status")).toContainText("indisponível");
      await expect(page.locator("article#scene")).toBeHidden();
    } finally { release(); await page.unrouteAll({ behavior: "wait" }); await other.close(); }
  });
});

test("a real login in a second tab replaces identity and personal workspace and denies the prior Owner copy", async ({ page, context }) => {
  await withOwnerScene(page, async scene => {
    const other = await context.newPage();
    try {
      await other.goto("/library");
      await expect(other.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
      await page.bringToFront();
      const previous = await prepareOwnerScene(page, scene);
      await page.goto("/offline/index.html");
      await other.getByRole("button", { name: "Sair", exact: true }).click();
      await expect(other).toHaveURL(/\/login/);
      await loginOwner(other, "B");
      const session = await (await other.request.get("/api/auth/me")).json();
      expect(session.draftScope === previous.scope).toBe(false);
      expect((await other.request.get(`/api/scenes/${scene.sceneId}/offline`)).status()).toBe(404);
      await context.setOffline(true);
      await page.bringToFront();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByLabel("Senha local da consulta offline").fill(localPassword);
      await page.getByRole("button", { name: "Desbloquear cena" }).click();
      await expect(page.getByRole("status")).toContainText("indisponível");
      await expect(page.locator("article#scene")).toBeHidden();
    } finally { await other.close(); }
  });
});
