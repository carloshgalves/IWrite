import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { measureHeaderElement } from "./header-geometry";

// These tests prove diagnostic calculations only. Real clipping, layout and native scrolling
// must still be measured by the host Playwright test, never by JSDOM's zero-sized layout.
const box = (x: number, y: number, width: number, height: number) =>
  ({ x, y, left: x, top: y, right: x + width, bottom: y + height, width, height, toJSON: () => ({}) }) as DOMRect;

let header: HTMLElement;
let button: HTMLButtonElement;
let rail: HTMLElement;
let clipper: HTMLElement;
let hit: ReturnType<typeof vi.fn>;
const rangeRects = Object.getOwnPropertyDescriptor(Range.prototype, "getClientRects");
const elementFromPoint = Object.getOwnPropertyDescriptor(document, "elementFromPoint");

beforeEach(() => {
  vi.stubGlobal("visualViewport", undefined);
  document.body.innerHTML = `<div style="overflow-x: hidden"><header>
    <nav class="book-shell-navigation" style="overflow-x: auto">
      <div class="book-shell-navigation-track"><button><svg></svg><span>synthetic private label</span></button></div>
    </nav></header></div>`;
  header = document.querySelector("header")!;
  button = document.querySelector("button")!;
  rail = document.querySelector("nav")!;
  clipper = document.body.firstElementChild as HTMLElement;
  for (const element of [document.documentElement, document.body, clipper, header, rail]) {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(box(0, 0, 100, 60));
  }
  // The border crosses the rail by the same fractional amount seen on host 006.
  vi.spyOn(button, "getBoundingClientRect").mockReturnValue(box(40, 10, 60.328125, 30));
  vi.spyOn(button.querySelector("svg")!, "getBoundingClientRect").mockReturnValue(box(45, 16, 12, 12));
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true, value: () => [box(60, 16, 30, 16)],
  });
  hit = vi.fn(() => button.querySelector("span"));
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: hit });
  button.focus();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const [target, key, descriptor] of [
    [Range.prototype, "getClientRects", rangeRects],
    [document, "elementFromPoint", elementFromPoint],
  ] as const) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  }
  document.body.replaceChildren();
});

describe("focused header diagnostics", () => {
  it("distinguishes a fractional border overrun from contained text and icon", () => {
    const sample = measureHeaderElement(header);
    expect(sample.focusedInsets?.right).toBe(-0.328125);
    expect(sample.focusedContent?.text).toEqual([expect.objectContaining({ x: 60, right: 90 })]);
    expect(sample.focusedContent?.icons).toEqual([expect.objectContaining({ x: 45, right: 57 })]);
    expect(sample.focusedContent?.textInsets[0].right).toBe(10);
    expect(sample.focusedContent?.iconInsets[0].right).toBe(43);
    expect(sample.focusedContent?.hitTests).toEqual(expect.arrayContaining([
      expect.objectContaining({ point: "right", hitsControl: true, withinClip: true }),
    ]));
    expect(hit).toHaveBeenCalled();
  });

  it("intersects ancestor padding boundaries and detects genuinely clipped text", () => {
    clipper.style.borderRight = "2px solid black";
    vi.mocked(clipper.getBoundingClientRect).mockReturnValue(box(0, 0, 82, 60));
    const sample = measureHeaderElement(header);
    expect(sample.focusedContent?.effectiveClip.right).toBe(80);
    expect(sample.focusedContent?.textInsets[0].right).toBe(-10);
    expect(sample.focusedContent?.clippingAncestors).toEqual(expect.arrayContaining([
      expect.objectContaining({ tag: "DIV", clipsX: true, boundary: expect.objectContaining({ right: 80 }) }),
    ]));
    expect(sample.focusedContent?.hitTests).toEqual(expect.arrayContaining([
      expect.objectContaining({ point: "right", withinClip: false }),
    ]));
  });

  it("reports an overlay blocking hit-testing even when content bounds fit", () => {
    hit.mockReturnValue(document.body);
    const sample = measureHeaderElement(header);
    expect(sample.focusedContent?.textInsets[0].right).toBe(10);
    expect(sample.focusedContent?.hitTests).toEqual(expect.arrayContaining([
      expect.objectContaining({ point: "center", withinClip: true, hitsControl: false, hitTag: "BODY" }),
    ]));
  });

  it("records focus outline geometry without serializing content or attributes", () => {
    button.style.outlineWidth = "2px";
    button.style.outlineStyle = "solid";
    button.style.outlineOffset = "2px";
    button.dataset.private = "synthetic-private-attribute";
    button.id = "synthetic-private-id";
    const sample = measureHeaderElement(header);
    expect(sample.focusedContent?.outline).toMatchObject({ width: "2px", offset: "2px", style: "solid" });
    const serialized = JSON.stringify(sample);
    for (const secret of ["synthetic private label", "synthetic-private-attribute", "synthetic-private-id"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("detects a clipped external focus ring even when the whole button fits", () => {
    vi.mocked(button.getBoundingClientRect).mockReturnValue(box(40, 10, 58, 30));
    // Spell out computed values: JSDOM does not expand outline/overflow shorthands.
    rail.style.overflowY = "auto";
    button.style.outlineWidth = "2px";
    button.style.outlineStyle = "solid";
    button.style.outlineOffset = "2px";
    const sample = measureHeaderElement(header);
    expect(sample.focusedInsets?.right).toBe(2);
    expect(sample.focusedContent?.outlineInsets).toEqual({ left: 36, right: -2, top: 6, bottom: 16 });
  });

  it("accepts a fully contained focus ring without rounding away fractional clearance", () => {
    vi.mocked(button.getBoundingClientRect).mockReturnValue(box(40, 10, 55.671875, 30));
    rail.style.overflowY = "auto";
    button.style.outlineWidth = "2px";
    button.style.outlineStyle = "solid";
    button.style.outlineOffset = "2px";
    const sample = measureHeaderElement(header);
    expect(sample.focusedContent?.outlineInsets).toEqual({ left: 36, right: 0.328125, top: 6, bottom: 16 });
  });

  it("does not invent focused content when focus leaves navigation", () => {
    button.blur();
    expect(measureHeaderElement(header).focusedContent).toBeNull();
    expect(hit).not.toHaveBeenCalled();
  });
});
