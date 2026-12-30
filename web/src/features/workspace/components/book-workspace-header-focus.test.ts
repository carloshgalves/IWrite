import { readFileSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

const css = postcss.parse(readFileSync("src/app/globals.css", "utf8"));
const declaration = (selector: string, property: string) => {
  let value = "0";
  css.walkRules(selector, rule => {
    rule.walkDecls(property, decl => { value = decl.value; });
  });
  return value;
};
const pixels = (value: string): number => {
  const token = /^var\((--[\w-]+)\)$/.exec(value);
  if (token) return pixels(declaration('html[data-theme="editorial"]', token[1]));
  return Number.parseFloat(value) * (value.endsWith("rem") ? 16 : 1);
};

// CSS contract only: JSDOM cannot prove layout or native focus scrolling. The host
// workspace-header-responsive test must still prove strict outline containment.
describe("book navigation focus clearance", () => {
  it("reserves layout space and a native scroll inset beyond the external focus ring", () => {
    const outlineWidth = pixels(declaration(":focus-visible", "outline").split(" ")[0]);
    const outlineOffset = pixels(declaration(":focus-visible", "outline-offset"));
    expect(outlineWidth).toBe(2);
    expect(outlineOffset).toBe(2);
    const extent = outlineWidth + outlineOffset;
    // Strictly greater: native scrolling rounds fractional button positions, as
    // host 009 demonstrates. Clearance must absorb that rounding in the layout.
    expect(pixels(declaration(".book-shell-navigation", "padding-inline"))).toBeGreaterThan(extent);
    expect(pixels(declaration(".book-shell-navigation", "scroll-padding-inline"))).toBeGreaterThan(extent);
    expect(declaration(".book-shell-navigation", "overflow-x")).toBe("auto");
  });
});
