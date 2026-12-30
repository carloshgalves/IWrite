import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { measureHeaderElement } from "./helpers/header-geometry";

const destinations = ["Visão geral", "Storyboard", "Kanban", "Cenas", "Personagens", "Localizações", "Itens", "Caderno"];

// Real session and Book on the fresh host E2E stack. No auth routes or focus events are mocked.
test("book title and keyboard controls stay visible across the header breakpoint and reload", async ({ page }, testInfo) => {
  // It checks many widths and takes close to the default 30 s even when nothing is wrong.
  test.setTimeout(90_000);
  const title = `Synthetic responsive book ${Date.now()}`;
  await page.goto("/library");
  await page.getByPlaceholder("Ex.: A cidade de vidro").fill(title);
  await page.getByRole("button", { name: "Criar livro", exact: true }).click();
  await page.getByRole("article").filter({ hasText: title }).getByRole("link", { name: "Abrir workspace" }).click();
  await expect(page).toHaveURL(/\/books\/[^/?#]+(?:[?#]|$)/);

  // 640 CSS px also covers reflow for a 1280px viewport at 200% zoom; human real-zoom QA remains separate.
  for (const width of [1279, 1280, 1281, 1440, 640]) {
    await page.setViewportSize({ width, height: 720 });
    for (const state of ["resized", "reloaded"]) {
      const checkpoint = `${width}-${state}`;
      await test.step(checkpoint, async () => {
        try {
          if (state === "reloaded") await page.reload();
          await assertHeader(page, testInfo, title, checkpoint);
        } catch (error) {
          // Keep action errors red too, while allowing later breakpoints to collect their own evidence.
          expect.soft(error, `${checkpoint}: header interaction could not finish`).toBeUndefined();
          await page.keyboard.press("Escape");
        }
      });
    }
  }
  // Soft failures above accumulate; a later passing checkpoint never clears an earlier violation.
  expect(testInfo.errors, "Every header checkpoint must pass").toHaveLength(0);
});

async function measureHeader(header: Locator) {
  return header.evaluate(measureHeaderElement);
}

async function assertHeader(page: Page, testInfo: TestInfo, title: string, checkpoint: string) {
  const header = page.locator("main > header");
  const heading = header.getByRole("heading", { name: title, exact: true, level: 1 });
  const account = header.getByLabel(/^Conta de /);
  const samples: Array<{ phase: string; geometry: Awaited<ReturnType<typeof measureHeader>> }> = [];
  const capture = async (phase: string) => {
    const geometry = await measureHeader(header);
    samples.push({ phase, geometry });
    return geometry;
  };
  const focusedScreenshot = async (phase: string) => {
    // Header-only evidence: mask the account and Book title even on this synthetic test Book.
    // Capturing the visible header preserves the focused control and its surrounding clip.
    await testInfo.attach(`header-focused-${checkpoint}-${phase}`, {
      body: await header.screenshot({ mask: [heading, account] }), contentType: "image/png",
    });
  };

  try {
    // Capture before any assertion: a hidden/collapsed title must still leave numerical evidence.
    await capture("before-readiness");
    await expect.soft(account, checkpoint).toBeVisible();
    await expect.soft(heading, checkpoint).toHaveText(title);
    const geometry = await capture("ready");
    await expect.soft(heading, checkpoint).toBeVisible();
    await expect.soft(heading, checkpoint).toBeInViewport();
    expect.soft(geometry.shielded, `${checkpoint}: session shield`).toBe(false);
    for (const key of ["title", "breadcrumb", "context", "header"] as const) {
      const box = geometry[key];
      expect.soft(box?.width, `${checkpoint}: ${key} width`).toBeGreaterThan(0);
      expect.soft(box?.height, `${checkpoint}: ${key} height`).toBeGreaterThan(0);
    }
    expect.soft(geometry.viewport.scrollWidth, `${checkpoint}: page overflow`).toBeLessThanOrEqual(geometry.viewport.width);

    // Establish the start, then use real Tab events for every destination. Focus handlers scroll the rail.
    await header.getByRole("link", { name: "Workspace", exact: true }).focus();
    const navigation = header.getByRole("navigation", { name: "Navegação do livro" });
    for (const label of destinations) {
      await capture(`before-Tab-to-${label}`);
      await page.keyboard.press("Tab");
      await capture(`after-Tab-to-${label}`);
      const destination = navigation.getByRole("button", { name: label, exact: true });
      await expect.soft(destination, `${checkpoint}: ${label}`).toBeFocused();
      await expect.soft(destination, `${checkpoint}: ${label}`).toBeVisible();
      await expect.soft(destination, `${checkpoint}: ${label}`).toBeInViewport();
      const focused = await capture(`checked-Tab-to-${label}`);
      // Initially offscreen buttons are valid in this overflow-x:auto rail. After real Tab focus,
      // native scrolling must expose the whole control and its external focus ring.
      expect.soft(focused.focus.navigationIndex, `${checkpoint}: ${label} focused index`).toBe(destinations.indexOf(label));
      expect.soft(focused.focusedButton?.width, `${checkpoint}: ${label} width`).toBeGreaterThan(0);
      expect.soft(focused.focusedButton?.height, `${checkpoint}: ${label} height`).toBeGreaterThan(0);
      for (const edge of ["left", "right", "top", "bottom"] as const) {
        expect.soft(focused.focusedInsets?.[edge], `${checkpoint}: ${label} ${edge} inset; see header geometry`).toBeGreaterThanOrEqual(0);
        expect.soft(focused.focusedContent?.outlineInsets[edge], `${checkpoint}: ${label} focus outline ${edge} inset`).toBeGreaterThanOrEqual(0);
      }
      expect.soft(focused.focusedContent?.outline, `${checkpoint}: ${label} visible focus ring`).toEqual({ width: "2px", offset: "2px", style: "solid" });
      // Keep the strict verdict above on the original post-Tab sample. A second native
      // scroll is diagnostic only and cannot erase a failure or move focus programmatically.
      const beforeScroll = await capture(`before-native-scroll-to-${label}`);
      const needsScreenshot = [...Object.values(beforeScroll.focusedInsets ?? {}), ...Object.values(beforeScroll.focusedContent?.outlineInsets ?? {})].some(inset => inset < 0);
      if (needsScreenshot) await focusedScreenshot(`before-native-scroll-${destinations.indexOf(label)}`);
      await destination.evaluate(element => element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" }));
      const afterScroll = await capture(`after-native-scroll-to-${label}`);
      for (const edge of ["left", "right", "top", "bottom"] as const) {
        expect.soft(afterScroll.focusedInsets?.[edge], `${checkpoint}: ${label} ${edge} inset after native scroll`).toBeGreaterThanOrEqual(0);
        expect.soft(afterScroll.focusedContent?.outlineInsets[edge], `${checkpoint}: ${label} focus outline ${edge} inset after native scroll`).toBeGreaterThanOrEqual(0);
      }
      if (needsScreenshot) await focusedScreenshot(`after-native-scroll-${destinations.indexOf(label)}`);
      else if (label === "Caderno" || label === "Localizações") await focusedScreenshot(`contained-native-scroll-${destinations.indexOf(label)}`);
      await expect.soft(destination, `${checkpoint}: ${label} remains focused after native scroll`).toBeFocused();
    }
    await capture("before-Tab-to-export");
    await page.keyboard.press("Tab");
    await capture("after-Tab-to-export");
    const exportButton = header.getByRole("button", { name: "Exportar manuscrito", exact: true });
    await expect.soft(exportButton, checkpoint).toBeFocused();
    await expect.soft(exportButton, checkpoint).toBeInViewport();
    await expect.soft(exportButton, checkpoint).toBeEnabled();
    await page.keyboard.press("Enter");
    await expect.soft(page.getByRole("button", { name: "Baixar manuscrito", exact: true }), checkpoint).toBeVisible();
    await page.keyboard.press("Escape");
    await expect.soft(exportButton, checkpoint).toBeFocused();
    await capture("before-Tab-to-account");
    await page.keyboard.press("Tab");
    await capture("after-Tab-to-account");
    await expect.soft(account, checkpoint).toBeFocused();
    await expect.soft(account, checkpoint).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect.soft(page.getByRole("button", { name: "Sair", exact: true }), checkpoint).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect.soft(account, checkpoint).toBeFocused();
    await expect.soft(heading, checkpoint).toBeVisible();
  } finally {
    // Only geometry and fixed phase names; never serialize title, account data, DOM, cookies or manuscript.
    await testInfo.attach(`header-geometry-${checkpoint}`, {
      body: JSON.stringify(samples, null, 2), contentType: "application/json",
    });
    if (await header.isVisible()) {
      await testInfo.attach(`header-${checkpoint}`, { body: await header.screenshot({ mask: [heading, account] }), contentType: "image/png" });
    }
  }
}
