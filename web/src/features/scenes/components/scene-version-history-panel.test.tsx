import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { SceneVersionHistoryPanel } from "@/features/scenes/components/scene-version-history-panel";
import { SceneEditor } from "@/features/scenes/components/scene-editor";
import { useQueryClient } from "@tanstack/react-query";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { listDrafts } from "@/features/scenes/drafts/draft-store";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";
import type { SceneVersionPage } from "@/features/scenes/types";
import { sceneForPlanning } from "@/test/fixtures";
import { renderWithClient } from "@/test/test-utils";

const apiMocks = vi.hoisted(() => ({
  listSceneVersions: vi.fn(),
  getSceneVersion: vi.fn(),
  getScene: vi.fn(),
  updateScene: vi.fn(),
  updateSceneContent: vi.fn(),
  restoreSceneVersion: vi.fn(),
  deleteScene: vi.fn(),
}));

vi.mock("@/features/scenes/api/scenes-api", () => apiMocks);
vi.mock("@/features/scenes/components/scene-ai-analysis-panel", () => ({ SceneAiAnalysisPanel: () => null }));
vi.mock("@/features/scenes/components/scene-content-editor", () => ({
  SceneContentEditor: ({ contentText, readOnly, sourceSceneId, onContentChange }: {
    contentText: string; readOnly: boolean; sourceSceneId: string;
    onContentChange: (id: string, json: string, text: string) => void;
  }) => <textarea aria-label="Editor sintético" value={contentText} readOnly={readOnly}
    onChange={event => onContentChange(sourceSceneId, JSON.stringify({ type: "doc", text: event.target.value }), event.target.value)} />,
}));

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  apiMocks.listSceneVersions.mockReset();
  apiMocks.getSceneVersion.mockReset();
  apiMocks.getSceneVersion.mockResolvedValue(versionDetail("version-1", "Texto antigo completo"));
  apiMocks.getScene.mockResolvedValue(sceneForPlanning);
  apiMocks.updateSceneContent.mockRejectedValue(new ApiError("Synthetic unavailable", 500));
  apiMocks.restoreSceneVersion.mockReset();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

test.each([
  ["list", 401], ["list", 403], ["list", 404], ["detail", 401], ["detail", 403], ["detail", 404],
] as const)("a successful %s followed by a %s refetch hides cached history and blocks restore", async (target, status) => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Synthetic cached list text", true, 0));
  const onRestoreVersion = vi.fn();
  const view = renderPanel({ hasUnsavedContent: true, onRestoreVersion });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  const queryKey = target === "list" ? queryKeys.sceneVersions(sceneForPlanning.id) : queryKeys.sceneVersion(sceneForPlanning.id, "version-1");
  const cached = view.queryClient.getQueryData(queryKey);
  const api = target === "list" ? apiMocks.listSceneVersions : apiMocks.getSceneVersion;
  api.mockRejectedValue(new ApiError("Synthetic denied", status));

  await act(async () => { await view.queryClient.refetchQueries({ queryKey, exact: true }); });
  await screen.findByText(target === "list" ? /Não foi possível carregar o histórico\./ : /Não foi possível carregar esta versão\./);
  // TanStack retains data after refetch errors. Exercise that real cache behavior.
  expect(view.queryClient.getQueryData(queryKey)).toEqual(cached);
  expect(screen.getByRole("region", { name: "Prévia da versão" })).not.toHaveTextContent("Texto antigo completo");
  expect(screen.queryByText("Synthetic cached list text")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Carregar versões anteriores" })).not.toBeInTheDocument();
  const restore = screen.getByRole("button", { name: "Restaurar versão" });
  const saveAndRestore = screen.getByRole("button", { name: "Salvar alterações e restaurar" });
  const discardAndRestore = screen.getByRole("button", { name: "Descartar alterações locais e restaurar" });
  for (const button of [restore, saveAndRestore, discardAndRestore]) {
    expect(button).toBeDisabled();
    fireEvent.click(button);
  }
  expect(onRestoreVersion).not.toHaveBeenCalled();
});

test.each([
  ["list", 403], ["detail", 403], ["list", 404], ["detail", 404],
] as const)("explicitly reopening history recovers from a denied %s refetch (%s) while retaining the editor draft", async (target, status) => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Synthetic cached list text", false, 0));
  function EditorWithSession() {
    const client = useQueryClient();
    client.setQueryData(SESSION_QUERY_KEY, { draftScope: "synthetic-history-scope" });
    return <SceneEditor bookId={sceneForPlanning.bookId} sceneId={sceneForPlanning.id} canMutateStructure onSceneDeleted={vi.fn()} />;
  }
  const view = renderWithClient(<EditorWithSession />);
  const editor = await screen.findByRole("textbox", { name: "Editor sintético" });
  fireEvent.change(editor, { target: { value: "Synthetic local draft retained" } });
  const drafts = () => listDrafts("synthetic-history-scope", sceneForPlanning.bookId, sceneForPlanning.id);
  expect(drafts()[0].contentText).toBe("Synthetic local draft retained");
  fireEvent.click(screen.getByRole("button", { name: /Histórico/ }));
  await screen.findByText("Texto antigo completo");

  const queryKey = target === "list" ? queryKeys.sceneVersions(sceneForPlanning.id) : queryKeys.sceneVersion(sceneForPlanning.id, "version-1");
  const api = target === "list" ? apiMocks.listSceneVersions : apiMocks.getSceneVersion;
  api.mockRejectedValue(new ApiError("Synthetic denied", status));
  await act(async () => { await view.queryClient.refetchQueries({ queryKey, exact: true }); });
  await screen.findByText(target === "list" ? /Não foi possível carregar o histórico\./ : /Não foi possível carregar esta versão\./);
  expect(screen.getByRole("region", { name: "Prévia da versão" })).not.toHaveTextContent("Texto antigo completo");
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(editor).toHaveValue("Synthetic local draft retained");
  expect(drafts()[0].contentText).toBe("Synthetic local draft retained");

  const recoveredList = deferred<SceneVersionPage>();
  const recoveredDetail = deferred<ReturnType<typeof versionDetail>>();
  apiMocks.listSceneVersions.mockReturnValue(recoveredList.promise);
  apiMocks.getSceneVersion.mockReturnValue(recoveredDetail.promise);
  // A fresh cache entry is not successful reauthorization after reopening.
  view.queryClient.setQueryDefaults(queryKeys.sceneVersions(sceneForPlanning.id), { staleTime: 60_000 });
  fireEvent.click(screen.getByRole("button", { name: /Histórico/ }));
  expect(screen.queryByText("Synthetic cached list text")).not.toBeInTheDocument();
  expect(screen.queryByText("Texto antigo completo")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  await act(async () => { recoveredList.resolve(versionPage("version-1", "Synthetic recovered list", false, 0)); });
  expect(await screen.findByText("Synthetic recovered list")).toBeVisible();
  expect(screen.queryByText("Texto antigo completo")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  await act(async () => { recoveredDetail.resolve(versionDetail("version-1", "Synthetic recovered preview")); });
  expect(await screen.findByText("Synthetic recovered preview")).toBeVisible();
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeEnabled();
  expect(editor).toHaveValue("Synthetic local draft retained");
  expect(drafts()[0].contentText).toBe("Synthetic local draft retained");
  expect(apiMocks.restoreSceneVersion).not.toHaveBeenCalled();
});

test("history has an Editorial dialog, named scroll regions and an accessible selected version", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  renderPanel();
  const dialog = screen.getByRole("dialog", { name: "Histórico da cena" });
  expect(dialog).toHaveClass("bg-surface-panel", "rounded-editorial-panel");
  expect(within(dialog).getByRole("heading", { name: "Histórico da cena" })).toHaveClass("font-editorial");
  const list = screen.getByRole("region", { name: "Versões da cena" });
  expect(list).toHaveAttribute("tabindex", "0");
  const selected = await within(list).findByRole("button", { current: true });
  expect(selected).toHaveTextContent("Texto sintético");
  expect(selected).toHaveClass("bg-selection", "focus-visible:ring-focus");
  const preview = screen.getByRole("region", { name: "Prévia da versão" });
  expect(preview).toHaveAttribute("tabindex", "0");
  expect(await within(preview).findByText("Texto antigo completo")).toBeVisible();
});

test("closing by Escape returns focus without scrolling the opener", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const opener = document.createElement("button");
  document.body.appendChild(opener);
  opener.focus();
  const focus = vi.spyOn(opener, "focus");
  const onClose = vi.fn();
  const view = renderPanel({ onClose });
  expect(screen.getByRole("button", { name: "Fechar" })).toHaveFocus();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(onClose).toHaveBeenCalledOnce();
  view.unmount();
  expect(opener).toHaveFocus();
  expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  opener.remove();
});

// jsdom has no native Tab traversal/top layer. These assertions prove the
// component's boundary handling; real traversal requires editorial-history.e2e.ts.
test("Tab and Shift+Tab wrap at the current dialog boundaries without consuming interior navigation", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  renderPanel();
  await screen.findByText("Texto antigo completo");
  const close = screen.getByRole("button", { name: "Fechar" });
  const restore = screen.getByRole("button", { name: "Restaurar versão" });
  expect(document.activeElement).toBe(close);
  expect(restore).toBeEnabled();

  const reverseAllowed = fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(restore);
  expect(reverseAllowed).toBe(false);
  expect(fireEvent.keyDown(restore, { key: "Tab", shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(restore, { key: "Tab" })).toBe(false);
  expect(document.activeElement).toBe(close);
  expect(fireEvent.keyDown(close, { key: "Tab" })).toBe(true);
  expect(fireEvent.keyDown(close, { key: "Tab", ctrlKey: true, shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(close, { key: "Tab", altKey: true, shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(close, { key: "Tab", metaKey: true, shiftKey: true })).toBe(true);
  expect(fireEvent.keyDown(close, { key: "ArrowDown" })).toBe(true);
});

test("Tab boundaries follow asynchronous history and preview readiness without stealing focus", async () => {
  const page = deferred<SceneVersionPage>();
  const detail = deferred<ReturnType<typeof versionDetail>>();
  apiMocks.listSceneVersions.mockReturnValue(page.promise);
  apiMocks.getSceneVersion.mockReturnValue(detail.promise);
  renderPanel();
  const close = screen.getByRole("button", { name: "Fechar" });
  const restore = screen.getByRole("button", { name: "Restaurar versão" });
  const preview = screen.getByRole("region", { name: "Prévia da versão" });
  expect(restore).toBeDisabled();
  expect(close).toHaveFocus();
  const reverseAllowed = fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
  expect(preview).toHaveFocus();
  expect(reverseAllowed).toBe(false);
  expect(fireEvent.keyDown(preview, { key: "Tab" })).toBe(false);
  expect(close).toHaveFocus();

  await act(async () => { page.resolve(versionPage("version-1", "Texto sintético", false, 0)); });
  await waitFor(() => expect(apiMocks.getSceneVersion).toHaveBeenCalled());
  expect(restore).toBeDisabled();
  expect(close).toHaveFocus();
  await act(async () => { detail.resolve(versionDetail("version-1", "Texto antigo completo")); });
  await waitFor(() => expect(restore).toBeEnabled());
  expect(close).toHaveFocus();
  expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(false);
  expect(restore).toHaveFocus();
});

test("Tab boundaries include dirty-restore choices and exclude controls disabled during restore", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const onClose = vi.fn();
  const view = renderPanel({ hasUnsavedContent: true, contentSaveInFlight: true, onClose });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  const cancel = screen.getByRole("button", { name: "Cancelar" });
  const close = screen.getByRole("button", { name: "Fechar" });
  expect(cancel).toHaveFocus();
  expect(screen.getByRole("button", { name: "Descartar alterações locais e restaurar" })).toBeDisabled();
  const forwardAllowed = fireEvent.keyDown(cancel, { key: "Tab" });
  expect(close).toHaveFocus();
  expect(forwardAllowed).toBe(false);
  expect(fireEvent.keyDown(close, { key: "Tab", shiftKey: true })).toBe(false);
  expect(cancel).toHaveFocus();
  fireEvent.click(cancel);
  const restore = screen.getByRole("button", { name: "Restaurar versão" });
  expect(restore).toHaveFocus();
  expect(fireEvent.keyDown(restore, { key: "Tab" })).toBe(false);
  expect(close).toHaveFocus();

  view.rerender(<SceneVersionHistoryPanel {...panelProps} restorePending onClose={onClose} />);
  const list = screen.getByRole("region", { name: "Versões da cena" });
  const preview = screen.getByRole("region", { name: "Prévia da versão" });
  expect(close).toBeDisabled();
  expect(restore).toBeDisabled();
  list.focus();
  expect(fireEvent.keyDown(list, { key: "Tab", shiftKey: true })).toBe(false);
  expect(preview).toHaveFocus();
  expect(fireEvent.keyDown(preview, { key: "Tab" })).toBe(false);
  expect(list).toHaveFocus();
  expect(onClose).not.toHaveBeenCalled();
});

test("a pending or failed preview cannot dispatch a restore and late detail cannot replace selection", async () => {
  const detail = deferred<ReturnType<typeof versionDetail>>();
  apiMocks.listSceneVersions.mockResolvedValue({ ...versionPage("version-1", "Recente", false, 0), items: [
    ...versionPage("version-1", "Recente", false, 0).items,
    ...versionPage("version-2", "Anterior", false, 0).items,
  ] });
  apiMocks.getSceneVersion.mockImplementation((_scene: string, id: string) => id === "version-1" ? detail.promise : Promise.reject(new Error("synthetic")));
  const restore = vi.fn();
  renderPanel({ onRestoreVersion: restore });
  await waitFor(() => expect(apiMocks.getSceneVersion).toHaveBeenCalledWith(sceneForPlanning.id, "version-1"));
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
  await screen.findByText("Não foi possível carregar esta versão.");
  await act(async () => { detail.resolve(versionDetail("version-1", "Resposta atrasada")); });
  expect(screen.queryByText("Resposta atrasada")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  expect(restore).not.toHaveBeenCalled();
});

test("dirty restore keeps both explicit choices, focuses Cancel and blocks dismissal while pending", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const view = renderPanel({ hasUnsavedContent: true, contentSaveInFlight: true, onRestoreVersion: restore, onClose });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  const prompt = screen.getByRole("group", { name: "Existem alterações locais não salvas." });
  expect(prompt).toHaveClass("bg-status-warning-surface");
  expect(within(prompt).getByRole("button", { name: "Cancelar" })).toHaveFocus();
  expect(within(prompt).getByRole("button", { name: "Descartar alterações locais e restaurar" })).toBeDisabled();
  fireEvent.click(within(prompt).getByRole("button", { name: "Salvar alterações e restaurar" }));
  expect(restore).toHaveBeenCalledWith("version-1", "SAVE_AND_RESTORE");
  view.rerender(<SceneVersionHistoryPanel {...panelProps} hasUnsavedContent restorePending onClose={onClose} onRestoreVersion={restore} />);
  expect(screen.getByRole("button", { name: "Fechar" })).toBeDisabled();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("status", { name: "Estado da restauração" })).toHaveTextContent("Restaurando...");
});

test.each(["hidden", "inert"])("the native dialog suspends under a %s guard without losing selection or scroll", async attribute => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const view = renderPanel();
  const dialog = screen.getByRole("dialog") as HTMLDialogElement;
  const list = screen.getByRole("region", { name: "Versões da cena" });
  const selected = await within(list).findByRole("button", { current: true });
  selected.focus();
  list.scrollTop = 120;
  await act(async () => { view.container.setAttribute(attribute, ""); });
  expect(dialog.open).toBe(false);
  await act(async () => { view.container.removeAttribute(attribute); });
  expect(dialog.open).toBe(true);
  expect(within(list).getByRole("button", { current: true })).toBe(selected);
  expect(selected).toHaveFocus();
  expect(list.scrollTop).toBe(120);
});

test("loading, empty and failed history never offer a restore", async () => {
  const page = deferred<SceneVersionPage>();
  apiMocks.listSceneVersions.mockReturnValue(page.promise);
  const view = renderPanel();
  expect(screen.getByText("Carregando histórico...")).toBeVisible();
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  await act(async () => { page.resolve({ items: [], page: 0, size: 20, hasNext: false }); });
  expect(await screen.findByText("Nenhuma versão salva ainda.")).toBeVisible();
  expect(apiMocks.getSceneVersion).not.toHaveBeenCalled();
  apiMocks.listSceneVersions.mockRejectedValue(new Error("synthetic"));
  await act(async () => { await view.queryClient.refetchQueries(); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o histórico.");
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
});

test("a failed older page keeps the loaded history usable and can be retried", async () => {
  apiMocks.listSceneVersions.mockImplementation((_id: string, page: number) => page === 0
    ? Promise.resolve(versionPage("version-1", "Primeira pagina sintetica", true, 0))
    : Promise.reject(new ApiError("Synthetic unavailable", 500)));
  renderPanel();
  await screen.findByText("Texto antigo completo");

  fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));
  expect(await screen.findByText("Não foi possível carregar as versões anteriores.")).toBeVisible();
  expect(screen.getByText("Primeira pagina sintetica")).toBeVisible();
  expect(screen.getByRole("region", { name: "Prévia da versão" })).toHaveTextContent("Texto antigo completo");
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeEnabled();
  expect(screen.queryByText("Não foi possível carregar o histórico.")).not.toBeInTheDocument();

  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-2", "Segunda pagina sintetica", false, 1));
  fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));
  expect(await screen.findByText("Segunda pagina sintetica")).toBeVisible();
  expect(screen.getByText("Primeira pagina sintetica")).toBeVisible();
  expect(screen.queryByText("Não foi possível carregar as versões anteriores.")).not.toBeInTheDocument();
});

test.each(["older page", "preview"])("reopening after a failed %s shows only the loading state until the answer arrives", async failed => {
  apiMocks.listSceneVersions.mockImplementation((_id: string, page: number) => page === 0
    ? Promise.resolve(versionPage("version-1", "Primeira pagina sintetica", true, 0))
    : Promise.reject(new ApiError("Synthetic unavailable", 500)));
  const view = renderPanel();
  await screen.findByText("Texto antigo completo");
  if (failed === "older page") {
    fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));
    await screen.findByText("Não foi possível carregar as versões anteriores.");
  } else {
    apiMocks.getSceneVersion.mockRejectedValue(new ApiError("Synthetic unavailable", 500));
    await act(async () => { await view.queryClient.refetchQueries({ queryKey: queryKeys.sceneVersion(sceneForPlanning.id, "version-1"), exact: true }); });
    await screen.findByText("Não foi possível carregar esta versão.");
  }

  view.rerender(<p>Histórico fechado</p>);
  const reopened = deferred<SceneVersionPage>();
  const detail = deferred<ReturnType<typeof versionDetail>>();
  apiMocks.listSceneVersions.mockReturnValue(failed === "older page" ? reopened.promise
    : Promise.resolve(versionPage("version-1", "Primeira pagina sintetica", true, 0)));
  apiMocks.getSceneVersion.mockReturnValue(detail.promise);
  view.rerender(<SceneVersionHistoryPanel {...panelProps} />);
  await screen.findByText(failed === "older page" ? "Carregando histórico..." : /Carregando prévia/);
  expect(screen.queryByText(/Não foi possível carregar/)).not.toBeInTheDocument();

  await act(async () => {
    reopened.resolve(versionPage("version-1", "Primeira pagina sintetica", true, 0));
    detail.resolve(versionDetail("version-1", "Texto antigo completo"));
  });
  expect(await screen.findByText("Texto antigo completo")).toBeVisible();
  expect(screen.getByText("Primeira pagina sintetica")).toBeVisible();
});

test.each([401, 403, 404])("a %s on an older page still hides the whole history", async status => {
  apiMocks.listSceneVersions.mockImplementation((_id: string, page: number) => page === 0
    ? Promise.resolve(versionPage("version-1", "Primeira pagina sintetica", true, 0))
    : Promise.reject(new ApiError("Synthetic denied", status)));
  renderPanel();
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));
  await screen.findByText("Não foi possível carregar o histórico.");
  expect(screen.queryByText("Primeira pagina sintetica")).not.toBeInTheDocument();
  expect(screen.queryByText("Texto antigo completo")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
});

// Browsers may close a dialog without a cancelable "cancel" event (a repeated Escape, for example).
function closeNatively(dialog: HTMLElement) {
  dialog.removeAttribute("open");
  fireEvent(dialog, new Event("close"));
}

test("a native close is reported, but a restore in flight brings the dialog back", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Previa sintetica", false, 0));
  const onClose = vi.fn();
  const view = renderPanel({ onClose, restorePending: true });
  const dialog = screen.getByRole("dialog");
  closeNatively(dialog);
  expect(dialog).toHaveAttribute("open");
  expect(onClose).not.toHaveBeenCalled();

  view.rerender(<SceneVersionHistoryPanel {...panelProps} onClose={onClose} />);
  closeNatively(dialog);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("the close caused by a session guard does not dismiss the history", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Previa sintetica", false, 0));
  const onClose = vi.fn();
  const { container } = renderPanel({ onClose });
  const dialog = screen.getByRole("dialog");
  container.setAttribute("inert", "");
  await waitFor(() => expect(dialog).not.toHaveAttribute("open"));
  fireEvent(dialog, new Event("close"));
  container.removeAttribute("inert");
  await waitFor(() => expect(dialog).toHaveAttribute("open"));
  expect(onClose).not.toHaveBeenCalled();
});

test("Cancel returns to the restore control without dispatching a mutation", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn();
  renderPanel({ hasUnsavedContent: true, onRestoreVersion: restore });
  await screen.findByText("Texto antigo completo");
  const button = screen.getByRole("button", { name: "Restaurar versão" });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(button).toHaveFocus();
  expect(screen.queryByRole("group")).not.toBeInTheDocument();
  expect(restore).not.toHaveBeenCalled();
});

test("clean restore requires an Editorial confirmation, Escape cancels and returns focus", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn();
  const onClose = vi.fn();
  const nativeConfirm = vi.spyOn(window, "confirm");
  renderPanel({ onRestoreVersion: restore, onClose });
  await screen.findByText("Texto antigo completo");
  const origin = screen.getByRole("button", { name: "Restaurar versão" });
  fireEvent.click(origin);
  expect(nativeConfirm).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("button", { name: "Confirmar restauração" })).not.toBeInTheDocument();
  expect(origin).toHaveFocus();
  expect(restore).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test("clean confirmation dispatches the selected version once while the request is pending", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const pending = deferred<void>();
  const restore = vi.fn().mockReturnValue(pending.promise);
  renderPanel({ onRestoreVersion: restore });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  const confirm = screen.getByRole("button", { name: "Confirmar restauração" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(restore).toHaveBeenCalledTimes(1);
  expect(restore).toHaveBeenCalledWith("version-1", "RESTORE");
  await act(async () => pending.resolve());
});

test("an autosave completing while a dirty choice has focus leaves focus in the confirmation", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn();
  const view = renderPanel({ hasUnsavedContent: true, onRestoreVersion: restore });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  screen.getByRole("button", { name: "Salvar alterações e restaurar" }).focus();
  view.rerender(<SceneVersionHistoryPanel {...panelProps} hasUnsavedContent={false} onRestoreVersion={restore} />);
  expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  expect(restore).not.toHaveBeenCalled();
});

test("cancel after a denied refetch focuses an available control", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn();
  const view = renderPanel({ onRestoreVersion: restore });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versão" }));
  apiMocks.listSceneVersions.mockRejectedValue(new ApiError("Synthetic denied", 403));
  await act(async () => { await view.queryClient.refetchQueries({ queryKey: queryKeys.sceneVersions(sceneForPlanning.id), exact: true }); });
  await screen.findByText("Não foi possível carregar o histórico.");
  expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(screen.getByRole("button", { name: "Fechar" })).toHaveFocus();
  expect(restore).not.toHaveBeenCalled();
});

test("load more requests the next history page and appends older versions", async () => {
  apiMocks.listSceneVersions.mockImplementation((_sceneId: string, page = 0) =>
    Promise.resolve(page === 0 ? versionPage("version-1", "Texto recente", true, 0) : versionPage("version-2", "Texto antigo", false, 1))
  );

  renderPanel();

  expect(await screen.findByText("Texto recente")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));

  expect(await screen.findByText("Texto antigo")).toBeInTheDocument();
  expect(screen.getByText("Texto recente")).toBeInTheDocument();
  expect(apiMocks.listSceneVersions).toHaveBeenCalledWith(sceneForPlanning.id, 1);
});

test("load more is hidden when the first history page has no next page", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto unico", false, 0));

  renderPanel();

  expect(await screen.findByText("Texto unico")).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Carregar versões anteriores" })).not.toBeInTheDocument();
  });
});

const panelProps = {
  sceneId: sceneForPlanning.id,
  hasUnsavedContent: false,
  contentSaveInFlight: false,
  restoreDisabled: false,
  restorePending: false,
  restoreError: null,
  onClose: vi.fn(),
  onRestoreVersion: vi.fn(),
};

function renderPanel(overrides: Partial<React.ComponentProps<typeof SceneVersionHistoryPanel>> = {}) {
  return renderWithClient(<SceneVersionHistoryPanel {...panelProps} {...overrides} />);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

function versionPage(versionId: string, preview: string, hasNext: boolean, page: number): SceneVersionPage {
  return {
    items: [
      {
        id: versionId,
        sceneId: sceneForPlanning.id,
        originalSceneId: sceneForPlanning.id,
        sceneTitleSnapshot: sceneForPlanning.title,
        wordCount: 2,
        source: "MANUAL_SAVE",
        createdAt: "2026-06-08T10:00:00Z",
        contentTextPreview: preview,
      },
    ],
    page,
    size: 20,
    hasNext,
  };
}

function versionDetail(versionId: string, contentText: string) {
  return {
    id: versionId,
    sceneId: sceneForPlanning.id,
    originalSceneId: sceneForPlanning.id,
    sceneTitleSnapshot: sceneForPlanning.title,
    wordCount: 2,
    source: "MANUAL_SAVE" as const,
    createdAt: "2026-06-08T10:00:00Z",
    contentTextPreview: contentText,
    contentJson: "{}",
    contentText,
  };
}
