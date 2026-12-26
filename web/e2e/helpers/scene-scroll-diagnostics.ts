import type { Locator, TestInfo } from "@playwright/test";

export type SceneScrollCheckpoint = "before-End" | "after-End" | "End-settled" |
  "before-Home" | "after-Home" | "Home-settled";

type ElementCategory = "scene-scrollport" | "scene-editor" | "editor-descendant" |
  "control" | "body" | "document" | "window" | "other-element" | "none";
type Sample = {
  phase: SceneScrollCheckpoint | "installed" | "finally" | "key-event";
  elapsedMs: number;
  activeElement: ElementCategory;
  documentHasFocus: boolean;
  sessionShield: boolean;
  protectedInert: boolean;
  protectedAriaHidden: boolean;
  scrollportConnected: boolean;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  eventType?: "keydown" | "keyup";
  key?: "Home" | "End";
  target?: ElementCategory;
  defaultPrevented?: boolean;
};
type DiagnosticState = {
  samples: Sample[];
  droppedSamples: number;
  checkpoint: (phase: Sample["phase"]) => void;
  dispose: () => void;
};
declare global {
  interface Window { __iwriteSceneScrollDiagnostics?: DiagnosticState }
}

// Each browser entry point must be self-contained: Playwright serializes the function,
// not its module closure. Only fixed categories, booleans and geometry are collected.
export function installSceneScrollDiagnostics(scrollport: Element): void {
  window.__iwriteSceneScrollDiagnostics?.dispose();
  const started = performance.now();
  const categorize = (target: EventTarget | null): ElementCategory => {
    if (target === scrollport) return "scene-scrollport";
    if (target === document.body) return "body";
    if (target === document) return "document";
    if (target === window) return "window";
    if (!(target instanceof Element)) return "none";
    if (target.matches('[data-testid="scene-content-editor"]')) return "scene-editor";
    if (target.closest('[data-testid="scene-content-editor"]')) return "editor-descendant";
    if (target.matches("button, input, textarea, select, a, [role=button]")) return "control";
    return "other-element";
  };
  const sample = (phase: Sample["phase"]): Sample => {
    const protectedRoot = scrollport.closest("[data-session-protected]");
    return {
      phase, elapsedMs: performance.now() - started,
      activeElement: categorize(document.activeElement),
      documentHasFocus: document.hasFocus(),
      sessionShield: document.documentElement.classList.contains("session-shield"),
      protectedInert: protectedRoot?.hasAttribute("inert") ?? false,
      protectedAriaHidden: protectedRoot?.getAttribute("aria-hidden") === "true",
      scrollportConnected: scrollport.isConnected,
      scrollTop: scrollport.scrollTop, scrollHeight: scrollport.scrollHeight,
      clientHeight: scrollport.clientHeight,
    };
  };
  const append = (entry: Sample) => {
    // Keep a bounded recent history, including the failure's final geometry.
    if (state.samples.length === 128) { state.samples.shift(); state.droppedSamples++; }
    state.samples.push(entry);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Home" && event.key !== "End") return;
    append({
      ...sample("key-event"), key: event.key,
      eventType: event.type as "keydown" | "keyup", target: categorize(event.target),
      // Read only when the report is serialized after dispatch. A microtask in a native
      // capture listener can run BEFORE target/bubble handlers; it is too early to prove
      // final cancellation. Never serialize the event or its private DOM target.
      get defaultPrevented() { return event.defaultPrevented; },
    });
  };
  const state: DiagnosticState = {
    samples: [], droppedSamples: 0,
    checkpoint: phase => append(sample(phase)),
    dispose: () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    },
  };
  window.__iwriteSceneScrollDiagnostics = state;
  window.addEventListener("keydown", onKey, { capture: true, passive: true });
  window.addEventListener("keyup", onKey, { capture: true, passive: true });
  state.checkpoint("installed");
}

export function recordSceneScrollCheckpoint(phase: SceneScrollCheckpoint): void {
  window.__iwriteSceneScrollDiagnostics?.checkpoint(phase);
}

export function finishSceneScrollDiagnostics() {
  const state = window.__iwriteSceneScrollDiagnostics;
  if (!state) return null;
  state.checkpoint("finally");
  state.dispose();
  delete window.__iwriteSceneScrollDiagnostics;
  return { samples: state.samples, droppedSamples: state.droppedSamples };
}

export async function withSceneScrollDiagnostics(
  scrollport: Locator,
  testInfo: Pick<TestInfo, "attach">,
  run: (checkpoint: (phase: SceneScrollCheckpoint) => Promise<void>) => Promise<void>,
): Promise<void> {
  const page = scrollport.page();
  let failed = false;
  try {
    await scrollport.evaluate(installSceneScrollDiagnostics);
    await run(phase => page.evaluate(recordSceneScrollCheckpoint, phase));
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      // A closed/navigated page must not replace the actual assertion with a collection
      // error or export an exception containing private page content.
      const report = await page.evaluate(finishSceneScrollDiagnostics).catch(() => null);
      await testInfo.attach("scene-scroll-diagnostics", {
        body: Buffer.from(JSON.stringify(report ?? { status: "unavailable" })),
        contentType: "application/json",
      });
    } catch (error) {
      if (!failed) throw error;
    }
  }
}
