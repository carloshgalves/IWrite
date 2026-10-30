import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { localPassword, manuscriptCanary, unlock } from "./helpers/offline-fixture";
import { ownerMutation, prepareOwnerScene, submitOwnerPreparation, withOwnerScene } from "./helpers/offline-owner-fixture";
import { recordOfflineEvidence } from "./helpers/offline-evidence";

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
test.setTimeout(120_000);
const sha = () => execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const digest = async (page: Page) => createHash("sha256").update(await page.evaluate(() => localStorage.getItem("iwrite.offline.v2") ?? "")).digest("hex");
function barrier() {
  let release!: () => void, arrive!: () => void;
  const reached = new Promise<void>(resolve => { arrive = resolve; });
  const pending = new Promise<void>(resolve => { release = resolve; });
  return { reached, pending, release, arrive };
}
async function unlockAttempt(page: Page) {
  await page.getByLabel("Senha local da consulta offline").fill(localPassword);
  await page.getByRole("button", { name: "Desbloquear cena" }).click();
}
async function noProtectedCache(page: Page) {
  const summary = await page.evaluate(async () => {
    const urls: string[] = [], bodies: string[] = [];
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) {
      urls.push(new URL(request.url).pathname);
      if (request.url.includes("/api/")) bodies.push(await (await (await caches.open(name)).match(request))!.text());
    }
    return { apiEntries: urls.filter(url => url.startsWith("/api/")).length, bodies };
  });
  expect(summary.apiEntries).toBe(0);
  expect(summary.bodies.length).toBe(0);
}

for (const late of ["authorized scene 200", "session denial 401"] as const) {
  test(`two real tabs preserve new Owner B against delayed A ${late}`, async ({ page, context }) => {
    const held = barrier(), evidence: Record<string, unknown> = { sha: sha(), late, syntheticResponses: false };
    await withOwnerScene(page, async a => {
      await prepareOwnerScene(page, a);
      const other = await context.newPage();
      try {
        await other.goto("/library");
        if (late === "authorized scene 200") {
          await page.route(`**/api/scenes/${a.sceneId}/offline`, async route => {
            const response = await route.fetch();
            expect(response.status()).toBe(200);
            evidence.delayedStatus = response.status(); held.arrive(); await held.pending;
            await route.fulfill({ response });
          });
          await submitOwnerPreparation(page); await held.reached;
        } else {
          await page.goto("/offline/index.html");
        }
        // This is an identity change, explicitly not a membership-revocation proof.
        expect((await ownerMutation(other, "/api/auth/logout", "POST")).status()).toBe(204);
        if (late === "session denial 401") {
          await page.route("**/api/auth/me", async route => {
            const response = await route.fetch(); expect(response.status()).toBe(401);
            evidence.delayedStatus = response.status(); held.arrive(); await held.pending;
            await route.fulfill({ response });
          }, { times: 1 });
          await page.bringToFront(); await unlockAttempt(page); await held.reached;
        }
        await withOwnerScene(other, async b => {
          const grantB = await prepareOwnerScene(other, b);
          expect(b.sceneId).not.toBe(a.sceneId);
          const before = await digest(other); evidence.bBefore = before;
          const delivered = page.waitForResponse(response => late === "authorized scene 200"
            ? response.url().endsWith(`/api/scenes/${a.sceneId}/offline`) && response.status() === 200
            : response.url().endsWith("/api/auth/me") && response.status() === 401);
          held.release();
          expect((await delivered).status()).toBe(late === "authorized scene 200" ? 200 : 401);
          // Reconciliation unmounts A's preparation form. Its toast is no longer
          // observable; the protected B ciphertext and reader are the contract.
          if (late === "session denial 401") await expect(page.getByRole("status")).toContainText(/Conexão restabelecida|Consulta invalidada|Consulta alterada/);
          expect(await digest(other)).toBe(before);
          evidence.bAfter = await digest(other); evidence.expiresAtB = grantB.expiresAt;
          await context.setOffline(true); await other.goto("/offline/index.html"); await other.bringToFront();
          await unlock(other, `${manuscriptCanary}_B`);
          await noProtectedCache(other);
        }, "B", `${manuscriptCanary}_B`);
      } finally { held.release(); await page.unrouteAll({ behavior: "wait" }); await other.close(); }
    });
    await recordOfflineEvidence("real-two-tab-barrier", evidence);
  });
}

test("an observed backend session denial prevents a held real 200 from repopulating ciphertext", async ({ page, context }) => {
  const held = barrier();
  await withOwnerScene(page, async scene => {
    await prepareOwnerScene(page, scene);
    const reader = await context.newPage();
    await reader.goto("/offline/index.html");
    await page.route(`**/api/scenes/${scene.sceneId}/offline`, async route => {
      const response = await route.fetch(); expect(response.status()).toBe(200);
      held.arrive(); await held.pending; await route.fulfill({ response });
    });
    try {
      await page.bringToFront(); await submitOwnerPreparation(page); await held.reached;
      expect((await ownerMutation(reader, "/api/auth/logout", "POST")).status()).toBe(204);
      await reader.bringToFront();
      const denied = reader.waitForResponse(r => r.url().endsWith("/api/auth/me") && r.status() === 401);
      await unlockAttempt(reader); await denied;
      await expect(reader.getByRole("status")).toContainText(/Conexão restabelecida|Consulta invalidada|Consulta alterada/);
      await expect.poll(() => reader.evaluate(() => localStorage.getItem("iwrite.offline.v2") === null)).toBe(true);
      const delivered = page.waitForResponse(response => response.url().endsWith(`/api/scenes/${scene.sceneId}/offline`) && response.status() === 200);
      held.release();
      expect((await delivered).status()).toBe(200);
      expect(await reader.evaluate(() => localStorage.getItem("iwrite.offline.v2"))).toBeNull();
      await context.setOffline(true); await reader.reload({ waitUntil: "domcontentloaded" });
      await unlockAttempt(reader);
      await expect(reader.locator("article#scene")).toBeHidden();
      await expect(reader.locator("article#scene")).not.toContainText(manuscriptCanary);
      await noProtectedCache(reader);
      await recordOfflineEvidence("observed-denial-no-repopulation", { sha: sha(), backendStatus: 401,
        delayedStatus: 200, ciphertextAbsent: true, plaintextHidden: true, protectedApiCacheEntries: 0 });
    } finally { held.release(); await page.unrouteAll({ behavior: "wait" }); await reader.close(); }
  });
});
