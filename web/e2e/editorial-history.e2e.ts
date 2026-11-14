import { expect, test, type Locator } from "@playwright/test";
import { sceneForPlanning } from "../src/test/fixtures";

const contentText = Array.from({ length: 120 }, (_, i) => `Parágrafo sintético ${i + 1} para histórico.`).join("\n");
const versions = Array.from({ length: 24 }, (_, i) => ({
  id: `version-${i}`, sceneId: "synthetic-history", originalSceneId: "synthetic-history",
  sceneTitleSnapshot: "Cena sintética", source: "MANUAL_SAVE", wordCount: 120,
  createdAt: "2026-11-13T10:00:00Z", contentTextPreview: `Prévia sintética ${i} ${"palavra".repeat(40)}`,
}));

test.beforeEach(async ({ page }) => {
  await page.route("**/api/scenes/**", async route => {
    expect(route.request().method()).toBe("GET");
    const path = new URL(route.request().url()).pathname;
    const id = path.split("/").at(-1);
    const json = path.endsWith("/versions") ? { items: versions, page: 0, size: 24, hasNext: false }
      : path.includes("/versions/") ? { ...versions.find(version => version.id === id), contentJson: null, contentText }
        : { ...sceneForPlanning, id: "synthetic-history", contentJson: null, contentText, contentRevision: 3 };
    await route.fulfill({ json });
  });
});

test("native history traps keyboard focus and returns to the scene without changing its range or scroll", async ({ page }) => {
  await page.goto("/history");
  const editor = page.getByTestId("scene-content-editor");
  await expect(editor.locator("p")).toHaveCount(120);
  const paragraph = editor.locator("p").nth(80);
  await paragraph.scrollIntoViewIfNeeded();
  await editor.evaluate(element => { element.dataset.identity = "original"; element.focus({ preventScroll: true }); });
  await paragraph.evaluate(element => {
    const selection = window.getSelection()!;
    selection.setBaseAndExtent(element.firstChild!, 0, element.firstChild!, 9);
    document.dispatchEvent(new Event("selectionchange"));
  });
  const scrollport = page.getByTestId("scene-scrollport");
  const scroll = await scrollport.evaluate(element => element.scrollTop);
  expect(scroll).toBeGreaterThan(100);
  const opener = page.getByRole("button", { name: "Histórico", exact: true });
  await opener.evaluate(element => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Histórico da cena" });
  const close = dialog.getByRole("button", { name: "Fechar" });
  const restore = dialog.getByRole("button", { name: "Restaurar versao" });
  // Capture actual browser focus and tab stops without moving focus or exposing
  // preview/manuscript text. Keep this evidence even when a boundary assertion fails.
  async function expectFocus(target: Locator, phase: string) {
    const state = await page.evaluate(() => {
      const modal = document.querySelector("dialog");
      const active = document.activeElement;
      const stops = Array.from(modal?.querySelectorAll<HTMLElement>("button, [tabindex]") ?? []);
      return {
        open: modal?.open ?? false,
        modal: modal?.matches(":modal") ?? false,
        documentFocused: document.hasFocus(),
        activeTag: active?.tagName,
        activeId: active?.id,
        insideDialog: modal?.contains(active) ?? false,
        activeIndex: stops.indexOf(active as HTMLElement),
        stops: stops.map(element => ({
          tag: element.tagName, role: element.getAttribute("role"),
          tabIndex: element.tabIndex, disabled: element.matches(":disabled"),
          blocked: Boolean(element.closest("[hidden], [inert]")),
        })),
      };
    });
    await test.info().attach(`history-focus-${phase}`, { body: JSON.stringify(state, null, 2), contentType: "application/json" });
    await expect(target).toBeFocused();
  }
  await expect(restore).toBeEnabled();
  await expectFocus(close, "opened");
  await page.keyboard.press("Shift+Tab");
  await expectFocus(restore, "reverse-boundary");
  await page.keyboard.press("Tab");
  await expectFocus(close, "forward-boundary");

  const list = dialog.getByRole("region", { name: "Versões da cena" });
  const preview = dialog.getByRole("region", { name: "Prévia da versão" });
  const versionButtons = list.getByRole("button");
  await expect(versionButtons).toHaveCount(versions.length);
  await page.keyboard.press("Tab");
  await expect(list).toBeFocused();
  for (let index = 0; index < versions.length; index++) {
    await page.keyboard.press("Tab");
    await expect(versionButtons.nth(index)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(preview).toBeFocused();
  await page.keyboard.press("Tab");
  await expectFocus(restore, "forward-interior");
  await page.keyboard.press("Shift+Tab");
  await expect(preview).toBeFocused();
  for (let index = versions.length - 1; index >= 0; index--) {
    await page.keyboard.press("Shift+Tab");
    await expect(versionButtons.nth(index)).toBeFocused();
  }
  await page.keyboard.press("Shift+Tab");
  await expect(list).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expectFocus(close, "reverse-interior");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expectFocus(opener, "escape-closed");
  await page.keyboard.press("Enter");
  await expect(restore).toBeEnabled();
  await expectFocus(close, "reopened");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expectFocus(opener, "button-closed");
  await expect(editor).toHaveAttribute("data-identity", "original");
  expect(Math.abs(await scrollport.evaluate(element => element.scrollTop) - scroll)).toBeLessThan(12);
  await editor.evaluate(element => element.focus({ preventScroll: true }));
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Parágrafo");
});

for (const width of [1440, 820, 410, 320]) {
  test(`history supports long previews and keyboard scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 540 });
    await page.goto("/history");
    await page.getByRole("button", { name: "Histórico", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Histórico da cena" });
    const list = dialog.getByRole("region", { name: "Versões da cena" });
    await expect(list.getByRole("button")).toHaveCount(24);
    await list.focus();
    await page.keyboard.press("PageDown");
    await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    const preview = dialog.getByRole("region", { name: "Prévia da versão" });
    await preview.focus();
    await page.keyboard.press("PageDown");
    await expect.poll(() => preview.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const restore = dialog.getByRole("button", { name: "Restaurar versao" });
    await restore.focus();
    await expect(restore).toBeInViewport();
    await page.screenshot({ path: `../target/issue-355/editorial-history-${width}.png` });
  });
}
