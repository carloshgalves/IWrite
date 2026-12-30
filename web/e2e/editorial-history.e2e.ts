import { chromium, expect, test, type Locator, type Page } from "@playwright/test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sceneForPlanning } from "../src/test/fixtures";

const contentText = Array.from({ length: 120 }, (_, i) => `Parágrafo sintético ${i + 1} para histórico.`).join("\n");
const versions = Array.from({ length: 24 }, (_, i) => ({
  id: `version-${i}`, sceneId: "synthetic-history", originalSceneId: "synthetic-history",
  sceneTitleSnapshot: "Cena sintética", source: "MANUAL_SAVE", wordCount: 120,
  createdAt: "2026-11-13T10:00:00Z", contentTextPreview: `Prévia sintética ${i} ${"palavra".repeat(40)}`,
}));

async function stubScene(page: Page) {
  await page.route("**/api/scenes/**", async route => {
    expect(route.request().method()).toBe("GET");
    const path = new URL(route.request().url()).pathname;
    const id = path.split("/").at(-1);
    const json = path.endsWith("/versions") ? { items: versions, page: 0, size: 24, hasNext: false }
      : path.includes("/versions/") ? { ...versions.find(version => version.id === id), contentJson: null, contentText }
        : { ...sceneForPlanning, id: "synthetic-history", contentJson: null, contentText, contentRevision: 3 };
    await route.fulfill({ json });
  });
}

async function stubWorkspace(page: Page) {
  await page.route("**/api/books/book-1/{characters,locations,items}", route => route.fulfill({ json: [] }));
  await page.route("**/api/books/book-1", route => route.fulfill({ json: { id: "book-1", title: "Livro sintético", relationship: "OWNER", capabilities: ["READ_MANUSCRIPT", "MUTATE_MANUSCRIPT_STRUCTURE"] } }));
  await page.route("**/api/books/book-1/outline", route => route.fulfill({ json: { id: "book-1", title: "Livro sintético", status: "WRITING", wordCount: 120, sections: [{ id: "section-1", title: "Parte sintética", type: "PART", sortOrder: 0, wordCount: 120, chapters: [{ id: "chapter-1", title: "Capítulo sintético", sortOrder: 0, wordCount: 120, scenes: [{ id: "synthetic-history", title: "Cena sintética", status: "DRAFT", sortOrder: 0, wordCount: 120 }] }] }] } }));
}

test.beforeEach(async ({ page }) => { await stubScene(page); });

for (const width of [375, 768, 1440]) test(`sidebar control shares existing headers at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await stubWorkspace(page);
  await page.goto("/workspace");
  const collapse = page.getByRole("button", { name: "Recolher estrutura" });
  const outline = page.getByRole("complementary", { name: "Esboço do livro" });
  const label = outline.getByText("Livro", { exact: true });
  const [controlBox, labelBox] = await Promise.all([collapse.boundingBox(), label.boundingBox()]);
  expect(controlBox).not.toBeNull();
  expect(labelBox).not.toBeNull();
  expect(controlBox!.y).toBeLessThan(labelBox!.y + labelBox!.height);
  const editor = page.getByTestId("scene-content-editor");
  const paragraph = editor.locator("p").nth(80);
  await paragraph.scrollIntoViewIfNeeded();
  const before = await paragraph.boundingBox();
  await editor.evaluate(element => { element.dataset.identity = "sidebar-test"; });
  await collapse.focus();
  await page.keyboard.press("Enter");
  const expand = page.getByRole("button", { name: "Expandir estrutura" });
  await expect(expand).toBeFocused();
  await expect(page.locator("main > header").getByRole("button", { name: "Expandir estrutura" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Recolher estrutura" })).toBeFocused();
  await expect(editor).toHaveAttribute("data-identity", "sidebar-test");
  await outlineAtRest(page);
  const after = await paragraph.boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(12);
});

async function outlineAtRest(page: Page) {
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter(item => item instanceof Animation && !(item instanceof CSSTransition) && !(item instanceof CSSAnimation) && item.playState === "running").length)).toBe(0);
}

/** Samples both panes on every frame of one toggle, inside the page so no frame is missed. */
async function recordToggle(page: Page, name: string) {
  return page.getByRole("button", { name }).evaluate(async button => {
    const editor = document.querySelector<HTMLElement>('[data-testid="scene-content-editor"]')!;
    const paragraph = editor.querySelectorAll("p")[80];
    const outline = document.querySelector<HTMLElement>('aside[aria-label="Esboço do livro"]')!;
    const frames: { time: number; left: number; right: number; shown: boolean; y: number; width: number }[] = [];
    const started = performance.now();
    (button as HTMLElement).click();
    while (performance.now() - started < 450) {
      await new Promise(requestAnimationFrame);
      const box = outline.getBoundingClientRect();
      frames.push({ time: performance.now() - started, left: box.left, right: box.right, shown: outline.getClientRects().length > 0, y: paragraph.getBoundingClientRect().y, width: document.documentElement.scrollWidth });
    }
    return frames;
  });
}

for (const width of [768, 1440]) test(`outline slides without moving the reading position at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await stubWorkspace(page);
  await page.goto("/workspace");
  const editor = page.getByTestId("scene-content-editor");
  await editor.locator("p").nth(80).scrollIntoViewIfNeeded();
  await editor.evaluate(element => { element.dataset.identity = "motion-test"; });
  const before = (await editor.locator("p").nth(80).boundingBox())!.y;

  const closing = await recordToggle(page, "Recolher estrutura");
  expect(closing.some(frame => frame.shown && frame.left < -20 && frame.right > 20)).toBe(true);
  expect(closing.at(-1)!.shown).toBe(false);
  const opening = await recordToggle(page, "Expandir estrutura");
  expect(opening.some(frame => frame.left < -20 && frame.right > 20)).toBe(true);
  expect(opening.at(-1)!.left).toBe(0);
  // Each toggle reflows the text once, before its first frame; nothing drifts while the panes move.
  for (const frames of [closing, opening]) {
    const heights = frames.map(frame => frame.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
    expect(Math.max(...frames.map(frame => frame.width))).toBeLessThanOrEqual(width);
  }
  expect(Math.abs(opening.at(-1)!.y - before)).toBeLessThan(12);
  await outlineAtRest(page);
  await expect(editor).toHaveAttribute("data-identity", "motion-test");
});

test("a quick second toggle settles open and stays operable", async ({ page }) => {
  await stubWorkspace(page);
  await page.goto("/workspace");
  await page.getByRole("button", { name: "Recolher estrutura" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await outlineAtRest(page);
  const outline = page.getByRole("complementary", { name: "Esboço do livro" });
  await expect(outline).toBeVisible();
  expect((await outline.boundingBox())!.x).toBe(0);
  await expect(page.getByRole("button", { name: "Recolher estrutura" })).toBeFocused();
});

test("reduced motion switches the outline at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stubWorkspace(page);
  await page.goto("/workspace");
  await page.getByTestId("scene-content-editor").waitFor();
  const frames = await recordToggle(page, "Recolher estrutura");
  expect(frames[0].shown).toBe(false);
});

async function expectToolbarAtTop(page: Page) {
  const editor = page.getByTestId("scene-content-editor");
  const scrollport = page.getByTestId("scene-scrollport");
  const toolbar = page.getByRole("toolbar", { name: "Ferramentas de escrita" });
  await editor.locator("p").nth(80).scrollIntoViewIfNeeded();
  expect(await scrollport.evaluate(element => element.scrollTop)).toBeGreaterThan(100);
  const [viewport, controls] = await Promise.all([scrollport.boundingBox(), toolbar.boundingBox()]);
  expect(viewport).not.toBeNull();
  expect(controls).not.toBeNull();
  expect(Math.abs(controls!.y - viewport!.y)).toBeLessThanOrEqual(2);
  expect(controls!.y + controls!.height).toBeLessThanOrEqual(viewport!.y + viewport!.height);
}

test("scene toolbar leaves no visible manuscript above it during long scrolling", async ({ page }) => {
  await page.goto("/history");
  const editor = page.getByTestId("scene-content-editor");
  await editor.evaluate(element => { element.dataset.identity = "original"; });
  await expectToolbarAtTop(page);
  await page.getByRole("button", { name: "Modo foco" }).click();
  await expectToolbarAtTop(page);
  await expect(editor).toHaveAttribute("data-identity", "original");
});

test("scene toolbar remains at the scrollport edge at real 200% browser zoom", async () => {
  const temporary = mkdtempSync(join(tmpdir(), "iwrite355-zoom-"));
  const extension = join(temporary, "extension");
  mkdirSync(extension);
  writeFileSync(join(extension, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "Synthetic zoom probe", version: "1.0", permissions: ["tabs"], background: { service_worker: "background.js" } }));
  writeFileSync(join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
  let context;
  try {
    context = await chromium.launchPersistentContext(join(temporary, "profile"), {
      executablePath: process.env.E2E_BROWSER_EXECUTABLE, channel: "chromium", headless: true, viewport: { width: 1440, height: 900 },
      ignoreDefaultArgs: ["--disable-extensions"], args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const page = await context.newPage();
    await stubScene(page);
    await page.goto("http://127.0.0.1:3100/history");
    await page.bringToFront();
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
    const zoom = await worker.evaluate(async () => {
      // @ts-expect-error Chrome extension API exists in the extension worker.
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      // @ts-expect-error Chrome extension API exists in the extension worker.
      await chrome.tabs.setZoom(tab.id, 2);
      // @ts-expect-error Chrome extension API exists in the extension worker.
      return chrome.tabs.getZoom(tab.id);
    });
    expect(zoom).toBe(2);
    await expect.poll(() => page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }))).toEqual({ width: 720, dpr: 2 });
    await expectToolbarAtTop(page);
    await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    await expectToolbarAtTop(page);
  } finally {
    await context?.close();
    rmSync(temporary, { recursive: true, force: true });
  }
});

for (const native of [false, true]) {
  test(`workspace preserves long writing across sidebar and focus (${native ? "native fullscreen" : "fallback"})`, async ({ page }) => {
    if (!native) await page.addInitScript(() => { Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: undefined }); });
    await stubWorkspace(page);
    await page.route("**/api/scenes/**/content", route => route.abort("failed"));
    await page.goto("/workspace");
    const editor = page.getByTestId("scene-content-editor");
    const scrollport = page.getByTestId("scene-scrollport");
    await expect(editor.locator("p")).toHaveCount(120);
    await page.getByRole("button", { name: "Expandir planejamento da cena" }).click();
    await editor.evaluate(element => { element.dataset.identity = "original"; });
    const paragraph = editor.locator("p").nth(80);
    await paragraph.scrollIntoViewIfNeeded();
    await paragraph.click();
    await page.keyboard.press("End");
    await page.keyboard.insertText(" rascunho-sintetico");
    await expect(paragraph).toContainText("rascunho-sintetico");
    await expect.poll(() => page.evaluate(() => Object.values(localStorage).some(value => value.includes("rascunho-sintetico")))).toBe(true);
    await paragraph.evaluate(element => {
      element.closest<HTMLElement>('[contenteditable="true"]')?.focus({ preventScroll: true });
      window.getSelection()?.setBaseAndExtent(element.firstChild!, 0, element.firstChild!, 9);
      document.dispatchEvent(new Event("selectionchange"));
    });
    const before = await scrollport.evaluate(element => element.scrollTop);
    const beforeParagraph = await paragraph.boundingBox();
    await page.getByRole("button", { name: "Recolher estrutura" }).click();
    await page.getByRole("button", { name: "Expandir estrutura" }).click();
    await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    const inFocusParagraph = await paragraph.boundingBox();
    expect(Math.abs(inFocusParagraph!.y - beforeParagraph!.y)).toBeLessThan(12);
    if (native) {
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
      await page.evaluate(() => document.exitFullscreen());
      await expect(page.getByRole("button", { name: "Modo foco" })).toBeVisible();
    } else {
      await editor.evaluate(element => element.focus({ preventScroll: true }));
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Modo foco" })).toBeVisible();
    }
    await expect(editor).toHaveAttribute("data-identity", "original");
    await expect(paragraph).toContainText("rascunho-sintetico");
    expect(await page.evaluate(() => Object.values(localStorage).some(value => value.includes("rascunho-sintetico")))).toBe(true);
    await editor.evaluate(element => element.focus({ preventScroll: true }));
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Parágrafo");
    const after = await scrollport.evaluate(element => element.scrollTop);
    const afterParagraph = await paragraph.boundingBox();
    expect(Math.abs(after - before)).toBeLessThan(12);
    expect(Math.abs(afterParagraph!.y - beforeParagraph!.y)).toBeLessThan(12);
  });
}

for (const { withoutCaretApis, spanning } of [{ withoutCaretApis: false, spanning: false }, { withoutCaretApis: true, spanning: false }, { withoutCaretApis: false, spanning: true }]) test(`focus keeps the visible passage when ${spanning ? "selection spans the viewport" : `caret is offscreen and APIs are ${withoutCaretApis ? "unavailable" : "available"}`}`, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => { Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: undefined }); });
  if (withoutCaretApis) await page.addInitScript(() => {
    (window as Window & { originalCaretRange?: typeof document.caretRangeFromPoint }).originalCaretRange = document.caretRangeFromPoint.bind(document);
    Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: undefined });
    Object.defineProperty(document, "caretPositionFromPoint", { configurable: true, value: undefined });
  });
  await stubWorkspace(page);
  await page.route("**/api/scenes/synthetic-history", route => route.fulfill({ json: {
    ...sceneForPlanning, id: "synthetic-history", contentJson: null, contentRevision: 3,
    contentText: Array.from({ length: 120 }, (_, i) => `Parágrafo ${i + 1} ${"texto sintético longo ".repeat(8)}`).join("\n"),
  } }));
  await page.goto("/workspace");
  const editor = page.getByTestId("scene-content-editor");
  await expect(editor.locator("p")).toHaveCount(120);
  const first = editor.locator("p").first();
  await first.evaluate((element, spanningSelection) => {
    element.closest<HTMLElement>('[contenteditable="true"]')?.focus({ preventScroll: true });
    const last = element.parentElement!.querySelectorAll("p")[119];
    window.getSelection()?.setBaseAndExtent(element.firstChild!, 0, spanningSelection ? last.firstChild! : element.firstChild!, spanningSelection ? 5 : 0);
  }, spanning);
  const passage = editor.locator("p").nth(80);
  await passage.scrollIntoViewIfNeeded();
  const before = await page.evaluate(withoutApis => {
    const scroll = document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!;
    const text = document.querySelector<HTMLElement>('[data-testid="scene-content-editor"]')!;
    const viewport = scroll.getBoundingClientRect();
    const bounds = text.getBoundingClientRect();
    const x = Math.max(viewport.left, bounds.left) + Math.min(viewport.width, bounds.width) / 2;
    const y = (viewport.top + viewport.bottom) / 2;
    let range = withoutApis ? (window as Window & { originalCaretRange?: typeof document.caretRangeFromPoint }).originalCaretRange?.(x, y) ?? null : document.caretRangeFromPoint(x, y);
    if (!range) {
      const block = Array.from(text.querySelectorAll("p")).find(node => { const rect = node.getBoundingClientRect(); return rect.top <= y && rect.bottom >= y; })!;
      range = document.createRange(); range.selectNodeContents(block); range.collapse(true);
    }
    (window as Window & { syntheticAnchor?: Range }).syntheticAnchor = range;
    return range.getBoundingClientRect().top;
  }, withoutCaretApis);
  await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  const during = await page.evaluate(() => (window as Window & { syntheticAnchor?: Range }).syntheticAnchor!.getBoundingClientRect().top);
  expect(Math.abs(during - before)).toBeLessThanOrEqual(withoutCaretApis ? 32 : 12);
  await editor.evaluate(element => element.focus({ preventScroll: true }));
  await page.keyboard.press("Escape");
  const after = await page.evaluate(() => ({
    top: (window as Window & { syntheticAnchor?: Range }).syntheticAnchor!.getBoundingClientRect().top,
    viewport: document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!.getBoundingClientRect().toJSON(),
  }));
  // Different line wrapping can shift the original character by up to two lines;
  // it must remain on screen and near the same reading position.
  expect(after.top).toBeGreaterThan(after.viewport.top);
  expect(after.top).toBeLessThan(after.viewport.bottom);
  expect(Math.abs(after.top - before)).toBeLessThanOrEqual(64);
});

test("focus keeps a visible line in a long paragraph without caret APIs", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.addInitScript(() => {
    (window as Window & { originalCaretRange?: typeof document.caretRangeFromPoint }).originalCaretRange = document.caretRangeFromPoint.bind(document);
    Object.defineProperty(document, "caretRangeFromPoint", { configurable: true, value: undefined });
    Object.defineProperty(document, "caretPositionFromPoint", { configurable: true, value: undefined });
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: undefined });
  });
  await stubWorkspace(page);
  await page.route("**/api/scenes/synthetic-history", route => route.fulfill({ json: {
    ...sceneForPlanning, id: "synthetic-history", contentJson: null, contentRevision: 3,
    contentText: "Trecho sintético longo ".repeat(1600),
  } }));
  await page.goto("/workspace");
  const editor = page.getByTestId("scene-content-editor");
  await expect(editor.locator("p")).toHaveCount(1);
  await editor.evaluate(element => {
    element.focus({ preventScroll: true });
    window.getSelection()?.setBaseAndExtent(element.querySelector("p")!.firstChild!, 0, element.querySelector("p")!.firstChild!, 0);
  });
  const scroll = page.getByTestId("scene-scrollport");
  await scroll.evaluate(element => { element.scrollTop = element.scrollHeight / 2; });
  const before = await page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!.getBoundingClientRect();
    const text = document.querySelector<HTMLElement>('[data-testid="scene-content-editor"]')!.getBoundingClientRect();
    const range = (window as Window & { originalCaretRange?: typeof document.caretRangeFromPoint }).originalCaretRange!((text.left + text.right) / 2, (area.top + area.bottom) / 2)!;
    (window as Window & { syntheticAnchor?: Range }).syntheticAnchor = range;
    return range.getBoundingClientRect().top;
  });
  await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  const after = await page.evaluate(() => (window as Window & { syntheticAnchor?: Range }).syntheticAnchor!.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(32);
});

test("native fullscreen preserves the passage when the actual window changes size", async () => {
  test.skip(process.env.IWRITE_HEADED_FULLSCREEN !== "1", "Requires an available desktop and a real resizable window");
  const browser = await chromium.launch({ executablePath: process.env.E2E_BROWSER_EXECUTABLE, headless: false, args: ["--window-size=1024,768"] });
  const context = await browser.newContext({ viewport: null, deviceScaleFactor: undefined });
  try {
    const page = await context.newPage();
    await stubScene(page);
    await stubWorkspace(page);
    await page.goto("http://127.0.0.1:3100/workspace");
    const editor = page.getByTestId("scene-content-editor");
    const paragraph = editor.locator("p").nth(80);
    await paragraph.scrollIntoViewIfNeeded();
    await paragraph.evaluate(element => {
      element.closest<HTMLElement>('[contenteditable="true"]')?.focus({ preventScroll: true });
      window.getSelection()?.setBaseAndExtent(element.firstChild!, 0, element.firstChild!, 9);
      document.dispatchEvent(new Event("selectionchange"));
    });
    const before = await paragraph.boundingBox();
    const initialViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await expect.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).not.toEqual(initialViewport);
    const focused = await paragraph.boundingBox();
    expect(Math.abs(focused!.y - before!.y)).toBeLessThan(20);
    await page.evaluate(() => document.exitFullscreen());
    await expect(page.getByRole("button", { name: "Modo foco" })).toBeVisible();
    const after = await paragraph.boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(20);
  } finally {
    await context.close();
    await browser.close();
  }
});

test("passage stays visible when viewport resizes after entering focus", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 768 });
  await stubWorkspace(page);
  await page.route("**/api/scenes/synthetic-history", route => route.fulfill({ json: {
    ...sceneForPlanning, id: "synthetic-history", contentJson: null, contentRevision: 3,
    contentText: Array.from({ length: 120 }, (_, i) => `Parágrafo ${i + 1} ${"texto sintético longo ".repeat(8)}`).join("\n"),
  } }));
  await page.goto("/workspace");
  const editor = page.getByTestId("scene-content-editor");
  const paragraph = editor.locator("p").nth(80);
  await paragraph.scrollIntoViewIfNeeded();
  await paragraph.evaluate(element => {
    element.closest<HTMLElement>('[contenteditable="true"]')?.focus({ preventScroll: true });
    window.getSelection()?.setBaseAndExtent(element.firstChild!, 0, element.firstChild!, 9);
    document.dispatchEvent(new Event("selectionchange"));
  });
  const before = await paragraph.boundingBox();
  await page.getByRole("button", { name: "Modo foco" }).evaluate(element => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(async () => Math.abs((await paragraph.boundingBox())!.y - before!.y)).toBeLessThan(20);
  const scroll = page.getByTestId("scene-scrollport");
  const box = await scroll.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  const previous = await scroll.evaluate(element => element.scrollTop);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => scroll.evaluate(element => element.scrollTop)).toBeGreaterThan(previous + 100);
  const userPosition = await page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!.getBoundingClientRect();
    const text = document.querySelector<HTMLElement>('[data-testid="scene-content-editor"]')!.getBoundingClientRect();
    const range = document.caretRangeFromPoint((text.left + text.right) / 2, (area.top + area.bottom) / 2)!;
    (window as Window & { syntheticAnchor?: Range }).syntheticAnchor = range;
    return range.getBoundingClientRect().top;
  });
  await page.setViewportSize({ width: 900, height: 768 });
  // The resize is re-anchored in the next frame; a sample taken before it is never painted.
  await expect.poll(async () => Math.abs(await page.evaluate(() => (window as Window & { syntheticAnchor?: Range }).syntheticAnchor!.getBoundingClientRect().top) - userPosition)).toBeLessThanOrEqual(32);
  const simultaneous = await page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!;
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 400 }));
    area.scrollTop += 400;
    const moved = area.scrollTop;
    window.dispatchEvent(new Event("resize"));
    return { moved, after: area.scrollTop };
  });
  expect(simultaneous.after).toBe(simultaneous.moved);
  const beforeExit = await page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('[data-testid="scene-scrollport"]')!.getBoundingClientRect();
    const text = document.querySelector<HTMLElement>('[data-testid="scene-content-editor"]')!.getBoundingClientRect();
    const range = document.caretRangeFromPoint((text.left + text.right) / 2, (area.top + area.bottom) / 2)!;
    (window as Window & { syntheticAnchor?: Range }).syntheticAnchor = range;
    return range.getBoundingClientRect().top;
  });
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.getByRole("button", { name: "Modo foco" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  // The resize is re-anchored in the next frame; a sample taken before it is never painted.
  await expect.poll(async () => Math.abs(await page.evaluate(() => (window as Window & { syntheticAnchor?: Range }).syntheticAnchor!.getBoundingClientRect().top) - beforeExit)).toBeLessThanOrEqual(32);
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
  const restore = dialog.getByRole("button", { name: "Restaurar versão" });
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

test("repeated Escape during a restore cannot hide its failure or lock the history", async ({ page }) => {
  let fail!: () => void;
  const settled = new Promise<void>(resolve => { fail = resolve; });
  await page.route("**/versions/*/restore", async route => { await settled; await route.fulfill({ status: 500, json: {} }); });
  await page.goto("/history");
  const opener = page.getByRole("button", { name: "Histórico", exact: true });
  await opener.click();
  const history = page.getByRole("dialog", { name: "Histórico da cena" });
  await expect(history.getByRole("button", { name: "Restaurar versão" })).toBeEnabled();
  await history.getByRole("button", { name: "Restaurar versão" }).click();
  const request = page.waitForRequest(candidate => candidate.url().endsWith("/restore"));
  await history.getByRole("button", { name: "Confirmar restauração" }).click();
  await request;
  for (let press = 0; press < 4; press++) await page.keyboard.press("Escape");
  await expect(history).toBeVisible();
  fail();
  await expect(history.getByText(/Não foi possível restaurar/)).toBeVisible();
  await history.getByRole("button", { name: "Fechar" }).click();
  await expect(history).toHaveCount(0);
  await opener.click();
  await expect(history).toBeVisible();
});

test("restore confirmation can be cancelled with Escape without a mutation", async ({ page }) => {
  let mutations = 0;
  page.on("request", request => { if (request.url().includes("/api/scenes/") && request.method() !== "GET") mutations++; });
  await page.goto("/history");
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const history = page.getByRole("dialog", { name: "Histórico da cena" });
  const restore = history.getByRole("button", { name: "Restaurar versão" });
  await expect(restore).toBeEnabled();
  await restore.click();
  await expect(history.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(history).toBeVisible();
  await expect(restore).toBeFocused();
  await expect(history.getByRole("button", { name: "Confirmar restauração" })).toHaveCount(0);
  expect(mutations).toBe(0);
});

test("failed restore leaves usable focus in history", async ({ page }) => {
  let restoreRequests = 0;
  await page.route("**/api/auth/csrf", async route => { await route.fulfill({ json: {} }); });
  await page.route("**/api/scenes/**/versions/**/restore", async route => {
    restoreRequests++;
    await route.fulfill({ status: 409, json: { message: "synthetic conflict" } });
  });
  await page.goto("/history");
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const history = page.getByRole("dialog", { name: "Histórico da cena" });
  await history.getByRole("button", { name: "Restaurar versão" }).click();
  await history.getByRole("button", { name: "Confirmar restauração" }).click();
  await expect(history.getByRole("alert")).toBeVisible();
  expect(restoreRequests).toBe(1);
  const focusIsUsable = await history.evaluate(dialog => {
    const active = document.activeElement as HTMLElement | null;
    return Boolean(active && dialog.contains(active) && !active.matches(":disabled") && active.tabIndex >= 0);
  });
  expect(focusIsUsable).toBe(true);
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
    const restore = dialog.getByRole("button", { name: "Restaurar versão" });
    await restore.focus();
    await expect(restore).toBeInViewport();
    await page.screenshot({ path: `../target/issue-355/editorial-history-${width}.png` });
  });
}
