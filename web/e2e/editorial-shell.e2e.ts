import { expect, test, type Page } from "@playwright/test";

// Browser-only shell contract. Every API response is synthetic; no database or account is used.
const headers = { "X-IWrite-Session-Scope": "synthetic-shell-scope" };
const book = { id: "shell-book", title: "Livro sintético com título longo para testar o breadcrumb", status: "WRITING",
  relationship: "OWNER", role: null, capabilities: ["READ_MANUSCRIPT", "EXPORT_MANUSCRIPT"], contextualCapabilities: [] };

async function mockWorkspace(page: Page, options: { outlineGate?: Promise<void>; bookGate?: Promise<void>; count?: () => number; onSessionRequest?: () => Promise<void> } = {}) {
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") {
      await options.onSessionRequest?.();
      return route.fulfill({ headers, json: {
        draftScope: "synthetic-shell-scope", user: { displayName: "Autora sintética", email: "shell@example.invalid" },
        activeWorkspace: { name: "Workspace sintético", role: "OWNER" },
      } });
    }
    if (path === "/api/books/shell-book") {
      await options.bookGate;
      return route.fulfill({ headers, json: book });
    }
    if (path === "/api/books/shell-book/outline") {
      await options.outlineGate;
      return route.fulfill({ headers, json: { id: book.id, title: book.title, status: book.status, wordCount: options.count?.() ?? 0, sections: [] } });
    }
    return route.fulfill({ headers, json: [] });
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1280, height: 720 },
  { width: 820, height: 540 },
  { width: 720, height: 450 },
  // Equivalent CSS viewport reflow at 200% browser zoom of 820 × 540.
  { width: 410, height: 270 },
  { width: 320, height: 540 },
]) {
  test(`keyboard reaches every destination without page overflow at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockWorkspace(page);
    await page.goto("/books/shell-book?tab=characters&source=synthetic");
    const title = page.getByRole("navigation", { name: "Localização no workspace" }).getByRole("heading", { name: book.title });
    await expect(title).toBeVisible();
    // A few pixels already count as visible; the title must keep enough room to identify the book.
    expect((await title.boundingBox())!.width).toBeGreaterThanOrEqual(120);
    const header = page.locator("main > header");
    if (viewport.width === 1440) {
      const box = await header.boundingBox();
      expect(box!.y).toBe(0);
      expect(box!.height).toBeLessThanOrEqual(64);
      console.log("1440px compact book shell", { height: box!.height, top: box!.y });
    }
    const account = page.getByLabel("Conta de Autora sintética no workspace Workspace sintético");
    await account.focus();
    await page.keyboard.press("Enter");
    const logout = page.getByRole("button", { name: "Sair", exact: true });
    await expect(logout).toBeInViewport();
    await expect(page.getByText("Workspace sintético", { exact: true })).toBeVisible();
    const accountPanel = await logout.locator("..").boundingBox();
    expect(accountPanel!.x).toBeGreaterThanOrEqual(0);
    expect(accountPanel!.x + accountPanel!.width).toBeLessThanOrEqual(viewport.width);
    expect(accountPanel!.y + accountPanel!.height).toBeLessThanOrEqual(viewport.height);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeHidden();
    await expect(account).toBeFocused();
    const navigation = page.getByRole("navigation", { name: "Navegação do livro" });
    const labels = ["Visão geral", "Storyboard", "Kanban", "Cenas", "Personagens", "Localizações", "Itens", "Caderno"];
    await navigation.getByRole("button", { name: labels[0], exact: true }).focus();
    for (let index = 0; index < labels.length; index += 1) {
      const button = navigation.getByRole("button", { name: labels[index], exact: true });
      await expect(button).toBeFocused();
      // Wait for the focused destination to be fully inside the controlled overflow rail.
      await expect.poll(async () => {
        const box = await button.boundingBox();
        return box !== null && box.x >= 0 && box.x + box.width <= viewport.width;
      }).toBe(true);
      if (index < labels.length - 1) await page.keyboard.press("Tab");
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/tab=notebook/);
    await expect(page).toHaveURL(/source=synthetic/);
    await expect(navigation.getByRole("button", { name: "Caderno", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(navigation.getByRole("button", { name: "Caderno", exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `/tmp/iwrite-issue-349-shell-${viewport.width}.png` });

    await page.getByRole("button", { name: "Exportar manuscrito", exact: true }).click();
    const submit = page.getByRole("button", { name: "Baixar manuscrito" });
    await expect(submit).toBeVisible();
    const popover = await submit.locator("xpath=../..").boundingBox();
    expect(popover!.x).toBeGreaterThanOrEqual(0);
    expect(popover!.x + popover!.width).toBeLessThanOrEqual(viewport.width);
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport();
    await submit.focus();
    await page.keyboard.press("Escape");
    await expect(submit).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exportar manuscrito", exact: true })).toBeFocused();
  });
}

test("loading, confirmed zero and one million preserve shell geometry through refresh and focus", async ({ page }) => {
  let releaseOutline!: () => void;
  let releaseBook!: () => void;
  let releaseSession!: () => void;
  const sessionGate = new Promise<void>(resolve => { releaseSession = resolve; });
  let sessionRequests = 0;
  let blockSession = false;
  let count = 0;
  await mockWorkspace(page, {
    outlineGate: new Promise<void>(resolve => { releaseOutline = resolve; }),
    bookGate: new Promise<void>(resolve => { releaseBook = resolve; }),
    count: () => count,
    onSessionRequest: async () => {
      sessionRequests += 1;
      if (blockSession) await sessionGate;
    },
  });
  await page.goto("/books/shell-book?tab=characters");
  const counter = page.getByTestId("book-word-count");
  await expect(counter).toHaveText("— palavras");
  const before = await counter.boundingBox();
  const header = page.locator("main > header");
  const headerBefore = await header.boundingBox();
  await expect(page.getByText(book.title, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Exportar manuscrito", exact: true })).toHaveCount(0);
  releaseOutline();
  releaseBook();
  await expect(counter).toHaveText("0 palavras");
  expect(await counter.boundingBox()).toEqual(before);
  expect(await header.boundingBox()).toEqual(headerBefore);
  await page.getByRole("button", { name: "Novo personagem" }).click();
  const name = page.getByLabel("Nome", { exact: true });
  await name.fill("Rascunho sintético");
  const original = await name.elementHandle();
  await name.evaluate(element => (element as HTMLInputElement).setSelectionRange(2, 5));
  count = 1000000;
  expect(sessionRequests).toBe(1);
  blockSession = true;
  const protectedRoot = page.locator("[data-session-protected]");
  const veil = page.locator("[data-session-veil]");
  await expect(veil).toBeHidden();
  try {
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });
    await expect.poll(() => sessionRequests).toBe(2);
    await expect(page.locator("html")).toHaveClass(/session-shield/);
    // The neutral stand-in covers the whole window in the theme colour and names no private data.
    await expect(veil).toBeVisible();
    await expect(veil).toHaveText("IWritePágina protegida enquanto a sessão é confirmada.");
    expect(await veil.evaluate(element => { const box = element.getBoundingClientRect(), style = getComputedStyle(element); return [box.width === innerWidth, box.height === innerHeight, style.opacity, style.backgroundColor]; })).toEqual([true, true, "1", "rgb(248, 243, 236)"]);
    await expect(protectedRoot).toHaveAttribute("inert", "");
    await expect(protectedRoot).toHaveAttribute("aria-hidden", "true");
    expect(await protectedRoot.evaluate(element => getComputedStyle(element).opacity)).toBe("0");
    expect(await original!.evaluate(element => element.isConnected)).toBe(true);
  } finally {
    releaseSession();
  }
  await expect(protectedRoot).not.toHaveAttribute("inert");
  await expect(protectedRoot).not.toHaveAttribute("aria-hidden");
  await expect(page.locator("html")).not.toHaveClass(/session-shield/);
  await expect(veil).toBeHidden();
  // Session revalidation preserves the last confirmed count until the outline is refreshed.
  expect(await protectedRoot.evaluate(element => getComputedStyle(element).opacity)).toBe("1");
  await expect(counter).toHaveText("0 palavras");
  expect(await counter.boundingBox()).toEqual(before);
  expect(await header.boundingBox()).toEqual(headerBefore);
  expect(await name.evaluate((element, saved) => element === saved, original)).toBe(true);
  await expect(name).toBeFocused();
  expect(await name.evaluate(element => [(element as HTMLInputElement).selectionStart, (element as HTMLInputElement).selectionEnd])).toEqual([2, 5]);
  await page.reload();
  await expect(counter).toHaveText("1.000.000 palavras");
  expect(await counter.boundingBox()).toEqual(before);
});
