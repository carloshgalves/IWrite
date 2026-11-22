import type { Locator } from "@playwright/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  finishSceneScrollDiagnostics, installSceneScrollDiagnostics,
  recordSceneScrollCheckpoint, withSceneScrollDiagnostics,
} from "./scene-scroll-diagnostics";

// JSDOM proves collection/privacy/failure handling, never native keyboard scrolling or focus.
let scrollport: HTMLElement;
let editor: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = `<main data-session-protected><section tabindex="0">
    <div data-testid="scene-content-editor" contenteditable="true" tabindex="0"><p>synthetic-private-manuscript</p></div>
    <input value="synthetic-private-input" aria-label="synthetic-private-label">
  </section></main>`;
  scrollport = document.querySelector("section")!;
  editor = document.querySelector("[contenteditable]")!;
  Object.defineProperties(scrollport, {
    scrollHeight: { configurable: true, value: 6600 },
    clientHeight: { configurable: true, value: 601 },
  });
  scrollport.scrollTop = 5999;
});
afterEach(() => {
  finishSceneScrollDiagnostics();
  document.documentElement.classList.remove("session-shield");
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function dispatchKey(target: Element, key: string, type = "keydown") {
  const event = new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("scene scroll diagnostic contract", () => {
  it("records distinct before/after metrics, effective focus, shield and document focus", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    installSceneScrollDiagnostics(scrollport);
    scrollport.focus();
    recordSceneScrollCheckpoint("before-Home");
    editor.focus();
    scrollport.scrollTop = 0;
    document.documentElement.classList.add("session-shield");
    document.querySelector("main")!.setAttribute("inert", "");
    recordSceneScrollCheckpoint("after-Home");
    expect(finishSceneScrollDiagnostics()).toMatchObject({ samples: [
      expect.objectContaining({ phase: "installed" }),
      expect.objectContaining({ phase: "before-Home", activeElement: "scene-scrollport",
        documentHasFocus: false, sessionShield: false, protectedInert: false,
        scrollTop: 5999, scrollHeight: 6600, clientHeight: 601 }),
      expect.objectContaining({ phase: "after-Home", activeElement: "scene-editor",
        sessionShield: true, protectedInert: true, scrollTop: 0 }),
      expect.objectContaining({ phase: "finally" }),
    ] });
  });

  it("captures Home/End targets and final cancellation even when propagation stops", async () => {
    installSceneScrollDiagnostics(scrollport);
    editor.focus();
    const cancel = (event: KeyboardEvent) => { event.preventDefault(); event.stopPropagation(); };
    editor.addEventListener("keydown", cancel, { once: true });
    dispatchKey(editor, "Home");
    dispatchKey(scrollport, "End", "keyup");
    // Private typed characters must never enter diagnostics.
    dispatchKey(editor, "synthetic-private-key");
    await Promise.resolve();
    expect(finishSceneScrollDiagnostics()).toMatchObject({ samples: [
      expect.objectContaining({ phase: "installed" }),
      expect.objectContaining({ phase: "key-event", eventType: "keydown", key: "Home",
        target: "scene-editor", activeElement: "scene-editor", defaultPrevented: true }),
      expect.objectContaining({ phase: "key-event", eventType: "keyup", key: "End",
        target: "scene-scrollport", defaultPrevented: false }),
      expect.objectContaining({ phase: "finally" }),
    ] });
  });

  it("captures keys delivered outside the scene without serializing private content or attributes", async () => {
    installSceneScrollDiagnostics(scrollport);
    const input = document.querySelector("input")!;
    input.id = "synthetic-private-id";
    input.className = "synthetic-private-class";
    input.focus();
    dispatchKey(input, "Home");
    await Promise.resolve();
    const report = finishSceneScrollDiagnostics();
    expect(report).toMatchObject({ samples: expect.arrayContaining([
      expect.objectContaining({ target: "control", activeElement: "control" }),
    ]) });
    expect(JSON.stringify(report)).not.toContain("synthetic-private");
  });

  it("observes focus changes without focusing, scrolling, cancelling keys or changing the shield", () => {
    const documentFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
    document.querySelector("input")!.focus();
    document.documentElement.classList.add("session-shield");
    installSceneScrollDiagnostics(scrollport);
    const event = dispatchKey(scrollport, "Home");
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(document.querySelector("input"));
    expect(scrollport.scrollTop).toBe(5999);
    expect(document.documentElement.classList.contains("session-shield")).toBe(true);
    documentFocus.mockReturnValue(false);
    const report = finishSceneScrollDiagnostics();
    expect(report?.samples[0]).toMatchObject({ documentHasFocus: true, activeElement: "control" });
    expect(report?.samples.at(-1)).toMatchObject({ documentHasFocus: false, sessionShield: true });
  });

  it("bounds event collection and removes listeners on completion", async () => {
    installSceneScrollDiagnostics(scrollport);
    for (let i = 0; i < 200; i++) dispatchKey(scrollport, "End");
    await Promise.resolve();
    const report = finishSceneScrollDiagnostics();
    expect(report).toMatchObject({ droppedSamples: expect.any(Number) });
    expect((report as { samples: unknown[] }).samples.length).toBeLessThanOrEqual(128);
    expect((report as { droppedSamples: number }).droppedSamples).toBeGreaterThan(0);
    const completed = JSON.stringify(report);
    dispatchKey(scrollport, "Home");
    await Promise.resolve();
    expect(JSON.stringify(report)).toBe(completed);
    expect(finishSceneScrollDiagnostics()).toBeNull();
  });
});

function browserBridge() {
  const page = { evaluate: vi.fn(async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg)) };
  const locator = {
    page: () => page,
    evaluate: vi.fn(async (fn: (element: Element) => unknown) => fn(scrollport)),
  } as unknown as Locator;
  const attach = vi.fn(async () => {});
  return { page, locator, attach };
}

describe("scene scroll attachment lifecycle", () => {
  it("attaches in finally and propagates the exact original assertion failure", async () => {
    const { locator, attach } = browserBridge();
    const failure = new Error("synthetic assertion: Home stayed at 5999");
    await expect(withSceneScrollDiagnostics(locator, { attach }, async checkpoint => {
      await checkpoint("before-Home");
      await checkpoint("after-Home");
      throw failure;
    })).rejects.toBe(failure);
    expect(attach).toHaveBeenCalledOnce();
    const [name, options] = attach.mock.calls[0] as unknown as [string, { body: Buffer; contentType: string }];
    expect(name).toBe("scene-scroll-diagnostics");
    expect(options.contentType).toBe("application/json");
    expect(JSON.parse(options.body.toString())).toMatchObject({ samples: expect.arrayContaining([
      expect.objectContaining({ phase: "before-Home", scrollTop: 5999 }),
      expect.objectContaining({ phase: "after-Home", scrollTop: 5999 }),
      expect.objectContaining({ phase: "finally", scrollTop: 5999 }),
    ]) });
  });

  it("also attaches on success", async () => {
    const { locator, attach } = browserBridge();
    await withSceneScrollDiagnostics(locator, { attach }, async () => {});
    expect(attach).toHaveBeenCalledOnce();
  });

  it("reports unavailable collection without leaking exceptions or replacing the assertion failure", async () => {
    const { page, locator, attach } = browserBridge();
    const failure = new Error("original assertion");
    page.evaluate.mockRejectedValue(new Error("synthetic-private-browser-error"));
    await expect(withSceneScrollDiagnostics(locator, { attach }, async () => { throw failure; })).rejects.toBe(failure);
    expect(attach).toHaveBeenCalledWith("scene-scroll-diagnostics", expect.objectContaining({
      body: Buffer.from(JSON.stringify({ status: "unavailable" })), contentType: "application/json",
    }));
  });

  it("does not mask a failing assertion if attachment fails, but fails a successful run on attachment error", async () => {
    const { locator, attach } = browserBridge();
    const failure = new Error("original assertion");
    const attachmentFailure = new Error("attachment failed");
    attach.mockRejectedValue(attachmentFailure);
    await expect(withSceneScrollDiagnostics(locator, { attach }, async () => { throw failure; })).rejects.toBe(failure);
    await expect(withSceneScrollDiagnostics(locator, { attach }, async () => {})).rejects.toBe(attachmentFailure);
  });
});
