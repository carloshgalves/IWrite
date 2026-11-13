import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  clearSceneScrollPositions,
  readSceneScroll,
  useSceneScrollRestoration,
  writeSceneScroll,
} from "@/features/workspace/scene-scroll";

function Scrollport({ bookId = "book-A", sceneId = "scene-1", ready = true }: {
  bookId?: string;
  sceneId?: string;
  ready?: boolean;
}) {
  const scroll = useSceneScrollRestoration<HTMLDivElement>(bookId, sceneId, "scene-shell", ready ? sceneId : null);
  return <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="scrollport" />;
}

describe("scene scroll restoration (#248)", () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  test("restores the same scene on remount (refresh) without resetting on rerender", () => {
    const view = render(<Scrollport />);
    const first = screen.getByTestId("scrollport");
    first.scrollTop = 256;
    fireEvent.scroll(first);
    expect(readSceneScroll("book-A", "scene-1", "scene-shell")).toBe(256);

    view.unmount();
    const next = render(<Scrollport />);
    const restored = screen.getByTestId("scrollport");
    expect(restored.scrollTop).toBe(256);
    restored.scrollTop = 309;
    fireEvent.scroll(restored);
    next.rerender(<Scrollport />);
    expect(restored.scrollTop).toBe(309);
  });

  test("does not finish restoring at a temporary pre-hydration scroll limit", () => {
    let triggerResize: (() => void) | undefined;
    class FakeResizeObserver {
      constructor(private readonly callback: ResizeObserverCallback) {
        triggerResize = () => this.callback([], this as unknown as ResizeObserver);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);

    const view = render(<Scrollport ready={false} />);
    const element = screen.getByTestId("scrollport");
    let scrollLimit = 74;
    let scrollTop = 0;
    Object.defineProperty(element, "scrollHeight", {
      configurable: true,
      get: () => 100 + scrollLimit,
    });
    Object.defineProperty(element, "clientHeight", { configurable: true, get: () => 100 });
    Object.defineProperty(element, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => { scrollTop = Math.max(0, Math.min(value, scrollLimit)); },
    });

    writeSceneScroll("book-A", "scene-1", "scene-shell", 220);
    view.rerender(<Scrollport ready />);
    expect(scrollTop).toBe(74);
    expect(triggerResize).toBeDefined();

    // The real editor expands when its asynchronously mounted text arrives.
    scrollLimit = 500;
    act(() => triggerResize?.());
    expect(scrollTop).toBe(220);
    view.unmount();
  });

  test("scroll state is scoped to book, scene and surface", () => {
    writeSceneScroll("book-A", "scene-1", "scene-shell", 190);
    expect(readSceneScroll("book-A", "scene-2", "scene-shell")).toBe(0);
    expect(readSceneScroll("book-B", "scene-1", "scene-shell")).toBe(0);
    expect(readSceneScroll("book-A", "scene-1", "scene-content")).toBe(0);
  });

  test("restoration waits until the scene is ready", () => {
    writeSceneScroll("book-A", "scene-1", "scene-shell", 410);
    const view = render(<Scrollport ready={false} />);
    const element = screen.getByTestId("scrollport");
    expect(element.scrollTop).toBe(0);
    view.rerender(<Scrollport ready />);
    expect(element.scrollTop).toBe(410);
  });

  test("session change deletes only IWrite scroll keys", () => {
    window.sessionStorage.setItem("other-product-key", "keep");
    writeSceneScroll("book-A", "scene-1", "scene-shell", 230);
    clearSceneScrollPositions();
    expect(readSceneScroll("book-A", "scene-1", "scene-shell")).toBe(0);
    expect(window.sessionStorage.getItem("other-product-key")).toBe("keep");
  });

  test("untrusted storage values cannot cause arbitrary scroll offsets", () => {
    writeSceneScroll("book-A", "scene-1", "scene-content", Number.POSITIVE_INFINITY);
    expect(readSceneScroll("book-A", "scene-1", "scene-content")).toBe(0);
    window.sessionStorage.setItem("iwrite.sceneScroll.v1:book-A:scene-1:scene-shell", "-50");
    expect(readSceneScroll("book-A", "scene-1", "scene-shell")).toBe(0);
  });
});

describe("catalog scroll restoration", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  test("scope, book, type and form identity isolate numeric offsets and active selection", async () => {
    const { catalogScrollKey, setActiveCatalogForm, readActiveCatalogForm, adoptCatalogScrollScope } = await import("./scene-scroll");
    const key = catalogScrollKey("scope-a", "book-a", "character", "new");
    sessionStorage.setItem(key, "310");
    setActiveCatalogForm("scope-a", "book-a", "character", "new");
    expect(readActiveCatalogForm("scope-a", "book-a", "character")).toBe("new");
    expect(readActiveCatalogForm("scope-b", "book-a", "character")).toBeNull();
    expect(readActiveCatalogForm("scope-a", "book-b", "character")).toBeNull();
    expect(readActiveCatalogForm("scope-a", "book-a", "item")).toBeNull();
    expect(sessionStorage.getItem(catalogScrollKey("scope-a", "book-a", "character", "id"))).toBeNull();
    expect(sessionStorage.getItem(catalogScrollKey("scope-b", "book-a", "character", "new"))).toBeNull();
    adoptCatalogScrollScope("scope-b");
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(readActiveCatalogForm("scope-a", "book-a", "character")).toBeNull();
    clearSceneScrollPositions();
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(readActiveCatalogForm("scope-a", "book-a", "character")).toBeNull();
  });

  test("a late resize cannot override a manual scroll or persist a temporary clamp", async () => {
    const { catalogScrollKey, useScrollRestoration } = await import("./scene-scroll");
    let resize: (() => void) | undefined;
    class Observer {
      constructor(callback: ResizeObserverCallback) { resize = () => callback([], this as unknown as ResizeObserver); }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", Observer);
    const storageKey = catalogScrollKey("scope-a", "book-a", "item", "new");
    function Port({ ready }: { ready: boolean }) {
      const scroll = useScrollRestoration<HTMLDivElement>(storageKey, ready);
      return <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="catalog-scroll"><input aria-label="campo" /></div>;
    }
    const view = render(<Port ready={false} />);
    const element = screen.getByTestId("catalog-scroll");
    let limit = 74;
    let current = 0;
    Object.defineProperty(element, "scrollTop", { configurable: true, get: () => current, set: (value: number) => { current = Math.min(value, limit); } });
    sessionStorage.setItem(storageKey, "220");
    const input = screen.getByLabelText("campo") as HTMLInputElement;
    input.focus();
    input.setSelectionRange(0, 0);
    view.rerender(<Port ready />);
    expect(current).toBe(74);
    fireEvent.scroll(element);
    expect(sessionStorage.getItem(storageKey)).toBe("220");
    fireEvent.wheel(element);
    current = 35;
    fireEvent.scroll(element);
    limit = 500;
    act(() => resize?.());
    expect(current).toBe(35);
    expect(sessionStorage.getItem(storageKey)).toBe("35");
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
  });

  test("manual interaction before content is ready cancels the pending restoration", async () => {
    const { catalogScrollKey, useScrollRestoration } = await import("./scene-scroll");
    const key = catalogScrollKey("scope", "book", "location", "new");
    sessionStorage.setItem(key, "200");
    function Port({ ready }: { ready: boolean }) {
      const scroll = useScrollRestoration<HTMLDivElement>(key, ready);
      return <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="pending-scroll" />;
    }
    const view = render(<Port ready={false} />);
    const element = screen.getByTestId("pending-scroll");
    fireEvent.wheel(element);
    element.scrollTop = 42;
    fireEvent.scroll(element);
    view.rerender(<Port ready />);
    expect(element.scrollTop).toBe(42);
    view.unmount();
    render(<Port ready />);
    expect(screen.getByTestId("pending-scroll").scrollTop).toBe(42);
  });

  test("a scrollport mounted only when ready receives the manual-interruption listeners", async () => {
    const { catalogScrollKey, useScrollRestoration } = await import("./scene-scroll");
    let resize: (() => void) | undefined;
    class Observer {
      constructor(callback: ResizeObserverCallback) { resize = () => callback([], this as unknown as ResizeObserver); }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal("ResizeObserver", Observer);
    const key = catalogScrollKey("scope", "book", "item", "new");
    sessionStorage.setItem(key, "200");
    function Port({ ready }: { ready: boolean }) {
      const scroll = useScrollRestoration<HTMLDivElement>(key, ready);
      return ready ? <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="late-scroll" /> : <p>Carregando</p>;
    }
    let top = 0;
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTop");
    Object.defineProperty(HTMLElement.prototype, "scrollTop", { configurable: true, get: () => top, set: (value: number) => { top = Math.min(value, 30); } });
    try {
      const view = render(<Port ready={false} />);
      view.rerender(<Port ready />);
      const element = screen.getByTestId("late-scroll");
      expect(top).toBe(30);
      fireEvent.wheel(element);
      top = 10;
      fireEvent.scroll(element);
      act(() => resize?.());
      expect(top).toBe(10);
      expect(sessionStorage.getItem(key)).toBe("10");
    } finally { if (original) Object.defineProperty(HTMLElement.prototype, "scrollTop", original); else Reflect.deleteProperty(HTMLElement.prototype, "scrollTop"); }
  });

  test("reopening the same form after deselection restores its saved position", async () => {
    const { catalogScrollKey, useScrollRestoration } = await import("./scene-scroll");
    const key = catalogScrollKey("scope", "book", "character", "id");
    function Port({ selected }: { selected: boolean }) {
      const scroll = useScrollRestoration<HTMLDivElement>(selected ? key : null, selected);
      return <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="reopened-scroll" />;
    }
    const view = render(<Port selected />);
    const port = screen.getByTestId("reopened-scroll");
    fireEvent.pointerDown(port);
    port.scrollTop = 190;
    fireEvent.scroll(port);
    view.rerender(<Port selected={false} />);
    port.scrollTop = 0;
    view.rerender(<Port selected />);
    expect(port.scrollTop).toBe(190);
  });

  test("blocked sessionStorage degrades without throwing", async () => {
    const { catalogScrollKey, setActiveCatalogForm, useScrollRestoration } = await import("./scene-scroll");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    function Port() {
      const scroll = useScrollRestoration<HTMLDivElement>(catalogScrollKey("a", "b", "item", "new"), true);
      return <div ref={scroll.ref} onScroll={scroll.onScroll} data-testid="blocked-scroll" />;
    }
    expect(() => setActiveCatalogForm("a", "b", "item", "new")).not.toThrow();
    render(<Port />);
    expect(() => fireEvent.scroll(screen.getByTestId("blocked-scroll"))).not.toThrow();
    vi.restoreAllMocks();
  });
});
