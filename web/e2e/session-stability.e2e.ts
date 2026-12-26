import { expect, test } from "@playwright/test";

test("workspace layout and instance stay stable through delayed session validation", async ({ page, context }) => {
  // Constrain the real modal before taking the layout baseline; the identity form fits
  // without scrolling at the default desktop height. Do not manufacture scroll dimensions.
  await page.setViewportSize({ width: 1280, height: 480 });
  const session = { draftScope: "synthetic-scope", user: { displayName: "Synthetic", email: "synthetic@example.test" },
    activeWorkspace: { name: "Synthetic workspace", role: "OWNER" } };
  const book = { id: "book-1", title: "Synthetic book", status: "WRITING", relationship: "OWNER", role: null,
    capabilities: ["READ_MANUSCRIPT", "MUTATE_MANUSCRIPT_STRUCTURE"], contextualCapabilities: [] };
  let sessionCalls = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") {
      sessionCalls += 1;
      if (sessionCalls > 1) await pending;
      await route.fulfill({ json: session, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    } else if (path === "/api/books/book-1") {
      await route.fulfill({ json: book, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    } else if (path === "/api/books/book-1/outline") {
      await route.fulfill({ json: { id: "book-1", title: "Synthetic book", status: "WRITING", wordCount: 0, sections: [] }, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    } else {
      await route.fulfill({ json: [], headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    }
  });
  // Short enough for the creation form to overflow, so its scroll position can be proven below.
  await page.setViewportSize({ width: 1280, height: 540 });
  await page.goto("/books/book-1?tab=kanban");
  const heading = page.getByRole("heading", { name: "Synthetic book" });
  await expect(heading).toBeVisible();
  const header = page.locator("main > header");
  const before = await page.evaluate(() => {
    const rect = document.querySelector("main > header")!.getBoundingClientRect();
    return { viewportHeight: innerHeight, documentHeight: document.documentElement.scrollHeight,
      viewportWidth: innerWidth, clientWidth: document.documentElement.clientWidth,
      headerHeight: rect.height, headerWidth: rect.width };
  });
  console.log("synthetic layout baseline", before);
  expect(before.documentHeight).toBeLessThanOrEqual(before.viewportHeight);
  await page.getByRole("button", { name: "Personagens" }).click();
  await page.getByRole("button", { name: "Novo personagem" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo personagem", exact: true });
  await expect(dialog).toBeVisible();
  const name = dialog.getByRole("textbox", { name: "Nome", exact: true });
  await name.fill("Rascunho sintético");
  await name.focus();
  const formScroll = dialog.locator("[data-character-form-scroll]");
  await expect(formScroll).toBeVisible();
  await expect.poll(() => formScroll.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(30);
  const scrollBefore = await formScroll.evaluate(element => { element.scrollTop = 100; return element.scrollTop; });
  expect(scrollBefore).toBeGreaterThan(0);
  await name.evaluate(element => { (window as unknown as { savedInput: Element }).savedInput = element; });
  await page.evaluate(() => {
    (window as unknown as { shifts: number }).shifts = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) (window as unknown as { shifts: number }).shifts += shift.value;
      }
    }).observe({ type: "layout-shift", buffered: false });
  });
  await header.evaluate(element => { (window as unknown as { savedHeader: Element }).savedHeader = element; });
  const other = await context.newPage();
  await other.goto("about:blank");
  await other.bringToFront();
  // Headless Chromium may keep both pages focused. Dispatch the missing browser event in that case;
  // human QA in the Docker image still needs a real desktop/window switch.
  if (!await page.evaluate(() => document.documentElement.classList.contains("session-shield"))) {
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("session-shield"))).toBe(true);
  await page.bringToFront();
  if (sessionCalls === 1) await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => sessionCalls).toBe(2);
  await expect(heading).toBeHidden();
  expect(await page.locator("[data-session-protected]").evaluate(element => getComputedStyle(element).opacity)).toBe("0");
  expect(await page.locator("[data-session-protected]").getAttribute("inert")).not.toBeNull();
  await page.screenshot({ path: "/tmp/iwrite341-protected-blocked.png" });
  release();
  await expect(heading).toBeVisible();
  await expect(name).toHaveValue("Rascunho sintético");
  expect(await name.evaluate(element => element === (window as unknown as { savedInput: Element }).savedInput)).toBe(true);
  await expect(name).toBeFocused();
  expect(await formScroll.evaluate(element => element.scrollTop)).toBe(scrollBefore);
  expect(await header.evaluate(element => element === (window as unknown as { savedHeader: Element }).savedHeader)).toBe(true);
  const after = await header.boundingBox();
  expect(after?.height).toBe(before.headerHeight);
  expect(after?.width).toBe(before.headerWidth);
  expect(await page.evaluate(() => (window as unknown as { shifts: number }).shifts)).toBe(0);
  await other.close();
});

test("book revocation stays blocked on retry even when the session remains valid", async ({ page }) => {
  test.setTimeout(45_000);
  const session = { draftScope: "synthetic-scope", user: { displayName: "Synthetic", email: "synthetic@example.test" },
    activeWorkspace: { name: "Synthetic workspace", role: "OWNER" } };
  let revoked = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: session, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    if (path === "/api/books/book-1") {
      if (revoked) return route.fulfill({ status: 403, json: { error: "Forbidden" }, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
      return route.fulfill({ json: { id: "book-1", title: "Synthetic private book", status: "WRITING",
        relationship: "OWNER", role: null, capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] }, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    }
    if (path === "/api/books/book-1/outline") return route.fulfill({ json: {
      id: "book-1", title: "Synthetic private book", status: "WRITING", wordCount: 0, sections: [],
    }, headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
    return route.fulfill({ json: [], headers: { "X-IWrite-Session-Scope": "synthetic-scope" } });
  });
  await page.goto("/books/book-1?tab=kanban");
  await expect(page.getByRole("heading", { name: "Synthetic private book" })).toBeVisible();
  revoked = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const retry = page.getByRole("button", { name: "Tentar novamente" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Synthetic private book")).not.toBeVisible();
  await retry.click();
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Synthetic private book")).not.toBeVisible();
});

test("a book response from another account cannot be displayed under the old session", async ({ page }) => {
  test.setTimeout(30_000);
  const session = { draftScope: "synthetic-scope-a", user: { displayName: "Synthetic A", email: "a@example.test" },
    activeWorkspace: { name: "Synthetic", role: "OWNER" } };
  let swapped = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    const scope = swapped && path === "/api/books/book-1" ? "synthetic-scope-b" : "synthetic-scope-a";
    const headers = { "X-IWrite-Session-Scope": scope };
    if (path === "/api/auth/me") return route.fulfill({ json: session, headers });
    if (path === "/api/books/book-1") return route.fulfill({ headers, json: { id: "book-1", title: "Synthetic A book",
      status: "WRITING", relationship: "OWNER", role: null, capabilities: ["READ_MANUSCRIPT"], contextualCapabilities: [] } });
    if (path === "/api/books/book-1/outline") return route.fulfill({ headers, json: {
      id: "book-1", title: "Synthetic A book", status: "WRITING", wordCount: 0, sections: [],
    } });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto("/books/book-1?tab=kanban");
  await expect(page.getByRole("heading", { name: "Synthetic A book" })).toBeVisible();
  swapped = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Synthetic A book")).not.toBeVisible();
});

for (const scenario of [
  { name: "Localizações", tab: "locations", create: "Nova localização", field: "Nome" },
  { name: "Itens", tab: "items", create: "Novo item", field: "Nome" },
  { name: "Caderno", tab: "notebook", create: "Nova nota", field: "Título" },
] as const) {
  test(`${scenario.name} keeps its form and focus after session validation`, async ({ page }) => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const headers = { "X-IWrite-Session-Scope": "synthetic-scope" };
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") {
        calls += 1;
        if (calls > 1) await gate;
        return route.fulfill({ headers, json: { draftScope: "synthetic-scope",
          user: { displayName: "Synthetic", email: "synthetic@example.test" },
          activeWorkspace: { name: "Synthetic", role: "OWNER" } } });
      }
      if (path === "/api/books/book-1") return route.fulfill({ headers, json: { id: "book-1", title: "Synthetic book",
        status: "WRITING", relationship: "OWNER", role: null, capabilities: ["READ_MANUSCRIPT", "READ_NOTEBOOK"], contextualCapabilities: [] } });
      if (path === "/api/books/book-1/outline") return route.fulfill({ headers, json: {
        id: "book-1", title: "Synthetic book", status: "WRITING", wordCount: 0, sections: [] } });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto(`/books/book-1?tab=${scenario.tab}`);
    await page.getByRole("button", { name: scenario.create }).click();
    const field = page.getByLabel(scenario.field, { exact: true });
    await field.fill("Rascunho sintético");
    await field.focus();
    await field.evaluate(element => { (window as unknown as { savedField: Element }).savedField = element; });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => calls).toBe(2);
    expect(await page.locator("[data-session-protected]").evaluate(element => getComputedStyle(element).opacity)).toBe("0");
    release();
    await expect.poll(() => page.locator("[data-session-protected]").evaluate(element => getComputedStyle(element).opacity)).toBe("1");
    await expect(field).toHaveValue("Rascunho sintético");
    await expect(field).toBeFocused();
    expect(await field.evaluate(element => element === (window as unknown as { savedField: Element }).savedField)).toBe(true);
  });
}

for (const mode of ["editor", "planning", "focus"] as const) {
  test(`${mode} keeps the mounted scene through session validation`, async ({ page }) => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const headers = { "X-IWrite-Session-Scope": "synthetic-scope" };
    const scene = { id: "scene-1", bookId: "book-1", chapterId: "chapter-1", title: "Cena sintética", summary: null,
      contentJson: '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Texto sintético"}]}]}',
      contentText: "Texto sintético", status: "DRAFT", sortOrder: 0, wordCount: 2, contentRevision: 1, canEditContent: true,
      goal: null, conflict: null, outcome: null, planningNotes: null, povCharacter: null, mainLocation: null,
      participantCharacters: [], items: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" };
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/auth/me") {
        calls += 1;
        if (calls > 1) await gate;
        return route.fulfill({ headers, json: { draftScope: "synthetic-scope", user: { displayName: "Synthetic", email: "synthetic@example.test" },
          activeWorkspace: { name: "Synthetic", role: "OWNER" } } });
      }
      if (path === "/api/books/book-1") return route.fulfill({ headers, json: { id: "book-1", title: "Synthetic book",
        status: "WRITING", relationship: "OWNER", role: null,
        capabilities: ["READ_MANUSCRIPT", "MUTATE_MANUSCRIPT_STRUCTURE", "READ_CANONICAL_PLANNING", "EDIT_CANONICAL_PLANNING"], contextualCapabilities: [] } });
      if (path === "/api/books/book-1/outline") return route.fulfill({ headers, json: { id: "book-1", title: "Synthetic book", status: "WRITING", wordCount: 2,
        sections: [{ id: "section-1", title: "Parte", type: "PART", sortOrder: 0, wordCount: 2,
          chapters: [{ id: "chapter-1", title: "Capítulo", summary: null, sortOrder: 0, wordCount: 2,
            scenes: [{ id: "scene-1", title: "Cena sintética", status: "DRAFT", sortOrder: 0, wordCount: 2, planningGaps: [] }] }] }] } });
      if (path === "/api/scenes/scene-1") return route.fulfill({ headers, json: scene });
      return route.fulfill({ headers, json: [] });
    });
    await page.goto("/books/book-1?sceneId=scene-1");
    await expect(page.getByRole("heading", { name: "Cena sintética" })).toBeVisible();
    if (mode === "planning") await page.getByRole("button", { name: "Expandir planejamento da cena" }).click();
    if (mode === "focus") {
      await page.getByRole("button", { name: "Modo foco", exact: true }).click();
      await expect(page.getByRole("button", { name: "Sair do foco", exact: true })).toBeVisible();
      const account = page.getByLabel("Conta de Synthetic no workspace Synthetic");
      await account.click();
      await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Fechar conta" }).click();
    }
    const field = mode === "planning" ? page.getByRole("textbox", { name: "Objetivo", exact: true }) : page.getByTestId("scene-content-editor");
    await field.fill(mode === "planning" ? "Objetivo sintético" : "Texto editado sintético");
    await expect(field).toBeFocused();
    await field.evaluate(element => { (window as unknown as { savedField: Element }).savedField = element; });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => calls).toBe(2);
    release();
    await expect.poll(() => page.locator("[data-session-protected]").evaluate(element => getComputedStyle(element).opacity)).toBe("1");
    if (mode === "planning") await expect(field).toHaveValue("Objetivo sintético");
    else await expect(field).toContainText("Texto editado sintético");
    await expect(field).toBeFocused();
    expect(await field.evaluate(element => element === (window as unknown as { savedField: Element }).savedField)).toBe(true);
  });
}
