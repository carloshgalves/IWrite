import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

// Synthetic content only. Never record credentials/manuscripts in browser artifacts.
test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });
test.setTimeout(90_000);
test.beforeEach(async ({ page }) => {
  // The test creates resources with page.request, which shares the browser
  // context's cookies. The standalone Playwright `request` fixture has an
  // independent cookie jar, so logging into it leaves page.request anonymous.
  const request = page.request;
  await request.get("/api/auth/csrf");
  const token = (await request.storageState()).cookies.find(cookie => cookie.name === "XSRF-TOKEN")?.value;
  expect(token, "A session CSRF cookie must be issued before login").toBeTruthy();
  const response = await request.post("/api/auth/login", {
    headers: { "X-XSRF-TOKEN": token ?? "" },
    data: { email: "autor-a@iwrite.local", password: process.env.IWRITE_DEMO_AUTOR_A_PASSWORD },
  });
  expect(response.status(), "Demo author login in the browser context must succeed").toBe(200);
});

test("Owner can truly reload without network, unlock one scene, and lose access at 72h", async ({ page, context }) => {
  // Keep real browser time throughout online authentication and the storage
  // checkpoint. Inject the Playwright clock AFTER the offline document has
  // loaded but BEFORE unlocking: display() creates its expiry timer only
  // after the unlock succeeds. Installing at test start altered the clock
  // used by the online preparation and made even unlocking fail.
  const password = "synthetic offline passphrase";
  const book = await create(page.request, "/api/books", { title: `Synthetic offline ${randomUUID()}` });
  try {
    const section = await create(page.request, `/api/books/${book.id}/sections`, { title: "Synthetic section", type: "PART", sortOrder: 0 });
    const chapter = await create(page.request, `/api/sections/${section.id}/chapters`, { title: "Synthetic chapter", sortOrder: 0 });
    const scene = await create(page.request, `/api/chapters/${chapter.id}/scenes`, {
      title: "Synthetic offline scene", status: "DRAFT", sortOrder: 0,
      contentText: "SYNTHETIC OFFLINE READING CANARY",
      contentJson: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "SYNTHETIC OFFLINE READING CANARY" }] }],
      }),
    });
    await page.goto(`/books/${book.id}?sceneId=${scene.id}`);
    await page.getByText("Preparar consulta offline desta cena", { exact: true }).click();
    await page.getByLabel(/Senha local/).fill(password);
    await page.getByRole("button", { name: "Preparar cena para consulta offline", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Cena disponível offline" })).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("SYNTHETIC OFFLINE READING CANARY");
    await context.setOffline(true);
    // No catch: this must be a successful document navigation using the installed shell.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Consulta offline", exact: true })).toBeVisible();
    // The reader has loaded, but no offline scene has been opened yet, so
    // there is no active expiry timer. Control all timers created by display().
    await page.clock.install();
    await page.getByLabel("Senha local da consulta offline").fill(password);
    await page.getByRole("button", { name: "Desbloquear cena" }).click();
    // Check the actual status before looking for a hidden article: on failure
    // this distinguishes an expired/invalidated record from a rendering issue.
    await expect(page.getByRole("status")).toContainText("Offline — somente consulta");
    await expect(page.locator("article#scene")).toContainText("SYNTHETIC OFFLINE READING CANARY");
    await expect(page.getByRole("button", { name: /Exportar|Salvar|Analisar/ })).toHaveCount(0);
    // Advance to a safe point inside the lease first, then past the true
    // boundary. The server validates a few seconds after clock.install(), so
    // never assume exact equality of browser and server instants here; unit
    // tests cover the millisecond-exact 72h boundary.
    await page.clock.fastForward(71 * 60 * 60 * 1000);
    await expect(page.getByRole("article")).toContainText("SYNTHETIC OFFLINE READING CANARY");
    await expect(page.getByRole("status")).toContainText("Válida até");
    await page.clock.fastForward(2 * 60 * 60 * 1000);
    await expect(page.getByRole("status")).toContainText("expirada");
    await expect(page.getByRole("article")).toBeHidden();
    const cached = await page.evaluate(async () => {
      const keys = await caches.keys();
      return (await Promise.all(keys.filter(key => key.startsWith("iwrite-offline-shell-")).map(async key =>
        (await (await caches.open(key)).keys()).map(request => new URL(request.url).pathname)))).flat();
    });
    expect(cached.length).toBeGreaterThan(0);
    expect(cached.every(path => path.startsWith("/offline/"))).toBe(true);
  } finally {
    await context.setOffline(false);
    const token = (await page.request.storageState()).cookies.find(cookie => cookie.name === "XSRF-TOKEN")?.value;
    await page.request.delete(`/api/books/${book.id}`, { headers: { "X-XSRF-TOKEN": token ?? "" } });
  }
});
async function create(request: APIRequestContext, path: string, data: unknown) {
  const token = (await request.storageState()).cookies.find(cookie => cookie.name === "XSRF-TOKEN")?.value;
  const response = await request.post(path, { data, headers: { "X-XSRF-TOKEN": token ?? "" } });
  expect(response.ok(), `POST ${path} returned HTTP ${response.status()} ${response.statusText()}`).toBeTruthy();
  return response.json();
}
