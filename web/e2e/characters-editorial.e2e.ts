import { expect, test, type Page } from "@playwright/test";

// Synthetic HTTP responses only: real shell, session guard, query hooks and catalog UI.
const headers = { "X-IWrite-Session-Scope": "synthetic-character-scope" };
const base = { id: "ana", bookId: "catalog-book", name: "Ana sintética", nickname: "An", age: 31, sex: "F", narrativeFunction: "Protagonista", goal: "Encontrar um mapa", conflict: "Medo de falhar", arc: "Confiança", physicalDescription: "Alta", personality: "Curiosa", biography: "Cartógrafa", notes: "Notas sintéticas", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
async function fixture(page: Page) {
  const characters = [base, { ...base, id: "bia", name: "Bia sintética", narrativeFunction: "Aliada" }];
  const state = { creates: 0, deletes: 0, updates: 0, sessionRequests: 0, sessionGate: Promise.resolve() };
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") {
      state.sessionRequests += 1;
      await state.sessionGate;
      return route.fulfill({ headers, json: { draftScope: "synthetic-character-scope", user: { displayName: "Autora sintética", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace sintético", role: "OWNER" } } });
    }
    if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
    if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", wordCount: 0, sections: [] } });
    if (path === "/api/books/catalog-book/characters") {
      if (route.request().method() === "POST") {
        state.creates += 1;
        if (state.creates === 1) return route.fulfill({ headers, status: 500, json: { message: "Falha sintética ao criar" } });
        const saved = { ...base, ...route.request().postDataJSON(), id: "created" };
        characters.push(saved);
        return route.fulfill({ headers, json: saved });
      }
      return route.fulfill({ headers, json: characters });
    }
    if (route.request().method() === "PATCH") {
      state.updates += 1;
      return route.fulfill({ headers, json: { ...base, ...route.request().postDataJSON() } });
    }
    if (route.request().method() === "DELETE") {
      state.deletes += 1;
      return route.fulfill({ headers, status: 204 });
    }
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/books/catalog-book?tab=characters");
  await expect(page.getByRole("button", { name: "Selecionar Ana sintética" })).toBeVisible();
  return state;
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 540 }, { width: 410, height: 270 }]) {
  test(`modal, keyboard, error and responsive catalog at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const state = await fixture(page);
    await page.getByRole("button", { name: "Selecionar Ana sintética" }).click();
    await page.screenshot({ path: `/tmp/iwrite-350-page-${viewport.width}.png` });
    await page.getByRole("textbox", { name: "Notas", exact: true }).fill("Edição sintética preservada");
    const sheet = await page.getByRole("textbox", { name: "Notas", exact: true }).elementHandle();
    const trigger = page.getByRole("button", { name: "Novo personagem", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Novo personagem" });
    const name = dialog.getByLabel("Nome", { exact: true });
    await expect(name).toBeFocused();
    await name.fill("Clara sintética");
    await dialog.getByLabel("Apelido (opcional)").fill("Clá");
    await dialog.getByLabel("Função narrativa").fill("Mentora");
    expect(state.creates).toBe(0);
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Tab");
      await expect(dialog, `Tab ${i + 1} keeps the dialog available`).toBeVisible();
      expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Shift+Tab");
      await expect(dialog, `Shift+Tab ${i + 1} keeps the dialog available`).toBeVisible();
      expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: `/tmp/iwrite-350-modal-${viewport.width}.png` });
    page.once("dialog", d => d.dismiss());
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    page.once("dialog", d => d.accept());
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await sheet!.evaluate(element => element.isConnected)).toBe(true);
    await expect(page.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("Edição sintética preservada");
    await trigger.click();
    await expect(name).toHaveValue("Clara sintética");
    await dialog.getByRole("button", { name: "Criar personagem" }).click();
    await expect(dialog.getByRole("alert")).toContainText("HTTP 500");
    await expect(name).toHaveValue("Clara sintética");
    await dialog.getByRole("button", { name: "Criar personagem" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Clara sintética");
    await expect(page.getByLabel("Biografia", { exact: true })).toBeAttached();
    expect(state.creates).toBe(2);
  });
}

test("session revalidation and catalog navigation preserve a suspended modal draft and selection", async ({ page }) => {
  const state = await fixture(page);
  const selected = page.getByRole("button", { name: "Selecionar Ana sintética" });
  await selected.click();
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  const name = dialog.getByLabel("Nome", { exact: true });
  await name.fill("Rascunho sintético");
  const original = await name.elementHandle();
  await name.evaluate(element => (element as HTMLInputElement).setSelectionRange(2, 6));
  const port = page.getByRole("heading", { name: "Personagens" }).locator("xpath=ancestor::section[1]");
  await port.evaluate(element => { element.scrollTop = 240; });
  const position = await port.evaluate(element => element.scrollTop);
  expect(position).toBeGreaterThan(0);
  let release!: () => void;
  state.sessionGate = new Promise<void>(resolve => { release = resolve; });
  try {
    await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
    await expect.poll(() => state.sessionRequests).toBe(2);
    await expect(page.locator("html")).toHaveClass(/session-shield/);
    await expect(page.locator("dialog")).toBeHidden();
    expect(await original!.evaluate(element => element.isConnected)).toBe(true);
  } finally { release(); }
  await expect(name).toBeVisible();
  await expect(name).toBeFocused();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => port.evaluate(element => element.scrollTop)).toBe(position);
  expect(await name.evaluate(element => [(element as HTMLInputElement).selectionStart, (element as HTMLInputElement).selectionEnd])).toEqual([2, 6]);
  // Browser history can change the active catalog while a native modal is open.
  await page.evaluate(() => { history.pushState({}, "", "?tab=notebook"); window.dispatchEvent(new PopStateEvent("popstate")); });
  await expect(page.locator("dialog")).toBeHidden();
  await page.getByRole("navigation", { name: "Navegação do livro" }).getByRole("button", { name: "Personagens", exact: true }).click();
  await expect(name).toBeVisible();
  await expect(name).toHaveValue("Rascunho sintético");
  expect(await name.evaluate((element, saved) => element === saved, original)).toBe(true);
  await page.reload();
  await page.getByRole("navigation", { name: "Navegação do livro" }).getByRole("button", { name: "Personagens", exact: true }).click();
  await expect(name).toHaveValue("Rascunho sintético");
  expect(state.creates).toBe(0);
  page.on("dialog", prompt => prompt.accept());
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("Notas sintéticas");
  await expect.poll(() => port.evaluate(element => element.scrollTop)).toBe(position);
});


test("an incomplete numeric age cannot silently clear the saved age", async ({ page }) => {
  const state = await fixture(page);
  await page.getByRole("button", { name: "Selecionar Ana sintética" }).click();
  const age = page.getByLabel("Idade", { exact: true });
  await age.fill("");
  await age.press("e");
  expect(await age.evaluate(element => (element as HTMLInputElement).validity.badInput)).toBe(true);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(age).toBeFocused();
  expect(state.updates).toBe(0);
  await expect(page.getByText("Alterações salvas", { exact: true })).toHaveCount(0);
});
