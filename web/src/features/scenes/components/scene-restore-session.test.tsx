import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryObserver, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { QueryProvider } from "@/components/providers/query-provider";
import { SessionGuard } from "@/features/auth/components/session-guard";
import { SceneEditor } from "@/features/scenes/components/scene-editor";
import type { Scene } from "@/features/scenes/types";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";
import { adoptRestoreNoticeScope, settleRestoreNotice, startRestoreNotice } from "@/features/scenes/restore-notice";
import { sceneForPlanning } from "@/test/fixtures";

// Real provider, guard, editor and history: only a full session check can remount the editor.
const api = vi.hoisted(() => ({
  listSceneVersions: vi.fn(), getSceneVersion: vi.fn(), getScene: vi.fn(), updateScene: vi.fn(),
  updateSceneContent: vi.fn(), restoreSceneVersion: vi.fn(), deleteScene: vi.fn(),
}));
const authApi = vi.hoisted(() => ({ login: vi.fn(), fetchSession: vi.fn(), logout: vi.fn() }));
vi.mock("@/features/scenes/api/scenes-api", () => api);
vi.mock("@/features/auth/api/auth-api", () => authApi);
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/books/book-1" }));
vi.mock("@/features/scenes/components/scene-ai-analysis-panel", () => ({ SceneAiAnalysisPanel: () => null }));
vi.mock("@/features/scenes/components/scene-content-editor", () => ({
  SceneContentEditor: ({ contentText, sourceSceneId, onContentChange }: {
    contentText: string; sourceSceneId: string; onContentChange: (id: string, json: string, text: string) => void;
  }) => <textarea aria-label="Editor sintético" value={contentText}
    onChange={event => onContentChange(sourceSceneId, JSON.stringify({ text: event.target.value }), event.target.value)} />,
}));

const session = {
  draftScope: "synthetic-scope-a",
  user: { displayName: "Autor A", email: "autor-a@iwrite.local" },
  activeWorkspace: { name: "Espaço A", role: "OWNER" },
};
const version = {
  id: "version-1", sceneId: sceneForPlanning.id, originalSceneId: sceneForPlanning.id, sceneTitleSnapshot: "Cena",
  source: "MANUAL_SAVE", wordCount: 2, createdAt: "2026-06-08T10:00:00Z", contentTextPreview: "Prévia sintética",
};
const otherScene: Scene = { ...sceneForPlanning, id: "scene-other", title: "Outra cena", canEditContent: true, contentRevision: 1, contentText: "Texto da outra cena" };
let serverScene: Scene;
let finishRestore: (applied: boolean) => void;
let refuseRestore: (status: number) => void;
let queryClient: QueryClient;
function CaptureClient() { queryClient = useQueryClient(); return null; }

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  // The notices live in the module: no test may inherit one from the test before it.
  adoptRestoreNoticeScope("synthetic-scope-none");
  serverScene = { ...sceneForPlanning, canEditContent: true, contentRevision: 3, contentText: "Texto original" };
  api.getScene.mockImplementation(async (id: string) => ({ ...(id === otherScene.id ? otherScene : serverScene) }));
  api.listSceneVersions.mockImplementation(async () => ({ items: [version], page: 0, size: 20, hasNext: false }));
  api.getSceneVersion.mockImplementation(async () => ({ ...version, contentJson: null, contentText: "Texto antigo" }));
  api.restoreSceneVersion.mockImplementation(() => new Promise((resolve, reject) => {
    refuseRestore = status => reject(new ApiError("Synthetic refusal", status));
    finishRestore = applied => {
      if (!applied) return reject(new ApiError("Synthetic failure", 500));
      serverScene = { ...serverScene, contentRevision: serverScene.contentRevision + 1, contentText: "Texto restaurado" };
      resolve({ ...serverScene });
    };
  }));
  authApi.fetchSession.mockImplementation(async () => ({ ...session }));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => { vi.useRealTimers(); });

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function switchWindow() {
  act(() => { window.dispatchEvent(new Event("blur")); });
  await act(async () => { window.dispatchEvent(new Event("focus")); });
}
function app(sceneId: string | null, bookId = "book-1") {
  return <QueryProvider><CaptureClient /><SessionGuard>
    {sceneId ? <SceneEditor bookId={bookId} sceneId={sceneId} canMutateStructure onSceneDeleted={vi.fn()} /> : <p>Fora do editor</p>}
  </SessionGuard></QueryProvider>;
}
let show: (sceneId: string | null, bookId?: string) => void;
async function openEditor() {
  const view = render(app(sceneForPlanning.id));
  show = (sceneId, bookId) => view.rerender(app(sceneId, bookId));
  return screen.findByLabelText("Editor sintético");
}
/** Browser history can leave the scene behind the open dialog: to another scene, or out of the editor. */
async function leaveTo(place: "another scene" | "another page") {
  show(place === "another scene" ? otherScene.id : null);
  if (place === "another scene") await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto da outra cena"));
  else expect(screen.getByText("Fora do editor")).toBeVisible();
}
async function comeBack() {
  show(sceneForPlanning.id);
  await waitFor(() => expect(screen.getByLabelText("Editor sintético")).not.toHaveValue("Texto da outra cena"));
}
const RUNNING = /Uma restauração desta cena ainda está em andamento/;
const PLACES = ["another scene", "another page"] as const;
async function openRestorePrompt() {
  fireEvent.click(screen.getByRole("button", { name: "Histórico" }));
  const restore = await screen.findByRole("button", { name: "Restaurar versão" });
  await waitFor(() => expect(restore).toBeEnabled());
  fireEvent.click(restore);
}
async function startRestore(choice = "Confirmar restauração") {
  await openRestorePrompt();
  fireEvent.click(screen.getByRole("button", { name: choice }));
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledTimes(1));
}
async function retryAfterOutage() {
  fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
  return screen.findByLabelText("Editor sintético");
}

describe("a restore interrupted by a session check", () => {
  test("still warns after the check times out and the editor is recreated", async () => {
    await openEditor();
    await startRestore();
    await switchWindow();
    await advance(15_100);
    await act(async () => finishRestore(true));

    expect(await retryAfterOutage()).toHaveValue("Texto restaurado");
    expect(screen.getByRole("alert")).toHaveTextContent("Confira o texto da cena antes de tentar novamente");
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Área de leitura da cena" })).toHaveFocus();
  });

  test("still warns when the scene cannot be read again after the restore answered", async () => {
    await openEditor();
    await startRestore();
    await switchWindow();
    api.getScene.mockRejectedValue(new ApiError("Synthetic outage", 503));
    await act(async () => finishRestore(true));
    await advance(8_000);
    api.getScene.mockImplementation(async () => ({ ...serverScene }));

    expect(await retryAfterOutage()).toHaveValue("Texto restaurado");
    expect(screen.getByRole("alert")).toHaveTextContent("Confira o texto da cena antes de tentar novamente");
  });

  test("says that nothing was restored when it was lost while still saving", async () => {
    let finishSave!: () => void;
    api.updateSceneContent.mockImplementation(() => new Promise(resolve => {
      finishSave = () => {
        serverScene = { ...serverScene, contentRevision: 4, contentText: "Texto local", contentJson: JSON.stringify({ text: "Texto local" }) };
        resolve({ ...serverScene });
      };
    }));
    fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
    await openRestorePrompt();
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações e restaurar" }));
    await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
    await switchWindow();
    await advance(15_100);
    await act(async () => finishSave());
    await retryAfterOutage();

    expect(screen.getByText(/A versão não foi restaurada/)).toBeVisible();
    expect(api.restoreSceneVersion).not.toHaveBeenCalled();
  });

  test("points to the server text while the editor keeps the local one", async () => {
    const editor = await openEditor();
    fireEvent.change(editor, { target: { value: "Texto local" } });
    await startRestore("Descartar alterações locais e restaurar");
    await switchWindow();
    await act(async () => finishRestore(true));

    const notice = await screen.findByText(/Seu texto local foi mantido/);
    expect(notice).toHaveTextContent("Compare-o com o texto no servidor antes de tentar novamente");
    expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto local");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByText(/Seu texto local foi mantido/)).not.toBeInTheDocument();
  });

  test("is not announced to another account, nor to the first one when it comes back", async () => {
    await openEditor();
    await startRestore();
    authApi.fetchSession.mockImplementation(async () => ({ ...session, draftScope: "synthetic-scope-b" }));
    await switchWindow();
    await act(async () => finishRestore(true));
    await advance(100);
    expect(await screen.findByLabelText("Editor sintético")).toBeVisible();
    expect(screen.queryByText(/restauração foi interrompida/)).not.toBeInTheDocument();

    authApi.fetchSession.mockImplementation(async () => ({ ...session }));
    await switchWindow();
    await advance(100);
    expect(await screen.findByLabelText("Editor sintético")).toBeVisible();
    expect(screen.queryByText(/restauração foi interrompida/)).not.toBeInTheDocument();
  });

  test("does not send the author to a comparison that is not on screen", async () => {
    fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
    await startRestore("Descartar alterações locais e restaurar");
    await switchWindow();
    await act(async () => finishRestore(false));

    // The scene was read again and nothing changed there, so there is no newer text to compare.
    const notice = await screen.findByText(/Seu texto local foi mantido/);
    expect(notice).toHaveTextContent("pode ser salvo automaticamente");
    expect(notice).not.toHaveTextContent("Compare");
    expect(screen.queryByRole("button", { name: "Comparar versões" })).not.toBeInTheDocument();
  });

  test("stays hidden from an editor of another account", async () => {
    await openEditor();
    const target = { bookId: "book-1", sceneId: sceneForPlanning.id, keepsLocalText: false };
    act(() => settleRestoreNotice(startRestoreNotice({ ...target, scope: "synthetic-scope-b" }), "unknown"));
    expect(screen.queryByText(/restauração foi interrompida/)).not.toBeInTheDocument();
    act(() => settleRestoreNotice(startRestoreNotice({ ...target, scope: session.draftScope }), "unknown"));
    expect(screen.getByText(/restauração foi interrompida/)).toBeVisible();
  });

  test("survives a session that ended, for the same author to see after signing in", async () => {
    await openEditor();
    await startRestore();
    authApi.fetchSession.mockImplementation(async () => null);
    await switchWindow();
    await act(async () => finishRestore(true));
    await advance(100);
    expect(screen.queryByLabelText("Editor sintético")).not.toBeInTheDocument();

    authApi.fetchSession.mockImplementation(async () => ({ ...session }));
    await switchWindow();
    await advance(100);
    expect(await screen.findByLabelText("Editor sintético")).toBeVisible();
    expect(screen.getByText(/Confira o texto da cena antes de tentar novamente/)).toBeVisible();
  });

  test("a restore whose outcome is shown leaves no notice behind", async () => {
    await openEditor();
    await startRestore();
    // Its own dialog already reports the progress.
    expect(screen.getByRole("status", { name: "Estado da restauração" })).toBeVisible();
    expect(screen.queryByText(RUNNING)).not.toBeInTheDocument();
    await act(async () => finishRestore(true));
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
    expect(screen.queryByText(/restauração foi interrompida|A versão foi restaurada/)).not.toBeInTheDocument();
  });
});

describe("a restore the author walks away from", () => {
  test.each(PLACES)("shows the restored text when it finishes after a visit to %s", async place => {
    await openEditor();
    await startRestore();
    await leaveTo(place);
    await comeBack();
    expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto original");
    expect(screen.getByText(RUNNING)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await act(async () => finishRestore(true));
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
    expect(screen.queryByText(RUNNING)).not.toBeInTheDocument();
    expect(screen.getByText(/A versão foi restaurada depois que você saiu desta cena/)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test.each(PLACES)("shows the restored text when it finishes during a visit to %s", async place => {
    await openEditor();
    await startRestore();
    await leaveTo(place);
    await act(async () => finishRestore(true));
    expect(screen.queryByText(/A versão foi restaurada/)).not.toBeInTheDocument();
    await comeBack();
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
    expect(screen.getByText(/A versão foi restaurada depois que você saiu desta cena/)).toBeVisible();
  });

  test.each(PLACES)("still reports a failure that arrives during a visit to %s", async place => {
    await openEditor();
    await startRestore();
    await leaveTo(place);
    await act(async () => finishRestore(false));
    await comeBack();
    expect(await screen.findByRole("alert")).toHaveTextContent("o resultado não pôde ser confirmado");
  });

  test.each(PLACES)("never says that nothing was restored while it still runs, after a visit to %s", async place => {
    let finishSave!: () => void;
    api.updateSceneContent.mockImplementation(() => new Promise(resolve => {
      finishSave = () => {
        serverScene = { ...serverScene, contentRevision: 4, contentText: "Texto local", contentJson: JSON.stringify({ text: "Texto local" }) };
        resolve({ ...serverScene });
      };
    }));
    fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
    await openRestorePrompt();
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações e restaurar" }));
    await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
    await leaveTo(place);
    await comeBack();
    expect(screen.getByText(RUNNING)).toBeVisible();
    expect(screen.queryByText(/A versão não foi restaurada/)).not.toBeInTheDocument();

    await act(async () => finishSave());
    await advance(100);
    expect(screen.getByText(/A versão não foi restaurada/)).toBeVisible();
    expect(api.restoreSceneVersion).not.toHaveBeenCalled();
  });

  test("cannot be started twice for the same scene, nor dismissed before it ends", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    await comeBack();
    expect(screen.queryByRole("button", { name: "Entendi" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Histórico" }));
    await waitFor(() => expect(screen.getByLabelText("Prévia da versão")).toHaveTextContent("Texto antigo"));
    expect(screen.getByRole("button", { name: "Restaurar versão" })).toBeDisabled();
    expect(screen.getByRole("dialog")).toHaveTextContent(RUNNING);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));

    await act(async () => finishRestore(false));
    expect(await screen.findByRole("alert")).toHaveTextContent("o resultado não pôde ser confirmado");
  });

  test("keeps its notice, only in its own scene and book, while another scene is restored", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    await act(async () => finishRestore(false));
    expect(screen.queryByText(/o resultado não pôde ser confirmado/)).not.toBeInTheDocument();

    api.restoreSceneVersion.mockImplementationOnce(async () => ({ ...otherScene, contentRevision: 2, contentText: "Outra restaurada" }));
    await openRestorePrompt();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar restauração" }));
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Outra restaurada"));

    show(sceneForPlanning.id, "book-2");
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto original"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    show(sceneForPlanning.id);
    expect(await screen.findByRole("alert")).toHaveTextContent("o resultado não pôde ser confirmado");
  });

  test("does not claim success over the old text while the scene is still being read", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    await comeBack();
    let finishRead!: () => void;
    api.getScene.mockImplementation(() => new Promise(resolve => { finishRead = () => resolve({ ...serverScene }); }));
    await act(async () => finishRestore(true));
    expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto original");
    expect(screen.queryByText(/A versão foi restaurada depois/)).not.toBeInTheDocument();
    expect(screen.getByText(/Atualizando o texto da cena/)).toBeVisible();

    await act(async () => finishRead());
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
    expect(screen.getByText(/A versão foi restaurada depois/)).toBeVisible();
  });

  test("mentions the text typed while waiting, whichever way the restore was started", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    await comeBack();
    fireEvent.change(screen.getByLabelText("Editor sintético"), { target: { value: "Texto digitado na espera" } });
    await act(async () => finishRestore(true));
    expect(await screen.findByText(/A versão foi restaurada depois.*Seu texto local foi mantido. Compare-o/)).toBeVisible();
    expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto digitado na espera");
    expect(screen.getByRole("button", { name: "Comparar versões" })).toBeVisible();
  });

  test("points to the recoverable draft when the discarded text was kept", async () => {
    fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
    await startRestore("Descartar alterações locais e restaurar");
    await leaveTo("another page");
    await act(async () => finishRestore(true));
    await comeBack();
    expect(await screen.findByText(/A versão foi restaurada depois.*Seu texto local foi mantido. Compare-o/)).toBeVisible();
    expect(screen.getByLabelText("Texto recuperável")).toHaveValue("Texto local");
  });

  test.each([403, 404, 409])("says that the server refused it when the answer is %s", async status => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    await act(async () => refuseRestore(status));
    await comeBack();
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("O servidor recusou a restauração");
    expect(notice).not.toHaveTextContent("não pôde ser confirmado");
  });

  test("refreshes the outline and the dashboard, which still show the old count", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    queryClient.setQueryData(queryKeys.outline("book-1"), {});
    queryClient.setQueryData(queryKeys.bookDashboard("book-1"), {});
    await act(async () => finishRestore(true));
    expect(queryClient.getQueryState(queryKeys.outline("book-1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.bookDashboard("book-1"))?.isInvalidated).toBe(true);
  });

  test("starts no read for the account that replaced its own", async () => {
    await openEditor();
    await startRestore();
    await leaveTo("another scene");
    act(() => { queryClient.setQueryData(SESSION_QUERY_KEY, { ...session, draftScope: "synthetic-scope-b" }); });
    await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toBeVisible());
    queryClient.setQueryData(queryKeys.outline("book-1"), {});
    await act(async () => finishRestore(true));
    expect(queryClient.getQueryState(queryKeys.outline("book-1"))?.isInvalidated).toBe(false);
  });
});

test("an answer that crosses a session check refreshes the outline only once the check ends", async () => {
  await openEditor();
  await startRestore();
  queryClient.setQueryData(queryKeys.outline("book-1"), {});
  const invalidated = () => queryClient.getQueryState(queryKeys.outline("book-1"))?.isInvalidated;
  // Observed, as in the workspace: the check would drop an entry that nobody reads.
  const stop = new QueryObserver(queryClient, { queryKey: queryKeys.outline("book-1"), enabled: false }).subscribe(() => undefined);
  let finishSession!: () => void;
  authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { finishSession = () => resolve({ ...session }); }));
  await switchWindow();
  await act(async () => finishRestore(true));
  await waitFor(() => expect(finishSession).toBeDefined());
  expect(invalidated()).toBe(false);
  await act(async () => finishSession());
  await waitFor(() => expect(invalidated()).toBe(true));
  stop();
});

test("a save refused before the restore left is not reported as a refused restore", async () => {
  let refuseSave!: () => void;
  api.updateSceneContent.mockImplementation(() => new Promise((_resolve, reject) => {
    refuseSave = () => reject(new ApiError("Synthetic conflict", 409));
  }));
  fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
  await advance(1_300);
  expect(api.updateSceneContent).toHaveBeenCalledTimes(1);
  await openRestorePrompt();
  fireEvent.click(screen.getByRole("button", { name: "Salvar alterações e restaurar" }));
  await leaveTo("another scene");
  await act(async () => refuseSave());
  await comeBack();
  expect(await screen.findByText(/interrompida antes do envio/)).toBeVisible();
  expect(screen.queryByText(/O servidor recusou a restauração/)).not.toBeInTheDocument();
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
});

test.each([true, false])("a save that never answers does not hold the restore forever (author stays: %s)", async stays => {
  api.updateSceneContent.mockImplementation(() => new Promise(() => undefined));
  fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
  await openRestorePrompt();
  fireEvent.click(screen.getByRole("button", { name: "Salvar alterações e restaurar" }));
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  if (!stays) {
    await leaveTo("another scene");
    await comeBack();
    expect(screen.getByText(RUNNING)).toBeVisible();
  }
  await advance(30_100);
  expect(screen.getByText(stays ? /Não foi possível salvar as alterações locais antes de restaurar/ : /interrompida antes do envio/)).toBeVisible();
  if (stays) expect(screen.getByRole("button", { name: "Fechar" })).toBeEnabled();
  expect(screen.queryByText(RUNNING)).not.toBeInTheDocument();
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
});

test("a restore refused because the scene changed can be tried again on the current text", async () => {
  await openEditor();
  api.restoreSceneVersion.mockImplementationOnce(async () => {
    serverScene = { ...serverScene, contentRevision: 7, contentText: "Texto mais novo" };
    throw new ApiError("Synthetic conflict", 409);
  });
  await startRestore();
  expect(await screen.findByRole("alert")).toHaveTextContent("A cena mudou no servidor");
  await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto mais novo"));
  fireEvent.click(screen.getByRole("button", { name: "Confirmar restauração" }));
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledTimes(2));
  expect(api.restoreSceneVersion.mock.calls[1][2]).toMatchObject({ expectedContentRevision: 7 });
});

test("a conflict with local text leads to the comparison, after which the restore works", async () => {
  fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
  api.restoreSceneVersion.mockImplementationOnce(async () => {
    serverScene = { ...serverScene, contentRevision: 7, contentText: "Texto mais novo" };
    throw new ApiError("Synthetic conflict", 409);
  });
  await startRestore("Descartar alterações locais e restaurar");
  expect(await screen.findByText(/A cena mudou no servidor.*Feche o histórico e use Comparar versões/)).toBeVisible();
  expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto local");

  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  fireEvent.click(screen.getByRole("button", { name: "Comparar versões" }));
  expect(screen.getByLabelText("Texto no servidor")).toHaveValue("Texto mais novo");
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Usar rascunho sobre a revisão atual" })));
  await openRestorePrompt();
  fireEvent.click(screen.getByRole("button", { name: "Descartar alterações locais e restaurar" }));
  await waitFor(() => expect(api.restoreSceneVersion).toHaveBeenCalledTimes(2));
  expect(api.restoreSceneVersion.mock.calls[1][2]).toMatchObject({ expectedContentRevision: 7 });
  await act(async () => finishRestore(true));
  await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
});

test("an autosave that never answers does not hold the restore forever", async () => {
  api.updateSceneContent.mockImplementation(() => new Promise(() => undefined));
  fireEvent.change(await openEditor(), { target: { value: "Texto local" } });
  await advance(1_300);
  expect(api.updateSceneContent).toHaveBeenCalledTimes(1);
  await openRestorePrompt();
  fireEvent.click(screen.getByRole("button", { name: "Salvar alterações e restaurar" }));
  await advance(30_100);
  expect(screen.getByText(/Não foi possível confirmar o conteúdo atual/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Fechar" })).toBeEnabled();
  expect(api.restoreSceneVersion).not.toHaveBeenCalled();
});

test("a restore the server never answered in time asks to check the scene, which is read again", async () => {
  await openEditor();
  api.restoreSceneVersion.mockImplementation(async () => {
    serverScene = { ...serverScene, contentRevision: 4, contentText: "Texto restaurado" };
    throw new DOMException("Synthetic timeout", "TimeoutError");
  });
  await startRestore();
  expect(await screen.findByRole("alert")).toHaveTextContent("O servidor não respondeu a tempo, e o resultado não pôde ser confirmado. Confira o texto da cena");
  await waitFor(() => expect(screen.getByLabelText("Editor sintético")).toHaveValue("Texto restaurado"));
});

test("a preview interrupted after the history was denied is not read again", async () => {
  api.listSceneVersions.mockImplementation(async (_id: string, page: number) => {
    if (page) throw new ApiError("Synthetic denial", 403);
    return { items: [version], page: 0, size: 20, hasNext: true };
  });
  await openEditor();
  api.getSceneVersion.mockImplementation(() => new Promise(() => undefined));
  fireEvent.click(screen.getByRole("button", { name: "Histórico" }));
  await screen.findByText("Carregando prévia...");
  fireEvent.click(screen.getByRole("button", { name: "Carregar versões anteriores" }));
  await screen.findByText("Não foi possível carregar o histórico.");
  await switchWindow();
  await advance(100);
  expect(screen.getByText("Não foi possível carregar o histórico.")).toBeVisible();
  expect(api.getSceneVersion).toHaveBeenCalledTimes(1);
});

test.each(["first", "second"])("history loads after a window switch interrupts its %s opening", async opening => {
  await openEditor();
  const history = screen.getByRole("button", { name: "Histórico" });
  if (opening === "second") {
    fireEvent.click(history);
    await screen.findByText("Texto antigo");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  }
  api.listSceneVersions.mockImplementation(() => new Promise(() => undefined));
  fireEvent.click(history);
  await screen.findByText("Carregando histórico...");
  api.listSceneVersions.mockImplementation(async () => ({ items: [version], page: 0, size: 20, hasNext: false }));
  await switchWindow();
  await advance(100);

  expect(await screen.findByText("Prévia sintética")).toBeVisible();
  expect(await screen.findByText("Texto antigo")).toBeVisible();
});

test("a preview interrupted by a window switch loads again", async () => {
  await openEditor();
  api.getSceneVersion.mockImplementationOnce(() => new Promise(() => undefined));
  fireEvent.click(screen.getByRole("button", { name: "Histórico" }));
  await screen.findByText("Carregando prévia...");
  await switchWindow();
  await advance(100);
  expect(await screen.findByText("Texto antigo")).toBeVisible();
});
