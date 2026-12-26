import { expect, test, type Page } from "@playwright/test";

// Synthetic HTTP responses only: real shell, session guard, query hooks and catalog UI.
const headers = { "X-IWrite-Session-Scope": "synthetic-character-scope" };
const base = { id: "ana", bookId: "catalog-book", name: "Ana sintética", nickname: "An", age: 31, sex: "F", narrativeFunction: "Protagonista", goal: "Encontrar um mapa", conflict: "Medo de falhar", arc: "Confiança", physicalDescription: "Alta", personality: "Curiosa", biography: "Cartógrafa", notes: "Notas sintéticas", createdAt: "2026-01-01", updatedAt: "2026-01-01" };
async function fixture(page: Page) {
  const characters = [base, { ...base, id: "bia", name: "Bia sintética", narrativeFunction: "Aliada" }];
  const state: { creates: number; deletes: number; updates: number; sessionRequests: number; sessionGate: Promise<void>; lastPayload?: Record<string, unknown> } = { creates: 0, deletes: 0, updates: 0, sessionRequests: 0, sessionGate: Promise.resolve() };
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
        state.lastPayload = route.request().postDataJSON();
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

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 540 }, { width: 375, height: 667 }]) {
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
    if (viewport.width !== 1440) await page.screenshot({ path: `../docs/design/issue-350/evidence/create-vazio-modal-${viewport.width}.png` });
    if (viewport.width === 1440) {
      for (const [tab, file] of [["Identidade", "identidade"], ["Motivação", "motivacao"], ["Descrição", "descricao"], ["Notas", "notas"]]) {
        await dialog.getByRole("tab", { name: tab }).click();
        await page.screenshot({ path: `../docs/design/issue-350/evidence/create-vazio-${file}.png` });
      }
      await dialog.getByRole("tab", { name: "Identidade" }).click();
    }
    await name.fill("Clara sintética");
    await dialog.getByLabel("Apelido (opcional)").fill("Clá");
    await dialog.getByLabel("Idade", { exact: true }).fill("27");
    await dialog.getByLabel("Sexo", { exact: true }).fill("Feminino");
    await dialog.getByLabel("Função narrativa").fill("Mentora");
    await dialog.getByRole("tab", { name: "Motivação" }).click();
    await dialog.getByLabel("Objetivo", { exact: true }).fill("Ensinar cartografia");
    await dialog.getByLabel("Conflito", { exact: true }).fill("Teme confiar");
    await dialog.getByLabel("Arco", { exact: true }).fill("Aprende a delegar");
    await dialog.getByRole("tab", { name: "Descrição" }).click();
    await dialog.getByLabel("Descrição física", { exact: true }).fill("Cabelos grisalhos");
    await dialog.getByLabel("Personalidade", { exact: true }).fill("Paciente");
    await dialog.getByLabel("Biografia", { exact: true }).fill("Viajante experiente");
    await dialog.getByRole("tab", { name: "Notas" }).click();
    await dialog.getByRole("textbox", { name: "Notas", exact: true }).fill("Conhece a região");
    expect(state.creates).toBe(0);
    if (viewport.width === 1440) {
      for (const [tab, file] of [["Identidade", "identidade"], ["Motivação", "motivacao"], ["Descrição", "descricao"], ["Notas", "notas"]]) {
        await dialog.getByRole("tab", { name: tab }).click();
        await page.screenshot({ path: `../docs/design/issue-350/evidence/create-${file}.png` });
      }
    }
    if (viewport.width !== 1440) await page.screenshot({ path: `../docs/design/issue-350/evidence/create-modal-${viewport.width}.png` });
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
    await page.setViewportSize({ width: 720, height: 450 });
    await page.evaluate(() => { document.documentElement.style.zoom = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(dialog.getByRole("textbox", { name: "Notas" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Criar personagem" })).toBeVisible();
    const cancelAtZoom = dialog.getByRole("button", { name: "Cancelar", exact: true });
    await cancelAtZoom.click();
    const zoomWarning = dialog.getByRole("alertdialog");
    const stay = zoomWarning.getByRole("button", { name: "Continuar editando" });
    const leave = zoomWarning.getByRole("button", { name: "Sair da criação" });
    await expect(stay).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(leave).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(stay).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cancelAtZoom).toBeFocused();
    await page.evaluate(() => { document.documentElement.style.zoom = ""; });
    await page.setViewportSize(viewport);
    await page.screenshot({ path: `/tmp/iwrite-350-modal-${viewport.width}.png` });
    await page.keyboard.press("Escape");
    const warning = dialog.getByRole("alertdialog");
    await expect(warning.getByRole("button", { name: "Continuar editando" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(warning).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
    await warning.getByRole("button", { name: "Sair da criação" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await sheet!.evaluate(element => element.isConnected)).toBe(true);
    await expect(page.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("Edição sintética preservada");
    await trigger.click();
    await expect(name).toHaveValue("Clara sintética");
    await dialog.getByRole("button", { name: "Criar personagem" }).click();
    await expect(dialog.getByRole("alert")).toContainText("HTTP 500");
    await expect(name).toHaveValue("Clara sintética");
    await expect(dialog.getByLabel("Apelido (opcional)")).toHaveValue("Clá");
    await expect(dialog.getByLabel("Idade", { exact: true })).toHaveValue("27");
    await expect(dialog.getByLabel("Sexo", { exact: true })).toHaveValue("Feminino");
    await expect(dialog.getByLabel("Função narrativa")).toHaveValue("Mentora");
    await dialog.getByRole("tab", { name: "Motivação" }).click();
    await expect(dialog.getByRole("textbox", { name: "Objetivo" })).toHaveValue("Ensinar cartografia");
    await expect(dialog.getByRole("textbox", { name: "Conflito" })).toHaveValue("Teme confiar");
    await expect(dialog.getByRole("textbox", { name: "Arco" })).toHaveValue("Aprende a delegar");
    await dialog.getByRole("tab", { name: "Descrição" }).click();
    await expect(dialog.getByRole("textbox", { name: "Descrição física" })).toHaveValue("Cabelos grisalhos");
    await expect(dialog.getByRole("textbox", { name: "Personalidade" })).toHaveValue("Paciente");
    await expect(dialog.getByRole("textbox", { name: "Biografia" })).toHaveValue("Viajante experiente");
    await dialog.getByRole("tab", { name: "Notas" }).click();
    await expect(dialog.getByRole("textbox", { name: "Notas" })).toHaveValue("Conhece a região");
    await dialog.getByRole("button", { name: "Criar personagem" }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.lastPayload).toEqual({ name: "Clara sintética", nickname: "Clá", age: 27, sex: "Feminino", narrativeFunction: "Mentora", goal: "Ensinar cartografia", conflict: "Teme confiar", arc: "Aprende a delegar", physicalDescription: "Cabelos grisalhos", personality: "Paciente", biography: "Viajante experiente", notes: "Conhece a região" });
    await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Clara sintética");
    await expect(page.getByLabel("Apelido", { exact: true })).toHaveValue("Clá");
    await expect(page.getByLabel("Idade", { exact: true })).toHaveValue("27");
    await expect(page.getByLabel("Sexo", { exact: true })).toHaveValue("Feminino");
    await expect(page.getByLabel("Função narrativa", { exact: true })).toHaveValue("Mentora");
    await expect(page.getByRole("textbox", { name: "Objetivo" })).toHaveValue("Ensinar cartografia");
    await expect(page.getByRole("textbox", { name: "Conflito" })).toHaveValue("Teme confiar");
    await expect(page.getByRole("textbox", { name: "Arco" })).toHaveValue("Aprende a delegar");
    await expect(page.getByRole("textbox", { name: "Descrição física" })).toHaveValue("Cabelos grisalhos");
    await expect(page.getByRole("textbox", { name: "Personalidade" })).toHaveValue("Paciente");
    await expect(page.getByRole("textbox", { name: "Biografia" })).toHaveValue("Viajante experiente");
    await expect(page.getByRole("textbox", { name: "Notas" })).toHaveValue("Conhece a região");
    expect(state.creates).toBe(2);
  });
}

test("desktop modal remains panoramic while tabs and actions stay usable during narrative scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixture(page);
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  const box = (await dialog.boundingBox())!;
  expect(box.width / box.height).toBeGreaterThan(1.7);
  expect(box.height).toBeLessThan(650);
  console.log(`Diálogo desktop: ${box.width} × ${box.height}; razão ${(box.width / box.height).toFixed(2)}`);
  for (const tab of await dialog.getByRole("tab").all()) {
    expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  await dialog.getByLabel("Objetivo", { exact: true }).fill("Objetivo sintético. ".repeat(80));
  const content = dialog.locator("[data-character-form-scroll]");
  await content.evaluate(element => { element.scrollTop = element.scrollHeight; });
  expect(await content.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  for (const control of [dialog.getByRole("heading", { name: "Novo personagem" }), dialog.getByRole("tab", { name: "Motivação" }), dialog.getByRole("button", { name: "Cancelar", exact: true }), dialog.getByRole("button", { name: "Criar personagem" })]) {
    await expect(control).toBeInViewport();
    const rect = (await control.boundingBox())!;
    expect(rect.y).toBeGreaterThanOrEqual(box.y);
    expect(rect.y + rect.height).toBeLessThanOrEqual(box.y + box.height);
  }
});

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
  for (const shortcut of ["Control+Tab", "Alt+Tab"]) {
    await page.keyboard.press(shortcut);
    await page.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
    await expect(name).toBeVisible();
    await expect(name).toHaveValue("Rascunho sintético");
    await expect(page.locator("dialog")).toBeVisible();
  }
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


test("long summary stays contained and actions remain reachable at responsive sizes and zoom", async ({ page }) => {
  await fixture(page);
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  const longText = "PersonagemSintetico".repeat(20);
  await dialog.getByLabel("Nome", { exact: true }).fill(longText);
  await dialog.getByLabel("Apelido (opcional)").fill(longText);
  await dialog.getByLabel("Função narrativa").fill(longText);
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  await dialog.getByLabel("Objetivo", { exact: true }).fill(longText);
  await dialog.getByRole("tab", { name: "Identidade" }).click();
  for (const size of [{ width: 1440, height: 900 }, { width: 900, height: 700 }, { width: 899, height: 699 }, { width: 820, height: 540 }, { width: 375, height: 667 }, { width: 720, height: 450 }]) {
    await page.setViewportSize(size);
    await page.evaluate(zoom => { document.documentElement.style.zoom = zoom; }, size.width === 720 ? "200%" : "");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(dialog.getByRole("status")).toBeVisible();
    if (size.width === 720) {
      const status = await dialog.getByRole("status").boundingBox();
      const tabs = await dialog.getByRole("tablist").boundingBox();
      expect(status!.y + status!.height).toBeLessThanOrEqual(tabs!.y);
    }
    for (const control of [dialog.getByRole("tab", { name: "Identidade" })]) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
    await dialog.getByLabel("Nome", { exact: true }).scrollIntoViewIfNeeded();
    const scrollBox = await dialog.locator("[data-character-form-scroll]").boundingBox();
    const nameBox = await dialog.getByLabel("Nome", { exact: true }).boundingBox();
    expect(nameBox!.y).toBeGreaterThanOrEqual(scrollBox!.y);
    expect(nameBox!.y + nameBox!.height).toBeLessThanOrEqual(scrollBox!.y + scrollBox!.height);
    if ([1440, 820, 375].includes(size.width)) await page.screenshot({ path: `../docs/design/issue-350/evidence/create-longo-${size.width}.png` });
    if (size.width === 720) await page.screenshot({ path: "../docs/design/issue-350/evidence/ritmo-zoom-css-200.png" });
    for (const name of ["Cancelar", "Criar personagem"]) {
      const box = await dialog.getByRole("button", { name, exact: true }).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
    }
  }
});

test("restores each tab's scroll position when switching", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 540 });
  await fixture(page);
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  const scroll = dialog.locator("[data-character-form-scroll]");
  await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
  const position = await scroll.evaluate(element => element.scrollTop);
  expect(position).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "Criar personagem" }).click();
  await expect(dialog.getByLabel("Nome", { exact: true })).toBeFocused();
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(position);
  await page.reload();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBe(position);
});

test("preview cards follow form values and the primary action changes position responsively", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(() => { window.addEventListener("unhandledrejection", () => { document.documentElement.dataset.unhandledRejection = "true"; }); });
  await page.setViewportSize({ width: 1440, height: 900 });
  const state = await fixture(page);
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  const preview = dialog.locator("aside [data-character-preview]");
  const cards = preview.locator(":scope > div");
  await expect(cards).toHaveCount(4);
  for (const label of ["Nome completo", "Papel narrativo", "Idade", "Sexo", "Objetivo do personagem"]) await expect(dialog.locator("aside dt", { hasText: label })).toBeVisible();
  await expect(cards.nth(2).locator("dd")).toHaveText("—");
  const nameInput = dialog.getByLabel("Nome", { exact: true });
  await page.mouse.move(0, 0);
  await nameInput.blur();
  await expect.poll(() => nameInput.evaluate(el => getComputedStyle(el).borderColor)).not.toBe("");
  const restingBorder = await nameInput.evaluate(el => getComputedStyle(el).borderColor);
  await nameInput.hover();
  await expect.poll(() => nameInput.evaluate(el => getComputedStyle(el).borderColor)).not.toBe(restingBorder);
  await nameInput.focus();
  await expect(nameInput).toBeFocused();
  await page.screenshot({ path: "../docs/design/issue-350/evidence/ritmo-desktop-foco.png" });
  await nameInput.fill("Ágata Évora");
  await dialog.getByLabel("Função narrativa").fill("Exploradora");
  await dialog.getByLabel("Idade", { exact: true }).fill("0");
  await dialog.getByLabel("Sexo", { exact: true }).fill("Feminino");
  await expect(cards.nth(0).locator("dd")).toHaveText("Ágata Évora");
  await expect(cards.nth(1).locator("dd")).toHaveText("Exploradora");
  await expect(cards.nth(2).locator("dd")).toHaveText("0");
  await expect(cards.nth(3).locator("dd")).toHaveText("Feminino");
  await expect(dialog.locator("[data-character-avatar]")).toHaveText("ÁÉ");
  await dialog.getByRole("tab", { name: "Motivação" }).click();
  await dialog.getByLabel("Objetivo", { exact: true }).fill("Encontrar o caminho ".repeat(20));
  await expect(dialog.locator("aside dl").nth(1).locator("dd")).toContainText("Encontrar o caminho");
  expect(state.creates).toBe(0);
  const geometry = await dialog.locator("aside").evaluate(aside => {
    const a = aside.getBoundingClientRect(); const avatar = aside.querySelector("[data-character-avatar]")!.getBoundingClientRect();
    const boxes = [...aside.querySelectorAll("[data-character-preview] > div")].map(e => e.getBoundingClientRect());
    const goal = aside.querySelectorAll("dl")[1].getBoundingClientRect();
    const button = aside.querySelector("button")!.getBoundingClientRect();
    return { center: Math.abs((a.left + a.right) / 2 - (avatar.left + avatar.right) / 2), boxes: boxes.map(b => ({ x: b.x, y: b.y, width: b.width })), gaps: [boxes[0].top - avatar.bottom, boxes[2].top - boxes[0].bottom, goal.top - boxes[2].bottom, button.top - goal.bottom], goalWidth: goal.width };
  });
  expect(geometry.center).toBeLessThan(2);
  expect(geometry.boxes[0].y).toBe(geometry.boxes[1].y);
  expect(geometry.boxes[2].y).toBe(geometry.boxes[3].y);
  expect(geometry.goalWidth).toBeGreaterThan(geometry.boxes[0].width * 1.8);
  expect(geometry.gaps[0]).toBeGreaterThanOrEqual(28);
  expect(geometry.gaps[1]).toBeGreaterThanOrEqual(12);
  expect(geometry.gaps[2]).toBeGreaterThanOrEqual(22);
  expect(geometry.gaps[3]).toBeGreaterThanOrEqual(12);
  expect(geometry.gaps[3]).toBeLessThanOrEqual(16);
  console.log("Espaçamentos desktop (avatar, linhas, objetivo, ação):", geometry.gaps);
  const desktopCTA = dialog.getByRole("button", { name: "Criar personagem" });
  await expect(desktopCTA).toHaveCount(1);
  await expect(dialog.locator("aside").getByRole("button", { name: "Criar personagem" })).toBeVisible();
  await page.screenshot({ path: "../docs/design/issue-350/evidence/ritmo-desktop-objetivo.png" });
  await page.setViewportSize({ width: 820, height: 540 });
  await expect(dialog.getByRole("button", { name: "Criar personagem" })).toHaveCount(1);
  await expect(dialog.locator("form").getByRole("button", { name: "Criar personagem" })).toBeVisible();
  await dialog.getByText("Prévia do personagem", { exact: true }).click();
  for (const label of ["Nome completo", "Papel narrativo", "Idade", "Sexo", "Objetivo do personagem"]) await expect(dialog.locator("details[open] dt", { hasText: label })).toBeVisible();
  const originalDialog = await dialog.elementHandle();
  let navigations = 0;
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) navigations++; });
  for (const size of [{width: 1024, height: 768}, {width: 900, height: 700}, {width: 900, height: 699}, {width: 899, height: 700}, {width: 899, height: 699}, {width: 820, height: 540}, {width: 375, height: 667}, {width: 820, height: 540}, {width: 1440, height: 900}]) {
    await page.setViewportSize(size);
    await expect(dialog).toBeVisible();
    expect(await originalDialog!.evaluate(element => element.isConnected && (element as HTMLDialogElement).open)).toBe(true);
    await expect(dialog.getByRole("tab", { name: "Motivação" })).toHaveAttribute("aria-selected", "true");
    await expect(dialog.getByRole("tabpanel", { name: "Motivação" }).getByRole("textbox", { name: "Objetivo" })).toHaveValue("Encontrar o caminho ".repeat(20));
    const layout = await dialog.evaluate(el => { const header = el.querySelector("[data-character-identity-header]")!.getBoundingClientRect(); const avatar = el.querySelector("[data-character-avatar]")!.getBoundingClientRect(); const title = el.querySelector("[data-character-identity-header] p")!.getBoundingClientRect(); const rect = el.getBoundingClientRect(); return { center: Math.abs((header.left + header.right - avatar.left - avatar.right) / 2), titleCenter: Math.abs((header.left + header.right - title.left - title.right) / 2), fits: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
    expect(layout.center).toBeLessThanOrEqual(4);
    expect(layout.titleCenter).toBeLessThanOrEqual(4);
    expect(layout.fits).toBeTruthy();
    expect(layout.overflow).toBeFalsy();
    if (size.width < 900 || size.height < 700) {
      await expect(dialog.locator("details[open] summary")).toBeVisible();
      await expect(dialog.locator("details[open] dt", { hasText: "Objetivo do personagem" })).toBeVisible();
    }
    if (size.width === 375) {
      const tabs = dialog.getByRole("tablist");
      expect(await tabs.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
      await dialog.getByRole("tab", { name: "Motivação" }).focus();
      await page.keyboard.press("End");
      await expect(dialog.getByRole("tab", { name: "Notas" })).toBeFocused();
      await expect(dialog.getByRole("tab", { name: "Notas" })).toHaveAttribute("aria-selected", "true");
      await dialog.getByRole("tab", { name: "Motivação" }).click();
    }
    await page.screenshot({ path: `../docs/design/issue-350/evidence/resize-${size.width}x${size.height}.png` });
  }
  expect(errors).toEqual([]);
  expect(navigations).toBe(0);
  expect(await page.evaluate(() => document.documentElement.dataset.unhandledRejection)).toBeUndefined();
});

test("character detail height stays content-sized across zoom and dialog transitions", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixture(page);
  const empty = page.getByText("Selecione um personagem para visualizar ou editar.");
  const panel = empty.locator("..");
  for (const zoom of ["100%", "75%", "67%", "50%"]) {
    await page.evaluate(value => { document.documentElement.style.zoom = value; }, zoom);
    const before = await panel.evaluate(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(document.documentElement).zoom));
    console.log(`Estado vazio em zoom CSS ${zoom}: ${before}px`);
    expect(before).toBeLessThan(250);
    if (zoom === "50%") await page.screenshot({ path: "../docs/design/issue-350/evidence/fundo-zoom-50-fechado.png" });
    await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
    const after = await panel.evaluate(el => el.getBoundingClientRect().height / parseFloat(getComputedStyle(document.documentElement).zoom));
    expect(Math.abs(after - before)).toBeLessThan(2);
    if (zoom === "50%") await page.screenshot({ path: "../docs/design/issue-350/evidence/fundo-zoom-50-aberto.png" });
    await page.getByRole("dialog", { name: "Novo personagem" }).getByRole("button", { name: "Cancelar" }).click();
  }
  await page.evaluate(() => { document.documentElement.style.zoom = ""; });
  await page.getByRole("button", { name: "Selecionar Ana sintética" }).click();
  const edit = page.getByRole("heading", { name: "Editar personagem" }).locator("xpath=ancestor::form");
  for (const zoom of ["100%", "75%", "67%", "50%"]) {
    await page.evaluate(value => { document.documentElement.style.zoom = value; }, zoom);
    const beforeEdit = await edit.evaluate(el => el.getBoundingClientRect().height);
    await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
    const afterEdit = await edit.evaluate(el => el.getBoundingClientRect().height);
    expect(Math.abs(afterEdit - beforeEdit)).toBeLessThan(2);
    await page.getByRole("dialog", { name: "Novo personagem" }).getByRole("button", { name: "Cancelar" }).click();
  }
  await page.evaluate(() => { document.documentElement.style.zoom = ""; });
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem" });
  await dialog.getByLabel("Nome", { exact: true }).fill("Personagem sintético");
  await dialog.getByRole("button", { name: "Criar personagem" }).click();
  await expect(dialog.getByRole("alert")).toContainText("HTTP 500");
  await dialog.getByRole("button", { name: "Criar personagem" }).click();
  await expect(dialog).toBeHidden();
  await expect(edit.getByLabel("Nome", { exact: true })).toHaveValue("Personagem sintético");
  await page.getByRole("button", { name: "Novo personagem", exact: true }).click();
  const createdHeight = await edit.evaluate(el => el.getBoundingClientRect().height);
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  expect(Math.abs(await edit.evaluate(el => el.getBoundingClientRect().height) - createdHeight)).toBeLessThan(2);
});

test("interface fonts are served by the app and the manuscript keeps its own stack", async ({ page }) => {
  const external: string[] = [];
  page.on("request", request => { if (request.resourceType() === "font" && new URL(request.url()).hostname !== "127.0.0.1") external.push(request.url()); });
  await fixture(page);
  const heading = page.getByRole("heading", { name: "Personagens", level: 1 });
  await expect(heading).toBeVisible();
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    const root = getComputedStyle(document.documentElement);
    const manuscript = document.createElement("div");
    manuscript.className = "ProseMirror";
    document.body.append(manuscript);
    const result = {
      loaded: [...document.fonts].filter(font => font.status === "loaded").map(font => font.family.replace(/["']/g, "")),
      editorial: root.getPropertyValue("--font-literata").split(",")[0].replace(/["']/g, "").trim(),
      ui: root.getPropertyValue("--font-figtree").split(",")[0].replace(/["']/g, "").trim(),
      heading: getComputedStyle(document.querySelector("h1.text-3xl")!).fontFamily,
      body: getComputedStyle(document.body).fontFamily,
      manuscript: getComputedStyle(manuscript).fontFamily,
    };
    manuscript.remove();
    return result;
  });
  expect(fonts.editorial).not.toBe("");
  expect(fonts.ui).not.toBe("");
  expect(fonts.loaded).toEqual(expect.arrayContaining([fonts.editorial, fonts.ui]));
  expect(fonts.heading).toContain(fonts.editorial);
  expect(fonts.body).toContain(fonts.ui);
  expect(fonts.manuscript).not.toContain(fonts.ui);
  expect(external).toEqual([]);
});
