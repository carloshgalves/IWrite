import { expect, test, type Route } from "@playwright/test";

/**
 * Covers #275: personal private-beta invitation end to end. Runs with no shared storage state — every
 * other spec reuses one JSESSIONID minted once by the setup project (Autor A), and this spec
 * creates and authenticates as a brand-new account, so sharing that cookie jar would mix identities.
 * Each fresh test stack provisions one synthetic invitation per Playwright attempt.
 */
test.use({ storageState: { cookies: [], origins: [] }, trace: "off", video: "off", screenshot: "off" });

test("registers, restores the session on reload, and only the new account's own book ever appears", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Synthetic, one-use grants provisioned by tools/seed-beta-e2e.sql on a fresh test database.
  const email = `beta-e2e-${testInfo.retry}@iwrite.local`;
  const invitationToken = String(testInfo.retry).repeat(43);
  const displayName = `Autora E2E ${suffix}`;
  const password = "senha-e2e-valida-1";
  const bookTitle = `Primeiro livro ${suffix}`;

  await page.goto("/login");
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/register/);

  await page.getByLabel("Nome de exibição").fill(displayName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Código do convite (se recebido)").fill(invitationToken);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByLabel("Confirme a senha").fill(password);
  const registered = page.waitForResponse(response => response.url().endsWith("/api/auth/register"));
  await page.getByRole("button", { name: "Criar conta" }).click();
  const { draftScope } = await (await registered).json();
  expect(draftScope).toMatch(/^[a-f0-9]{64}$/);

  await expect(page).toHaveURL(/\/library/);
  // The freshly created workspace starts with nothing in it.
  await expect(page.getByText("Sua biblioteca ainda está vazia")).toBeVisible();

  expect((await (await page.request.get("/api/auth/me")).json()).draftScope).toBe(draftScope);
  // Never a demo user's book, even transiently, right after the swap into the new session.
  await expect(page.getByText("A Cidade de Vidro")).not.toBeVisible();
  await expect(page.getByText("O Jardim Submerso")).not.toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByText("Sua biblioteca ainda está vazia")).toBeVisible();

  await page.getByPlaceholder("Ex.: A cidade de vidro").fill(bookTitle);
  await page.getByRole("button", { name: "Criar livro" }).click();
  const bookCard = page.getByRole("article").filter({ hasText: bookTitle });
  await expect(bookCard).toBeVisible();

  // The admission response must establish the same recovery namespace as login and /me.
  // Exercise real drafts under this newly admitted identity, not only the seeded demo users.
  await bookCard.getByRole("link", { name: "Abrir workspace" }).click();
  await page.getByPlaceholder(/Nova se/).fill("Synthetic admitted section");
  await page.keyboard.press("Enter");
  await page.getByPlaceholder(/Novo cap/).fill("Synthetic admitted chapter");
  await page.keyboard.press("Enter");
  await page.getByPlaceholder("Nova cena").fill("Synthetic admitted scene");
  await page.keyboard.press("Enter");
  await page.getByRole("button").filter({ hasText: "Synthetic admitted scene" }).click();
  const editor = page.getByTestId("scene-content-editor");
  await expect(editor).toBeVisible();
  // The editor updates before Next finishes committing the selected scene to the URL.
  // Reload must return to that scene, rather than the workspace without a selection.
  await expect(page).toHaveURL(/[?&]sceneId=[^&]+/);
  const sceneUrl = page.url();
  const sceneId = new URL(sceneUrl).searchParams.get("sceneId");
  expect(sceneId).toBeTruthy();
  const contentPath = `/api/scenes/${sceneId}/content`;
  const contentRoute = `**${contentPath}`;
  const abortContentSave = (route: Route) => route.request().method() === "PATCH"
    ? route.abort("failed") : route.continue();
  const draftText = "Synthetic draft from an admitted account";
  const saveStatus = page.getByRole("status", { name: "Estado do salvamento" });
  page.on("dialog", dialog => void dialog.accept());

  // Write while authenticated and online, withholding only this Scene's save acknowledgement.
  // Offline consultation is read-only: SessionGuard intentionally unmounts the protected editor.
  await page.route(contentRoute, abortContentSave);
  await editor.fill(draftText);
  const failedSave = page.waitForEvent("requestfailed", {
    predicate: request => new URL(request.url()).pathname === contentPath && request.method() === "PATCH",
  });
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  await failedSave;
  await expect(saveStatus).toHaveText("Erro ao salvar");
  await expect(page.getByText(/Há texto apenas neste dispositivo/)).toBeVisible();
  // The draft belongs to the admitted account, and no content has reached the real backend.
  const draftScopes = () => page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith("iwrite.draft.v1:"))
    .map(key => JSON.parse(localStorage.getItem(key)!).scope as string));
  expect(await draftScopes()).toEqual([draftScope]);
  const unsavedScene = await page.request.get(`/api/scenes/${sceneId}`);
  expect(unsavedScene.status()).toBe(200);
  expect((await unsavedScene.json()).contentText).toBe("");

  await page.context().setOffline(true);
  await expect(page.getByRole("status")).toHaveText("Offline — edição, IA e colaboração exigem conexão.");
  await expect(editor).toHaveCount(0);
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => undefined);
  await page.context().setOffline(false);
  await page.unroute(contentRoute, abortContentSave);
  await page.goto(sceneUrl);
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).toBeVisible();
  const reauthorized = await page.request.get("/api/auth/me");
  expect(reauthorized.status()).toBe(200);
  expect((await reauthorized.json()).draftScope).toBe(draftScope);
  expect(await draftScopes()).toEqual([draftScope]);
  await page.getByRole("button", { name: "Recuperar rascunho" }).click();
  await expect(editor).toContainText(draftText);
  const confirmedSave = page.waitForResponse(response => new URL(response.url()).pathname === contentPath &&
    response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Salvar conteúdo", exact: true }).click();
  expect((await confirmedSave).status()).toBe(200);
  await expect(saveStatus).toHaveText("Salvo");
  const savedScene = await page.request.get(`/api/scenes/${sceneId}`);
  expect(savedScene.status()).toBe(200);
  expect((await savedScene.json()).contentText).toBe(draftText);
  await page.reload();
  await expect(editor).toContainText(draftText);
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).toBeHidden();
  expect(await draftScopes()).toEqual([]);

  await page.route(contentRoute, abortContentSave);
  await editor.fill("Synthetic pending text removed by logout");
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("iwrite.draft.v1:")).length)).toBeGreaterThan(0);

  await page.getByLabel(new RegExp(`^Conta de ${displayName} no workspace `)).click();
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("iwrite.draft.v1:")))).toEqual([]);
  await page.unroute(contentRoute, abortContentSave);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page).toHaveURL(/\/library/);
  await expect(page.getByText(bookTitle)).toBeVisible();
  // Only this account's own book, still never a demo user's.
  await expect(page.getByText("A Cidade de Vidro")).not.toBeVisible();
  await expect(page.getByText("O Jardim Submerso")).not.toBeVisible();
  expect((await (await page.request.get("/api/auth/me")).json()).draftScope).toBe(draftScope);
  await page.goto(sceneUrl);
  await expect(editor).toContainText("Synthetic draft from an admitted account");
  await expect(page.getByRole("button", { name: "Recuperar rascunho" })).toBeHidden();
});

test("denies an uninvited author in the browser and via direct API without creating a session", async ({ page }) => {
  const email = `uninvited-${Date.now()}@iwrite.local`;
  const password = "synthetic-password-1";
  await page.goto("/register");
  await page.getByLabel("Nome de exibição").fill("Synthetic Uninvited Author");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByLabel("Confirme a senha").fill(password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(/Inscrição indisponível/);
  await expect(page).toHaveURL(/\/register/);

  await page.request.get("/api/auth/csrf");
  const csrf = (await page.context().cookies()).find(cookie => cookie.name === "XSRF-TOKEN")!.value;
  const denied = await page.request.post("/api/auth/register", {
    headers: { "X-XSRF-TOKEN": csrf },
    data: { displayName: "Synthetic", email, password, passwordConfirmation: password,
      primaryPersona: "EDITOR", timeZone: "UTC", role: "ADMIN", admissionRequired: false },
  });
  expect(denied.status()).toBe(403);
  expect((await page.request.get("/api/auth/me")).status()).toBe(401);
});
