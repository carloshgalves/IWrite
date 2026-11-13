import { expect, test } from "@playwright/test";

for (const kind of ["locations", "items"] as const) {
  test(`${kind} restores keyboard focus when deletion is cancelled`, async ({ page }) => {
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace", role: "OWNER" } } });
      if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
      if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", wordCount: 0, sections: [] } });
      if (path === `/api/books/catalog-book/${kind}`) return route.fulfill({ headers, json: [{ id: "synthetic-entry", bookId: "catalog-book", name: "Ficha sintética", type: null, description: null, narrativeImportance: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" }] });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/catalog-book?tab=${kind}`);
    const trigger = page.getByRole("button", { name: "Ações de Ficha sintética" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Excluir Ficha sintética" })).toBeFocused();
    page.once("dialog", dialog => dialog.dismiss());
    await page.keyboard.press("Enter");
    await expect(trigger).toBeFocused();
  });

  test(`${kind} scrolls to the creation action with a wheel at extreme height`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 225 });
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace", role: "OWNER" } } });
      if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
      if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", wordCount: 0, sections: [] } });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/catalog-book?tab=${kind}`);
    await page.getByRole("button", { name: kind === "locations" ? "Nova localização" : "Novo item", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Narrativa" }).click();
    const field = dialog.getByLabel("Descrição", { exact: true });
    await field.hover();
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 600);
    await expect(dialog.getByRole("button", { name: kind === "locations" ? "Criar localização" : "Criar item" })).toBeInViewport();
  });
}
const headers = { "X-IWrite-Session-Scope": "synthetic-351-scope" };
test("item owner remains visible and is preserved when characters fail", async ({ page }) => {
  let savedOwner: unknown;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora sintética", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace sintético", role: "OWNER" } } });
    if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
    if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", wordCount: 0, sections: [] } });
    if (path.endsWith("/characters")) return route.fulfill({ status: 500, headers, json: { message: "Indisponível" } });
    const item = { id: "synthetic-item", bookId: "catalog-book", name: "Chave sintética", type: null, description: null, origin: null, notes: null, narrativeImportance: null, currentOwnerCharacterId: "synthetic-owner", currentOwnerCharacter: { id: "synthetic-owner", name: "Alice sintética", nickname: null }, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    if (path.endsWith("/items/synthetic-item")) { savedOwner = route.request().postDataJSON().currentOwnerCharacterId; return route.fulfill({ headers, json: item }); }
    if (path.endsWith("/items")) return route.fulfill({ headers, json: [item] });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/books/catalog-book?tab=items");
  await expect(page.getByRole("button", { name: "Selecionar Chave sintética" })).toHaveAccessibleDescription(/Alice sintética/);
  await page.getByRole("button", { name: "Selecionar Chave sintética" }).click();
  const owner = page.getByLabel("Dono atual");
  await expect(owner).toHaveValue("synthetic-owner");
  await expect(owner.locator("option:checked")).toHaveText("Alice sintética");
  await page.getByLabel("Nome", { exact: true }).fill("Chave alterada sintética");
  await page.getByRole("button", { name: "Salvar item" }).click();
  await expect.poll(() => savedOwner).toBe("synthetic-owner");
});
for (const kind of ["locations", "items"] as const) for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 540 }, { width: 375, height: 667 }]) {
  test(`${kind} creation at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora sintética", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace sintético", role: "OWNER" } } });
      if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
      if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", wordCount: 0, sections: [] } });
      if (path === `/api/books/catalog-book/${kind}`) return route.fulfill({ headers, json: [{ id: "synthetic-entry", bookId: "catalog-book", name: "Ficha existente sintética", type: "Tipo sintético", description: "Descrição sintética", narrativeImportance: "Importância sintética", historyContext: null, origin: null, notes: null, currentOwnerCharacterId: null, currentOwnerCharacter: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" }] });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/catalog-book?tab=${kind}`);
    const trigger = page.getByRole("button", { name: kind === "locations" ? "Nova localização" : "Novo item", exact: true });
    await page.getByRole("button", { name: "Selecionar Ficha existente sintética" }).click();
    await page.screenshot({ path: `/tmp/iwrite-351-${kind}-catalog-${viewport.width}.png` });
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Nome", { exact: true })).toBeFocused();
    await dialog.getByLabel("Nome", { exact: true }).fill("Ficha sintética");
    await page.screenshot({ path: `/tmp/iwrite-351-${kind}-identidade-${viewport.width}.png` });
    await dialog.getByRole("tab", { name: "Narrativa" }).click();
    await dialog.getByLabel("Descrição", { exact: true }).fill("Descrição sintética");
    await page.screenshot({ path: `/tmp/iwrite-351-${kind}-${viewport.width}.png` });
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(dialog.getByRole("button", { name: kind === "locations" ? "Criar localização" : "Criar item" })).toBeVisible();
    await dialog.getByRole("tab", { name: "Notas" }).click();
    await page.screenshot({ path: `/tmp/iwrite-351-${kind}-notas-${viewport.width}.png` });
    await page.setViewportSize({ width: 720, height: 450 });
    await page.evaluate(() => { document.documentElement.style.zoom = "200%"; });
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(dialog.getByRole("button", { name: kind === "locations" ? "Criar localização" : "Criar item" })).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.zoom = ""; });
    await page.setViewportSize(viewport);
    await page.keyboard.press("Escape");
    await expect(dialog.getByRole("alertdialog")).toBeVisible();
    await dialog.getByRole("button", { name: "Sair da criação" }).click();
    await expect(trigger).toBeFocused();
  });
}

for (const kind of ["locations", "items"] as const) {
  test(`${kind} keeps fields and actions reachable at an extremely short viewport`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 225 });
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora sintética", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace sintético", role: "OWNER" } } });
      if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
      if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro sintético", status: "WRITING", wordCount: 0, sections: [] } });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/catalog-book?tab=${kind}`);
    await page.getByRole("button", { name: kind === "locations" ? "Nova localização" : "Novo item", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("Nome", { exact: true });
    await name.fill("Nome sintético");
    expect(await name.evaluate(element => { const rect = element.getBoundingClientRect(); return rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight; })).toBe(true);
    await dialog.getByRole("tab", { name: "Narrativa" }).click();
    await dialog.getByLabel("Descrição", { exact: true }).fill("Descrição sintética");
    await dialog.getByRole("tab", { name: "Identidade" }).click();
    await expect(name).toHaveValue("Nome sintético");
    await dialog.getByRole("button", { name: kind === "locations" ? "Criar localização" : "Criar item" }).scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: kind === "locations" ? "Criar localização" : "Criar item" })).toBeInViewport();
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  });
}

for (const kind of ["locations", "items"] as const) {
  test(`${kind} restores each short-viewport form scroll position across tabs and reload`, async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 320 });
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") return route.fulfill({ headers, json: { draftScope: "synthetic-351-scope", user: { displayName: "Autora", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Workspace", role: "OWNER" } } });
      if (path === "/api/books/catalog-book") return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
      if (path.endsWith("/outline")) return route.fulfill({ headers, json: { id: "catalog-book", title: "Livro", status: "WRITING", wordCount: 0, sections: [] } });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/catalog-book?tab=${kind}`);
    await page.getByRole("button", { name: kind === "locations" ? "Nova localização" : "Novo item", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const scroll = dialog.locator("form");
    await dialog.getByRole("tab", { name: "Narrativa" }).click();
    const position = await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; return element.scrollTop; });
    expect(position).toBeGreaterThan(20);
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(position);
    const selectTab = async (name: string) => {
      await dialog.getByRole("tab", { name }).evaluate((element: HTMLElement) => element.focus({ preventScroll: true }));
      await page.keyboard.press("Enter");
    };
    await selectTab("Notas");
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(0);
    const notesPosition = await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; return element.scrollTop; });
    expect(notesPosition).toBeGreaterThan(0);
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(notesPosition);
    await selectTab("Narrativa");
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(position);
    await selectTab("Notas");
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(notesPosition);
    await page.reload();
    await expect(dialog).toBeVisible();
    await selectTab("Narrativa");
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(position);
    await scroll.dispatchEvent("pointerdown");
    await page.setViewportSize({ width: 820, height: 351 });
    const inner = dialog.locator("[data-catalog-form-scroll]");
    await expect.poll(() => inner.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await page.setViewportSize({ width: 820, height: 320 });
    await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  });
}
