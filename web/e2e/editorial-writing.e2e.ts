import { expect, test } from "@playwright/test";

test("Editorial controls preserve a long selection, scroll and editor identity", async ({ page }) => {
  await page.goto("/editorial");
  const editor = page.getByTestId("scene-content-editor");
  const scrollport = page.getByTestId("editorial-scrollport");
  const paragraph = editor.locator("p").nth(80);
  await expect(paragraph).toContainText("Parágrafo sintético 81");
  await paragraph.scrollIntoViewIfNeeded();
  const scrollBefore = await scrollport.evaluate(element => element.scrollTop);
  expect(scrollBefore).toBeGreaterThan(100);
  await paragraph.evaluate(element => {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 9);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.getByRole("button", { name: "Negrito", exact: true }).click();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("Parágrafo");
  await expect(paragraph.locator("strong")).toHaveText("Parágrafo");
  await expect(page.getByRole("button", { name: "Negrito", pressed: true })).toBeVisible();
  expect(Math.abs(await scrollport.evaluate(element => element.scrollTop) - scrollBefore)).toBeLessThan(12);

  await page.getByRole("button", { name: "Salvar agora", exact: true }).click();
  const status = page.getByRole("status", { name: "Estado do salvamento" });
  await expect(status).toHaveText("Salvando...");
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("Parágrafo");
  await page.getByRole("button", { name: "Simular erro" }).click();
  await expect(status).toHaveText("Erro ao salvar");
  await expect(paragraph.locator("strong")).toHaveText("Parágrafo");
  await page.getByRole("button", { name: "Simular confirmação" }).click();
  await expect(status).toHaveText("Salvo");

  await editor.evaluate(element => { element.dataset.identity = "original"; });
  const fontBefore = await editor.evaluate(element => getComputedStyle(element).fontFamily);
  await page.getByRole("button", { name: "Modo foco", exact: true }).click();
  await expect(editor).toHaveAttribute("data-identity", "original");
  expect(await editor.evaluate(element => getComputedStyle(element).fontFamily)).toBe(fontBefore);
  await page.getByRole("button", { name: "Sair do foco", exact: true }).click();
  await expect(editor).toHaveAttribute("data-identity", "original");
});

for (const width of [1440, 820, 410, 320]) {
  test(`writing controls reflow at ${width}px without page overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/editorial");
    const editor = page.getByTestId("scene-content-editor");
    await expect(editor.locator("p")).toHaveCount(120);
    const toolbar = page.getByRole("toolbar", { name: "Ferramentas de escrita" });
    const save = toolbar.getByRole("button", { name: "Salvar agora", exact: true });
    const status = page.getByRole("status", { name: "Estado do salvamento" });
    await page.getByRole("button", { name: "Simular erro" }).click();
    await expect(status).toHaveText("Erro ao salvar");
    expect(await status.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(save).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const buttonBounds = await save.boundingBox();
    const toolbarBounds = await toolbar.boundingBox();
    expect(buttonBounds!.x + buttonBounds!.width).toBeLessThanOrEqual(toolbarBounds!.x + toolbarBounds!.width);
    // Tab reaches the save action after the last enabled formatting control;
    // undo/redo are disabled on this pristine document.
    const justify = toolbar.getByRole("button", { name: "Justificar", exact: true });
    await justify.focus();
    await expect(justify).toBeInViewport();
    await page.keyboard.press("Tab");
    await expect(save).toBeFocused();
    await expect(save).toBeInViewport();
    await page.screenshot({ path: `../target/issue-355/editorial-writing-${width}.png` });
  });
}
