import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { OutlineSidebar } from "@/features/outline/components/outline-sidebar";
import type { BookOutline } from "@/features/outline/types";
import { SceneEditor } from "@/features/scenes/components/scene-editor";
import { listDrafts } from "@/features/scenes/drafts/draft-store";
import { queryKeys } from "@/lib/query/keys";
import { sceneForPlanning } from "@/test/fixtures";

// Keep the real outline, editor, TipTap, draft store and scroll restoration together.
// Only the HTTP boundary is replaced; no browser layout or server authorization is claimed.
const api = vi.hoisted(() => ({ getOutline: vi.fn(), getScene: vi.fn(), updateSceneContent: vi.fn() }));
vi.mock("@/features/outline/api/outline-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/outline/api/outline-api")>(),
  getOutline: api.getOutline,
}));
vi.mock("@/features/scenes/api/scenes-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/scenes/api/scenes-api")>(),
  getScene: api.getScene,
  updateSceneContent: api.updateSceneContent,
}));

const sceneA = { ...sceneForPlanning, title: "Cena sintética A", contentRevision: 3 };
const sceneB = { ...sceneA, id: "scene-2", title: "Cena sintética B", contentText: "Outro texto sintético" };
const outline: BookOutline = {
  id: sceneA.bookId, title: "Livro sintético", status: "WRITING", wordCount: 6,
  sections: [{
    id: "section-1", title: "Parte sintética", type: "PART", sortOrder: 0, wordCount: 6,
    chapters: [{
      id: sceneA.chapterId, title: "Capítulo sintético", summary: null, sortOrder: 0, wordCount: 6,
      scenes: [sceneA, sceneB].map(scene => ({
        id: scene.id, title: scene.title, status: scene.status, sortOrder: scene.sortOrder,
        wordCount: scene.wordCount, povCharacterId: null, povCharacterName: null, planningGaps: [],
      })),
    }],
  }],
};

function WritingSurface() {
  const [sceneId, setSceneId] = useState<string | null>(sceneA.id);
  return <>
    <OutlineSidebar bookId={sceneA.bookId} selectedSceneId={sceneId} canMutateStructure onSelectScene={setSceneId} />
    <SceneEditor bookId={sceneA.bookId} sceneId={sceneId} canMutateStructure onSceneDeleted={() => setSceneId(null)} />
  </>;
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(SESSION_QUERY_KEY, { draftScope: "synthetic-scope" });
  return { client, ...render(<QueryClientProvider client={client}><WritingSurface /></QueryClientProvider>) };
}

function selectScene(title: string) {
  const sidebar = screen.getByRole("complementary", { name: "Esboço do livro" });
  fireEvent.click(within(sidebar).getByText(title).closest("button")!);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  api.getOutline.mockResolvedValue(outline);
  api.getScene.mockImplementation(async (id: string) => id === sceneB.id ? sceneB : sceneA);
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test("outline refetch preserves real TipTap range, focus, scroll and unsubmitted structure draft", async () => {
  const view = mount();
  const editable = await screen.findByTestId("scene-content-editor");
  const navigation = await screen.findByRole("region", { name: "Navegação de cenas" });
  expect(navigation).toHaveAttribute("tabindex", "0");
  fireEvent.change(screen.getByRole("textbox", { name: "Nova seção" }), { target: { value: "Parte pendente" } });
  const scrollport = screen.getByTestId("scene-scrollport");
  scrollport.scrollTop = 240;
  fireEvent.scroll(scrollport);
  editable.focus();
  const node = editable.querySelector("p")!.firstChild!;
  const selection = document.getSelection()!;
  selection.setBaseAndExtent(node, 2, node, 8);
  fireEvent(document, new Event("selectionchange"));

  api.getOutline.mockResolvedValue({ ...outline, wordCount: 77 });
  await act(async () => { await view.client.refetchQueries({ queryKey: queryKeys.outline(outline.id) }); });
  await screen.findByText("77 palavras");

  expect(screen.getByTestId("scene-content-editor")).toBe(editable);
  expect(editable).toHaveFocus();
  expect(selection.anchorNode).toBe(node);
  expect(selection.anchorOffset).toBe(2);
  expect(selection.focusNode).toBe(node);
  expect(selection.focusOffset).toBe(8);
  expect(scrollport.scrollTop).toBe(240);
  expect(screen.getByRole("textbox", { name: "Nova seção" })).toHaveValue("Parte pendente");
  expect(api.updateSceneContent).not.toHaveBeenCalled();
});

test("scene selection preserves a pending draft, cancels its debounce and restores its scroll on return", async () => {
  mount();
  const editable = await screen.findByTestId("scene-content-editor");
  const scrollport = screen.getByTestId("scene-scrollport");
  scrollport.scrollTop = 210;
  fireEvent.scroll(scrollport);

  // ProseMirror observes the DOM mutation as it does for real typing. The resulting local draft
  // must be persisted synchronously by SceneEditor before navigation can cancel the debounce.
  vi.useFakeTimers();
  await act(async () => {
    editable.querySelector("p")!.appendChild(document.createTextNode(" rascunho sintético"));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(listDrafts("synthetic-scope", sceneA.bookId, sceneA.id)[0]?.contentText).toContain("rascunho sintético");
  selectScene(sceneB.title);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  vi.useRealTimers();

  await waitFor(() => expect(screen.getByTestId("scene-content-editor")).toHaveTextContent(sceneB.contentText));
  expect(screen.getByRole("button", { current: "location" })).toHaveTextContent(sceneB.title);
  expect(screen.getByTestId("scene-scrollport").scrollTop).toBe(0);
  expect(api.updateSceneContent).not.toHaveBeenCalled();
  expect(listDrafts("synthetic-scope", sceneA.bookId, sceneA.id)[0].contentText).toContain("rascunho sintético");
  expect(listDrafts("synthetic-scope", sceneA.bookId, sceneB.id)).toEqual([]);

  selectScene(sceneA.title);
  fireEvent.click(await screen.findByRole("button", { name: "Recuperar rascunho" }));
  await waitFor(() => expect(screen.getByTestId("scene-content-editor")).toHaveTextContent("rascunho sintético"));
  expect(screen.getByTestId("scene-scrollport").scrollTop).toBe(210);
  expect(screen.getByRole("button", { current: "location" })).toHaveTextContent(sceneA.title);
  expect(api.updateSceneContent).not.toHaveBeenCalled();
});
