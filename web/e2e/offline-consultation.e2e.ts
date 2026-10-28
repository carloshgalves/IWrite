import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";

test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off" });
test.setTimeout(90_000);
test.beforeEach(async ({ request }) => {
  await request.get("/api/auth/csrf");
  const token = (await request.storageState()).cookies.find(cookie => cookie.name === "XSRF-TOKEN")?.value;
  const response = await request.post("/api/auth/login", {
    headers: { "X-XSRF-TOKEN": token ?? "" },
    data: { email: "autor-a@iwrite.local", password: process.env.IWRITE_DEMO_AUTOR_A_PASSWORD },
  });
  expect(response.status()).toBe(200);
});

test("a prepared scene stays readable on a disconnected page and disappears when its grant expires", async ({ page, context }) => {
  const book = await create(page.request, "/api/books", { title: `Synthetic offline ${randomUUID()}` });
  const section = await create(page.request, `/api/books/${book.id}/sections`, { title: "Synthetic section", type: "PART", sortOrder: 0 });
  const chapter = await create(page.request, `/api/sections/${section.id}/chapters`, { title: "Synthetic chapter", sortOrder: 0 });
  const scene = await create(page.request, `/api/chapters/${chapter.id}/scenes`, {
    title: "Synthetic offline scene", status: "DRAFT", sortOrder: 0,
    contentText: "SYNTHETIC OFFLINE READING CANARY", contentJson: '{"type":"doc"}',
  });
  await page.goto(`/books/${book.id}?sceneId=${scene.id}`);
  await page.getByRole("button", { name: "Disponibilizar esta cena para consulta offline" }).click();
  await expect(page.getByText(/Cena disponível para consulta offline/)).toBeVisible();
  await page.clock.install();
  await context.setOffline(true);
  await expect(page.getByRole("status")).toContainText("Offline — somente consulta");
  await expect(page.getByTestId("scene-content-editor")).toBeHidden();
  await expect(page.getByRole("button", { name: /Exportar|Salvar|Analisar/ })).toHaveCount(0);
  await page.getByRole("button", { name: /Synthetic offline scene/ }).click();
  await expect(page.getByRole("article")).toContainText("SYNTHETIC OFFLINE READING CANARY");
  await page.clock.fastForward(86400_000);
  await expect(page.getByRole("alert")).toContainText("Autorização offline expirada");
  await expect(page.getByRole("article")).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByTestId("scene-content-editor")).toBeVisible();
});

async function create(request: APIRequestContext, path: string, data: unknown) {
  const token = (await request.storageState()).cookies.find(cookie => cookie.name === "XSRF-TOKEN")?.value;
  const response = await request.post(path, { data, headers: { "X-XSRF-TOKEN": token ?? "" } });
  expect(response.ok(), `Synthetic setup: ${path}: HTTP ${response.status()}`).toBeTruthy();
  return response.json();
}
