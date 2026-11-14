import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { SceneVersionHistoryPanel } from "@/features/scenes/components/scene-version-history-panel";
import type { SceneVersionPage } from "@/features/scenes/types";
import { sceneForPlanning } from "@/test/fixtures";
import { renderWithClient } from "@/test/test-utils";

const apiMocks = vi.hoisted(() => ({
  listSceneVersions: vi.fn(),
  getSceneVersion: vi.fn(),
}));

vi.mock("@/features/scenes/api/scenes-api", () => apiMocks);

beforeEach(() => {
  vi.restoreAllMocks();
  apiMocks.listSceneVersions.mockReset();
  apiMocks.getSceneVersion.mockReset();
  apiMocks.getSceneVersion.mockResolvedValue(versionDetail("version-1", "Texto antigo completo"));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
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
  const restore = screen.getByRole("button", { name: "Restaurar versao" });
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
  const restore = screen.getByRole("button", { name: "Restaurar versao" });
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
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versao" }));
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
  const restore = screen.getByRole("button", { name: "Restaurar versao" });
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
  expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
  await screen.findByText("Nao foi possivel carregar esta versao.");
  await act(async () => { detail.resolve(versionDetail("version-1", "Resposta atrasada")); });
  expect(screen.queryByText("Resposta atrasada")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versao" }));
  expect(restore).not.toHaveBeenCalled();
});

test("dirty restore keeps both explicit choices, focuses Cancel and blocks dismissal while pending", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const view = renderPanel({ hasUnsavedContent: true, contentSaveInFlight: true, onRestoreVersion: restore, onClose });
  await screen.findByText("Texto antigo completo");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versao" }));
  const prompt = screen.getByRole("group", { name: "Existem alteracoes locais nao salvas." });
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
  expect(screen.getByText("Carregando historico...")).toBeVisible();
  expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
  await act(async () => { page.resolve({ items: [], page: 0, size: 20, hasNext: false }); });
  expect(await screen.findByText("Nenhuma versao salva ainda.")).toBeVisible();
  expect(apiMocks.getSceneVersion).not.toHaveBeenCalled();
  apiMocks.listSceneVersions.mockRejectedValue(new Error("synthetic"));
  await act(async () => { await view.queryClient.refetchQueries(); });
  expect(await screen.findByRole("alert")).toHaveTextContent("Nao foi possivel carregar o historico.");
  expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
});

test("Cancel returns to the restore control without dispatching a mutation", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto sintético", false, 0));
  const restore = vi.fn();
  renderPanel({ hasUnsavedContent: true, onRestoreVersion: restore });
  await screen.findByText("Texto antigo completo");
  const button = screen.getByRole("button", { name: "Restaurar versao" });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
  expect(button).toHaveFocus();
  expect(screen.queryByRole("group")).not.toBeInTheDocument();
  expect(restore).not.toHaveBeenCalled();
});

test("load more requests the next history page and appends older versions", async () => {
  apiMocks.listSceneVersions.mockImplementation((_sceneId: string, page = 0) =>
    Promise.resolve(page === 0 ? versionPage("version-1", "Texto recente", true, 0) : versionPage("version-2", "Texto antigo", false, 1))
  );

  renderPanel();

  expect(await screen.findByText("Texto recente")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Carregar versoes anteriores" }));

  expect(await screen.findByText("Texto antigo")).toBeInTheDocument();
  expect(screen.getByText("Texto recente")).toBeInTheDocument();
  expect(apiMocks.listSceneVersions).toHaveBeenCalledWith(sceneForPlanning.id, 1);
});

test("load more is hidden when the first history page has no next page", async () => {
  apiMocks.listSceneVersions.mockResolvedValue(versionPage("version-1", "Texto unico", false, 0));

  renderPanel();

  expect(await screen.findByText("Texto unico")).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByRole("button", { name: "Carregar versoes anteriores" })).not.toBeInTheDocument();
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
