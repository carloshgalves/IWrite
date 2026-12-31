import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 375, height: 420 } });

test("library scrolls from the keyboard and keeps its place on the way back from a book", async ({ page }) => {
  await page.goto("/library");
  const openBook = page.getByRole("link", { name: "Abrir workspace" }).last();
  await expect(openBook).toBeVisible();

  // Nothing has been clicked or focused yet.
  await page.keyboard.press("PageDown");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await openBook.scrollIntoViewIfNeeded();
  const position = await page.evaluate(() => window.scrollY);
  expect(position).toBeGreaterThan(0);
  await openBook.click();
  await page.waitForURL("**/books/**");
  await expect(page.getByRole("navigation", { name: "Navegação do livro" })).toBeVisible();
  await page.goBack();
  await expect(openBook).toBeVisible();
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - position)).toBeLessThan(5);
});

test("a long account name stays readable on a narrow screen", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const session = await response.json();
    session.user.displayName = "Maria Aparecida dos Santos Albuquerque";
    session.activeWorkspace.name = "Espaço de escrita da família Albuquerque";
    await route.fulfill({ response, json: session });
  });
  await page.goto("/library");
  const identity = page.getByRole("banner").getByRole("paragraph");
  await expect(identity).toContainText("Espaço de escrita da família Albuquerque");
  expect(await identity.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Sair" })).toBeInViewport({ ratio: 1 });
});
