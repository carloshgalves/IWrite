import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

test.setTimeout(90_000);
test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(async ({ page }) => {
  page.on("dialog", dialog => void dialog.accept());
  await login(page.request, "a");
});
test("pending typing survives disconnection and F5 and is recovered after the session returns", async ({ page, context }, testInfo) => {
  const { book, scene, url } = await seed(page);
  const editor = page.getByTestId("scene-content-editor");
  // Prevent confirmation while the editor is online. Offline consultation itself is read-only (#304).
  await page.route(`**/api/scenes/${scene.id}/content`, route => route.abort("failed"));
  await editor.fill("Synthetic offline draft survives refresh");
  await expect(page.getByText(/Há texto apenas neste dispositivo/)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline — edição");
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => undefined);
  await context.setOffline(false);
  await page.unrouteAll();
  // This slice intentionally does not cache an authenticated app shell or permit offline login.
  await page.goto(url);
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(editor).toContainText("Synthetic offline draft survives refresh");
  await page.getByRole("complementary", { name: "Recuperação de rascunho" }).screenshot({ path: testInfo.outputPath("recovered-draft.png") });
  await save(page, scene.id);
  await expect(editor).toContainText("Synthetic offline draft survives refresh");
  await expect.poll(async () => (await (await page.request.get(`/api/scenes/${scene.id}`)).json()).contentText)
    .toBe("Synthetic offline draft survives refresh");
  // Emergency backup downloads what the server confirmed, through the real export UI.
  await page.getByRole("button", { name: "Exportar manuscrito" }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar manuscrito" }).click();
  const path = await (await downloaded).path();
  expect(await readFile(path!, "utf8")).toContain("Synthetic offline draft survives refresh");
  expect(book.id).toBeTruthy();
});

test("a lost acknowledgement replays one operation after reload without another history version", async ({ page }) => {
  const { scene, url } = await seed(page);
  let committed = false;
  let original: unknown;
  await page.route(`**/api/scenes/${scene.id}/content`, async route => {
    original = route.request().postDataJSON();
    expect((await route.fetch()).ok()).toBeTruthy();
    committed = true;
    await route.abort("failed");
  });
  await page.getByTestId("scene-content-editor").fill("Synthetic lost acknowledgement");
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  await expect.poll(() => committed).toBe(true);
  await expect(page.getByText("Erro ao salvar").first()).toBeVisible();
  const before = await versions(page.request, scene.id);
  await page.unrouteAll();
  await page.goto(url);
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  const request = page.waitForRequest(r => r.url().endsWith(`/scenes/${scene.id}/content`) && r.method() === "PATCH");
  await save(page, scene.id);
  expect((await request).postDataJSON()).toEqual(original);
  expect(await versions(page.request, scene.id)).toEqual(before);
});

test("500 and a remote revision preserve both texts until an explicit conflict choice", async ({ page }, testInfo) => {
  const { scene, url } = await seed(page);
  await page.route(`**/api/scenes/${scene.id}/content`, route => route.fulfill({ status: 500, json: { error: "Synthetic unavailable" } }));
  await page.getByTestId("scene-content-editor").fill("Synthetic local conflict");
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  await expect(page.getByText("Erro ao salvar").first()).toBeVisible();
  const remote = "Synthetic remote conflict";
  await mutate(page.request, `/api/scenes/${scene.id}/content`, {
    contentText: remote, contentJson: doc(remote), source: "MANUAL_SAVE", expectedContentRevision: scene.contentRevision, operationId: randomUUID(),
  }, "PATCH");
  await page.unrouteAll(); await page.goto(url);
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await page.getByRole("button", { name: "Comparar versões" }).click();
  await expect(page.getByLabel("Seu rascunho")).toHaveValue("Synthetic local conflict");
  await expect(page.getByLabel("Texto no servidor")).toHaveValue(remote);
  await page.getByRole("complementary", { name: "Recuperação de rascunho" }).screenshot({ path: testInfo.outputPath("conflict-comparison.png") });
  expect((await (await page.request.get(`/api/scenes/${scene.id}`)).json()).contentText).toBe(remote);
  // Replaying the uncertain operation still respects the backend revision contract (409).
  const conflictResponse = page.waitForResponse(r => r.url().endsWith(`/scenes/${scene.id}/content`));
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  expect((await conflictResponse).status()).toBe(409);
  await page.getByRole("button", { name: "Usar rascunho sobre a revisão atual" }).click();
  await expect(page.getByText(/Existe uma revisão mais recente/)).toBeHidden();
  await save(page, scene.id);
  expect((await (await page.request.get(`/api/scenes/${scene.id}`)).json()).contentText).toBe("Synthetic local conflict");
});

test("account replacement cleans local manuscript and returning to A cannot resurrect it", async ({ page }) => {
  const { url } = await seed(page);
  await page.getByTestId("scene-content-editor").fill("Synthetic private draft of A");
  await login(page.request, "b");
  await page.goto(url);
  // A hidden editor can still mean session restoration is pending. Cleanup follows
  // the confirmed identity, so wait for B before checking its local storage.
  const account = page.getByLabel(/^Conta de Autor B no workspace /);
  await expect(account).toBeVisible();
  await account.click();
  await expect(page.getByText("Autor B", { exact: true })).toBeVisible();
  await expect(page.getByTestId("scene-content-editor")).toBeHidden();
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).toBeHidden();
  expect(await localDraftCount(page)).toBe(0);
  await login(page.request, "a"); await page.goto(url);
  await expect(page.getByTestId("scene-content-editor")).toBeVisible();
  await expect(page.getByTestId("scene-content-editor")).not.toContainText("Synthetic private draft of A");
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).toBeHidden();
});

test("an ended session keeps the draft for its owner and removes it when another account signs in", async ({ page }) => {
  await seed(page);
  await page.getByTestId("scene-content-editor").fill("Synthetic revoked draft");
  await mutate(page.request, "/api/auth/logout", undefined);
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await localDraftCount(page)).toBe(1);
  await expect(page.getByText("Synthetic revoked draft")).toBeHidden();
  await page.getByLabel("Email").fill("autor-b@iwrite.local");
  await page.getByLabel("Senha").fill(process.env.IWRITE_DEMO_AUTOR_B_PASSWORD!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByText("Synthetic revoked draft")).toBeHidden();
  await expect.poll(() => localDraftCount(page)).toBe(0);
});

test("text typed before the session ends is recovered and saved after signing in again", async ({ page }) => {
  const { scene, url } = await seed(page);
  const editor = page.getByTestId("scene-content-editor");
  await editor.fill("Synthetic text typed before expiry");
  await mutate(page.request, "/api/auth/logout", undefined);
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.reload();
  await page.getByLabel("Email").fill("autor-a@iwrite.local");
  await page.getByLabel("Senha").fill(process.env.IWRITE_DEMO_AUTOR_A_PASSWORD!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/library/);
  await page.goto(url);
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(editor).toContainText("Synthetic text typed before expiry");
  await save(page, scene.id);
  expect(await localDraftCount(page)).toBe(0);
});

test("leaving through Sair removes the draft from the device", async ({ page }) => {
  await seed(page);
  await page.getByTestId("scene-content-editor").fill("Synthetic draft before leaving");
  await expect.poll(() => localDraftCount(page)).toBe(1);
  await page.getByLabel(/^Conta de Autor A no workspace /).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await localDraftCount(page)).toBe(0);
});

test("two tabs retain separate pending copies of the same scene", async ({ page, context }) => {
  const { scene, url } = await seed(page);
  await context.route(`**/api/scenes/${scene.id}/content`, route => route.fulfill({ status: 500, json: { error: "Synthetic unavailable" } }));
  await page.getByTestId("scene-content-editor").fill("Synthetic first tab draft");
  const other = await context.newPage();
  other.on("dialog", dialog => void dialog.accept());
  await other.goto(url);
  // A new tab sees the first recoverable copy and must deliberately keep its own work separate.
  await other.getByRole("button", { name: "Recuperar rascunho" }).click();
  await other.getByTestId("scene-content-editor").fill("Synthetic second tab draft");
  // Recovering in a second tab must fork the copy, so the first tab's draft is not overwritten.
  expect(await localDraftCount(other)).toBe(2);
  await other.close(); await page.goto(url);
  await expect(page.getByLabel("Texto recuperável")).toHaveCount(2);
});

async function localDraftCount(page: Page) { return page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("iwrite.draft.v1:")).length); }
async function login(request: APIRequestContext, author: "a" | "b") {
  await request.get("/api/auth/csrf");
  await mutate(request, "/api/auth/login", { email: `autor-${author}@iwrite.local`, password: process.env[author === "a" ? "IWRITE_DEMO_AUTOR_A_PASSWORD" : "IWRITE_DEMO_AUTOR_B_PASSWORD"] });
}
async function mutate(request: APIRequestContext, path: string, data?: unknown, method: "POST" | "PATCH" = "POST") {
  const token = (await request.storageState()).cookies.find(c => c.name === "XSRF-TOKEN")?.value;
  const response = await request.fetch(path, { method, data, headers: { "X-XSRF-TOKEN": token ?? "" } });
  expect(response.ok(), `${method} ${path}: HTTP ${response.status()}`).toBeTruthy();
  return response.status() === 204 ? undefined : response.json();
}
function doc(text: string) { return JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] }); }
async function seed(page: Page) {
  const book = await mutate(page.request, "/api/books", { title: `Synthetic recovery ${randomUUID()}` });
  const section = await mutate(page.request, `/api/books/${book.id}/sections`, { title: "Synthetic section", type: "PART", sortOrder: 0 });
  const chapter = await mutate(page.request, `/api/sections/${section.id}/chapters`, { title: "Synthetic chapter", sortOrder: 0 });
  const scene = await mutate(page.request, `/api/chapters/${chapter.id}/scenes`, { title: "Synthetic scene", status: "DRAFT", sortOrder: 0, contentText: "", contentJson: doc("") });
  const url = `/books/${book.id}?sceneId=${scene.id}`;
  await page.goto(url);
  await expect(page.getByTestId("scene-content-editor")).toBeVisible();
  return { book, scene, url };
}
async function save(page: Page, sceneId: string) {
  const response = page.waitForResponse(r => r.url().endsWith(`/scenes/${sceneId}/content`) && r.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  expect((await response).ok()).toBeTruthy();
  await expect(page.getByRole("status", { name: "Estado do salvamento" })).toHaveText("Salvo");
}
async function versions(request: APIRequestContext, sceneId: string) {
  return (await (await request.get(`/api/scenes/${sceneId}/versions`)).json()).items.map((v: { id: string }) => v.id);
}
