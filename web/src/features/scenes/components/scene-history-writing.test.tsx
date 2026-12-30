import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { SceneEditor } from "@/features/scenes/components/scene-editor";
import { listDrafts } from "@/features/scenes/drafts/draft-store";
import type { Scene, SceneVersionDetail } from "@/features/scenes/types";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";
import { sceneForPlanning } from "@/test/fixtures";

// Real history, SceneEditor, TipTap, QueryClient and draft store. Only HTTP is replaced.
// Native dialog methods are stubbed because jsdom has no top layer or browser layout.
const api = vi.hoisted(() => ({
  getScene: vi.fn(), listSceneVersions: vi.fn(), getSceneVersion: vi.fn(),
  updateSceneContent: vi.fn(), restoreSceneVersion: vi.fn(),
}));
vi.mock("@/features/scenes/api/scenes-api", async original => ({
  ...await original<typeof import("@/features/scenes/api/scenes-api")>(), ...api,
}));

const scene = { ...sceneForPlanning, contentRevision: 3 };
const restored: Scene = { ...scene, contentText: "Texto sintético restaurado", contentJson: null, contentRevision: 8 };
const detail: SceneVersionDetail = {
  id: "version-1", sceneId: scene.id, originalSceneId: scene.id, sceneTitleSnapshot: scene.title,
  source: "MANUAL_SAVE", wordCount: 3, createdAt: "2026-06-08T10:00:00Z",
  contentTextPreview: "Prévia sintética recente", contentText: restored.contentText, contentJson: null,
};
const originalRects = Range.prototype.getClientRects;
const originalBounds = Range.prototype.getBoundingClientRect;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  // Supply only jsdom's missing geometry methods, without claiming real scroll/layout proof.
  Range.prototype.getClientRects = () => Object.assign([], { item: () => null }) as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  api.getScene.mockResolvedValue(scene);
  api.listSceneVersions.mockResolvedValue({ items: [detail], page: 0, size: 20, hasNext: false });
  api.getSceneVersion.mockResolvedValue(detail);
  api.restoreSceneVersion.mockResolvedValue(restored);
});
afterEach(() => {
  vi.useRealTimers(); vi.restoreAllMocks();
  Range.prototype.getClientRects = originalRects;
  Range.prototype.getBoundingClientRect = originalBounds;
});

function editor(sceneId = scene.id) {
  return <SceneEditor bookId={scene.bookId} sceneId={sceneId} canMutateStructure onSceneDeleted={vi.fn()} />;
}

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(SESSION_QUERY_KEY, { draftScope: "history-synthetic-scope" });
  const view = render(<QueryClientProvider client={client}>{editor()}</QueryClientProvider>);
  const editable = await screen.findByTestId("scene-content-editor");
  return { ...view, client, editable };
}

async function typeDraft(editable: HTMLElement, text = " rascunho sintético pendente") {
  vi.useFakeTimers();
  await act(async () => {
    editable.querySelector("p")!.appendChild(document.createTextNode(text));
    await vi.advanceTimersByTimeAsync(0);
  });
  // Leave the queued debounce on the fake clock; each test drives manual history actions.
  vi.useRealTimers();
  expect(drafts()[0]?.contentText).toContain(text.trim());
}

function drafts() { return listDrafts("history-synthetic-scope", scene.bookId, scene.id); }

async function openHistory() {
  const opener = screen.getByRole("button", { name: "Histórico" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: "Histórico da cena" });
  await within(dialog).findByText(restored.contentText!);
  return { dialog, opener };
}

async function dirtyRestore(choice: "save" | "discard") {
  const { dialog } = await openHistory();
  fireEvent.click(within(dialog).getByRole("button", { name: "Restaurar versão" }));
  fireEvent.click(within(dialog).getByRole("button", { name: choice === "save"
    ? "Salvar alterações e restaurar" : "Descartar alterações locais e restaurar" }));
  return dialog;
}

test("browsing, pagination and refetch preserve the draft, real TipTap range, identity and scroll", async () => {
  const older = { ...detail, id: "version-2", contentTextPreview: "Prévia sintética anterior", contentText: "Texto sintético anterior" };
  api.listSceneVersions.mockImplementation(async (_id: string, page: number) => ({
    items: [page === 0 ? detail : older], page, size: 20, hasNext: page === 0,
  }));
  api.getSceneVersion.mockImplementation(async (_id: string, id: string) => id === detail.id ? detail : older);
  const { editable, client } = await mount();
  await typeDraft(editable);
  const scroll = screen.getByTestId("scene-scrollport");
  scroll.scrollTop = 240;
  fireEvent.scroll(scroll);
  editable.focus();
  const text = editable.querySelector("p")!.firstChild!;
  const selection = document.getSelection()!;
  selection.setBaseAndExtent(text, 2, text, 8);
  fireEvent(document, new Event("selectionchange"));
  const before = drafts();
  const { dialog, opener } = await openHistory();
  fireEvent.click(within(dialog).getByRole("button", { name: "Carregar versões anteriores" }));
  fireEvent.click((await within(dialog).findByText(older.contentTextPreview)).closest("button")!);
  await within(dialog).findByText(older.contentText!);
  const list = within(dialog).getByRole("region", { name: "Versões da cena" });
  list.scrollTop = 110;
  await act(async () => { await client.refetchQueries({ queryKey: queryKeys.sceneVersions(scene.id) }); });
  expect(within(list).getByRole("button", { current: true })).toHaveTextContent(older.contentTextPreview);
  expect(list.scrollTop).toBe(110);
  fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }));
  expect(opener).toHaveFocus();
  expect(screen.getByTestId("scene-content-editor")).toBe(editable);
  expect(scroll.scrollTop).toBe(240);
  editable.focus();
  // ProseMirror restores its selection asynchronously when the contenteditable regains focus.
  await waitFor(() => {
    expect(selection.anchorNode).toBe(text);
    expect(selection.anchorOffset).toBe(2);
    expect(selection.focusOffset).toBe(8);
  });
  expect(drafts()).toEqual(before);
  expect(api.updateSceneContent).not.toHaveBeenCalled();
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
});

test("restore sends the accepted revision and applies content only after a backend response", async () => {
  const pending = deferred<Scene>();
  api.restoreSceneVersion.mockReturnValue(pending.promise);
  const { editable } = await mount();
  const { dialog } = await openHistory();
  fireEvent.click(within(dialog).getByRole("button", { name: "Restaurar versão" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar restauração" }));
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledWith(scene.id, detail.id, {
    expectedContentRevision: 3, operationId: expect.any(String),
  }));
  expect(screen.getByTestId("scene-content-editor")).toBe(editable);
  expect(editable).toHaveTextContent(scene.contentText!);
  expect(screen.getByRole("status", { name: "Estado da restauração" })).toHaveTextContent("Restaurando...");
  await act(async () => { pending.resolve(restored); });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByTestId("scene-content-editor")).toHaveTextContent(restored.contentText!);
});

test.each([
  [new Error("synthetic network failure"), "Não foi possível restaurar"],
  [new ApiError("synthetic conflict", 409), "A cena mudou no servidor, e a versão não foi restaurada"],
])(
  "failed discard-and-restore retains pending content and the local draft (%s)", async (error, message) => {
    api.restoreSceneVersion.mockRejectedValue(error);
    const { editable } = await mount();
    await typeDraft(editable);
    const before = drafts();
    await dirtyRestore("discard");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByTestId("scene-content-editor")).toBe(editable);
    expect(editable).toHaveTextContent("rascunho sintético pendente");
    expect(drafts()).toEqual(before);
    expect(api.updateSceneContent).not.toHaveBeenCalled();
  },
);

test.each([
  { contentRevision: undefined }, { contentRevision: "8" }, { contentRevision: NaN },
  { contentRevision: 2 }, { id: "other-scene" }, { contentText: undefined },
])("an invalid restore response preserves the draft and reports failure (%j)", async invalid => {
  api.restoreSceneVersion.mockResolvedValue({ ...restored, ...invalid });
  const { editable } = await mount();
  await typeDraft(editable);
  const before = drafts();
  await dirtyRestore("discard");
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível restaurar");
  expect(screen.getByTestId("scene-content-editor")).toBe(editable);
  expect(editable).toHaveTextContent("rascunho sintético pendente");
  expect(drafts()).toEqual(before);
  expect(screen.getByRole("dialog")).toBeVisible();
});

test("a malformed manual-save response cannot confirm a save or proceed to restoration", async () => {
  api.updateSceneContent.mockImplementation(async (_id, request) => ({ ...scene, ...request, contentRevision: undefined }));
  const { editable } = await mount();
  await typeDraft(editable);
  await dirtyRestore("save");
  await screen.findByText("Não foi possível salvar as alterações locais antes de restaurar.");
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
  expect(editable).toHaveTextContent("rascunho sintético pendente");
  expect(drafts()).toHaveLength(1);
  expect(screen.getByRole("status", { name: "Estado do salvamento" })).toHaveTextContent("Erro ao salvar");
});

test("save-and-restore waits for the manual snapshot and uses its backend revision", async () => {
  const save = deferred<Scene>();
  const restore = deferred<Scene>();
  api.updateSceneContent.mockReturnValue(save.promise);
  api.restoreSceneVersion.mockReturnValue(restore.promise);
  const { editable } = await mount();
  await typeDraft(editable);
  const draft = drafts()[0];
  await dirtyRestore("save");
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledWith(scene.id, expect.objectContaining({
    expectedContentRevision: 3, source: "MANUAL_SAVE", contentText: "Texto da cena rascunho sintético pendente",
  })));
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
  expect(drafts()).toHaveLength(1);
  expect(screen.getByRole("status", { name: "Estado do salvamento" })).toHaveTextContent("Salvando...");
  await act(async () => { save.resolve({ ...scene, contentJson: draft.contentJson, contentText: draft.contentText, contentRevision: 4 }); });
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledWith(scene.id, detail.id, {
    expectedContentRevision: 4, operationId: expect.any(String),
  }));
  expect(editable).toHaveTextContent("rascunho sintético pendente");
  await act(async () => { restore.resolve(restored); });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByTestId("scene-content-editor")).toHaveTextContent(restored.contentText!);
});

test("content arriving locally during a restore cannot be overwritten by its delayed response", async () => {
  const pending = deferred<Scene>();
  api.restoreSceneVersion.mockReturnValue(pending.promise);
  const { editable } = await mount();
  await typeDraft(editable);
  await dirtyRestore("discard");
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledOnce());
  // Native modal blocks ordinary user typing, but a late editor callback must still be safe.
  await typeDraft(editable, " texto sintético mais novo");
  const before = drafts();
  await act(async () => { pending.resolve(restored); });
  expect(await screen.findByRole("alert")).toHaveTextContent("conteúdo local mudou");
  expect(editable).toHaveTextContent("texto sintético mais novo");
  expect(drafts()).toEqual(before);
});

test("a no-op restore may return the same valid revision, as the backend contract allows", async () => {
  api.restoreSceneVersion.mockResolvedValue(scene);
  await mount();
  const { dialog } = await openHistory();
  fireEvent.click(within(dialog).getByRole("button", { name: "Restaurar versão" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar restauração" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByTestId("scene-content-editor")).toHaveTextContent(scene.contentText!);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}
