import { expect, type Page } from "@playwright/test";

export const localPassword = "synthetic offline passphrase";
export const manuscriptCanary = "SYNTHETIC_OFFLINE_MANUSCRIPT_CANARY_304";
// Storage/reader boundary only: this synthetic projection does not prove backend authorization.
export async function prepareSyntheticScene(page: Page, scope = "synthetic-identity-workspace-a", text = manuscriptCanary) {
  await page.goto("/offline/index.html");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/offline-sw.js", { scope: "/", updateViaCache: "none" });
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const result = await page.evaluate(async ({ scope, text, password }) => {
    const path = "/offline/vault.js", vault = await import(path);
    vault.adoptOfflineScope(scope);
    const now = Date.now();
    const scene = { scope, sceneId: "synthetic-scene", bookId: "synthetic-book", title: "SYNTHETIC_PRIVATE_TITLE_304",
      contentText: text, contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() };
    return vault.saveOfflineScene(scene, vault.beginOfflineValidation(scope), password);
  }, { scope, text, password: localPassword });
  expect(result).toBe(true);
}
export async function unlock(page: Page, text = manuscriptCanary) {
  await page.getByLabel("Senha local da consulta offline").fill(localPassword);
  await page.getByRole("button", { name: "Desbloquear cena" }).click();
  await expect(page.locator("article#scene")).toContainText(text);
}
