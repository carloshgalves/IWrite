import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { localPassword, manuscriptCanary } from "./offline-fixture";

export type OwnerScene = { bookId: string; sceneId: string };

export async function loginOwner(page: Page, author: "A" | "B") {
  const password = process.env[`IWRITE_DEMO_AUTOR_${author}_PASSWORD`];
  expect(Boolean(password), `Fixture password for author ${author} must be configured on the isolated test host`).toBe(true);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(`autor-${author.toLowerCase()}@iwrite.local`);
  await page.getByLabel("Senha", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/library/, { timeout: 20_000 });
}

export async function ownerMutation(page: Page, path: string, method: "POST" | "DELETE", data?: unknown) {
  await page.request.get("/api/auth/csrf");
  const token = (await page.context().cookies()).find(cookie => cookie.name === "XSRF-TOKEN")?.value;
  return page.request.fetch(path, { method, data, headers: { "X-XSRF-TOKEN": token ?? "" } });
}

export async function withOwnerScene(page: Page, run: (scene: OwnerScene) => Promise<void>, author: "A" | "B" = "A", content = manuscriptCanary) {
  await loginOwner(page, author);
  let bookId: string | undefined;
  async function create(path: string, data: unknown): Promise<{ id: string }> {
    const response = await ownerMutation(page, path, "POST", data);
    expect(response.status(), "Synthetic fixture creation must succeed").toBe(201);
    return response.json();
  }
  // Cleanup is registered before creating anything, and deletes only this run's Book.
  try {
    bookId = (await create("/api/books", { title: `Synthetic offline authority ${randomUUID()}` })).id;
    const section = await create(`/api/books/${bookId}/sections`, { title: "Synthetic section", type: "PART", sortOrder: 0 });
    const chapter = await create(`/api/sections/${section.id}/chapters`, { title: "Synthetic chapter", sortOrder: 0 });
    const scene = await create(`/api/chapters/${chapter.id}/scenes`, {
      title: "SYNTHETIC_PRIVATE_TITLE_304", status: "DRAFT", sortOrder: 0, contentText: content,
      contentJson: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: content }] }] }),
    });
    await run({ bookId, sceneId: scene.id });
  } finally {
    await page.context().setOffline(false);
    if (bookId) {
      // Reauthenticate only if the journey logged out or switched identities. Avoid consuming
      // a shared origin's real login budget when the owner is already authenticated.
      const email = `autor-${author.toLowerCase()}@iwrite.local`;
      const session = await page.request.get("/api/auth/me");
      const currentEmail = session.ok() ? (await session.json()).user?.email : null;
      if (currentEmail !== email) {
        await page.request.get("/api/auth/csrf");
        const login = await ownerMutation(page, "/api/auth/login", "POST", {
          email, password: process.env[`IWRITE_DEMO_AUTOR_${author}_PASSWORD`],
        });
        expect(login.status(), "Cleanup must reauthenticate the fixture owner").toBe(200);
      }
      const response = await ownerMutation(page, `/api/books/${bookId}`, "DELETE");
      expect([204, 404]).toContain(response.status());
    }
  }
}

export async function submitOwnerPreparation(page: Page) {
  await page.getByLabel(/Senha local \(mínimo/).fill(localPassword);
  await page.getByRole("button", { name: "Preparar cena para consulta offline", exact: true }).click();
}

export async function prepareOwnerScene(page: Page, scene: OwnerScene) {
  await page.goto(`/books/${scene.bookId}?sceneId=${scene.sceneId}`);
  await page.getByText("Preparar consulta offline desta cena", { exact: true }).click();
  const response = page.waitForResponse(response => response.url().endsWith(`/api/scenes/${scene.sceneId}/offline`));
  await submitOwnerPreparation(page);
  const grant = await response;
  expect(grant.status()).toBe(200);
  expect(grant.headers()["cache-control"]).toContain("no-store");
  const projection = await grant.json();
  expect(projection.sceneId).toBe(scene.sceneId);
  expect(projection.bookId).toBe(scene.bookId);
  expect(projection.capabilities).toEqual(["READ_MANUSCRIPT"]);
  await expect(page.getByRole("status").filter({ hasText: "Cena disponível offline" })).toBeVisible();
  return projection;
}
