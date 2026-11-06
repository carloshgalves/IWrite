import { expect, test } from "@playwright/test";

test("workspace layout and instance stay stable through delayed session validation", async ({ page, context }) => {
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
      await route.fulfill({ json: session });
    } else if (path === "/api/books/book-1") {
      await route.fulfill({ json: book });
    } else if (path === "/api/books/book-1/outline") {
      await route.fulfill({ json: { id: "book-1", title: "Synthetic book", status: "WRITING", wordCount: 0, sections: [] } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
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
  const name = page.getByLabel("Nome");
  await name.fill("Rascunho sintético");
  await name.focus();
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
  expect(await header.evaluate(element => element === (window as unknown as { savedHeader: Element }).savedHeader)).toBe(true);
  const after = await header.boundingBox();
  expect(after?.height).toBe(before.headerHeight);
  expect(after?.width).toBe(before.headerWidth);
  expect(await page.evaluate(() => (window as unknown as { shifts: number }).shifts)).toBe(0);
  await other.close();
});
