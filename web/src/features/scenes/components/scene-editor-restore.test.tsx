import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SceneEditor } from "@/features/scenes/components/scene-editor";
import type { SceneRestoreNoticeMessage, SceneVersionRestoreMode } from "@/features/scenes/components/scene-version-history-panel";
import { sceneForPlanning } from "@/test/fixtures";
import { renderWithClient } from "@/test/test-utils";
import { beginSessionValidation, endSessionValidation } from "@/features/auth/session-validation";
import { queryKeys } from "@/lib/query/keys";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { adoptRestoreNoticeScope } from "@/features/scenes/restore-notice";
import { listDrafts } from "@/features/scenes/drafts/draft-store";

const mocks = vi.hoisted(() => ({
  getScene: vi.fn(),
  updateScene: vi.fn(),
  updateSceneContent: vi.fn(),
  restoreSceneVersion: vi.fn(),
  deleteScene: vi.fn(),
  analyzeScene: vi.fn(),
  randomUUID: vi.fn(),
}));

vi.mock("@/features/scenes/api/scenes-api", () => ({
  getScene: mocks.getScene,
  updateScene: mocks.updateScene,
  updateSceneContent: mocks.updateSceneContent,
  restoreSceneVersion: mocks.restoreSceneVersion,
  deleteScene: mocks.deleteScene,
}));

vi.mock("@/features/scenes/api/analyze-scene", () => ({
  analyzeScene: mocks.analyzeScene,
}));

vi.mock("@/features/scenes/components/scene-content-editor", () => ({
  SceneContentEditor: ({
    sourceSceneId,
    contentText,
    onContentChange,
  }: {
    sourceSceneId: string;
    contentText: string;
    onContentChange: (sceneId: string, contentJson: string, contentText: string) => void;
  }) => (
    <div>
      <p data-testid="editor-content">{contentText}</p>
      <button type="button" onClick={() => onContentChange(sourceSceneId, "{\"type\":\"doc-2\"}", "Texto mais novo")}>Alterar novamente</button>
      <button type="button" onClick={() => onContentChange(sourceSceneId, "{\"type\":\"doc\"}", "Novo texto")}>
        Alterar conteudo
      </button>
    </div>
  ),
}));

vi.mock("@/features/scenes/components/scene-version-history-panel", () => ({
  SceneVersionHistoryPanel: ({
    onRestoreVersion,
    contentSaveInFlight,
    restorePending,
    restoreError,
    restoreNotice,
  }: {
    contentSaveInFlight: boolean;
    restorePending: boolean;
    restoreError: string | null;
    restoreNotice?: SceneRestoreNoticeMessage | null;
    onRestoreVersion: (versionId: string, mode: SceneVersionRestoreMode) => Promise<void>;
  }) => (
    <div>
      {restoreError && <p role="alert">{restoreError}</p>}
      {restoreNotice && <p role={restoreNotice.variant === "error" ? "alert" : "status"}>{restoreNotice.text}</p>}
      <button type="button" disabled={restorePending} onClick={() => void onRestoreVersion("version-1", "RESTORE")}>
        Restore clean
      </button>
      <button type="button" disabled={restorePending}>Close history</button>
      <button type="button" onClick={() => void onRestoreVersion("version-1", "SAVE_AND_RESTORE")}>
        Save and restore
      </button>
      <button type="button" disabled={contentSaveInFlight} onClick={() => void onRestoreVersion("version-1", "DISCARD_AND_RESTORE")}>
        Discard and restore
      </button>
    </div>
  ),
}));

/** Settles a request while the same account is being checked again, as a window switch does. */
async function crossSessionCheck(settle: () => void) {
  let token!: symbol;
  act(() => { token = beginSessionValidation(); });
  await act(async () => { settle(); await Promise.resolve(); });
  act(() => endSessionValidation(token));
}

describe("SceneEditor restore orchestration", () => {
  beforeEach(() => {
    adoptRestoreNoticeScope("synthetic-scope-none");
    localStorage.clear();
    vi.clearAllMocks();
    mocks.randomUUID.mockReset();
    mocks.updateSceneContent.mockReset();
    mocks.randomUUID
      .mockReturnValueOnce("save-operation")
      .mockReturnValueOnce("restore-operation")
      .mockReturnValue("later-operation");
    vi.stubGlobal("crypto", {
      randomUUID: mocks.randomUUID,
    });
    mocks.getScene.mockResolvedValue({ ...sceneForPlanning, contentRevision: 3 });
    mocks.updateScene.mockResolvedValue(sceneForPlanning);
    mocks.updateSceneContent.mockResolvedValue({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 });
    mocks.restoreSceneVersion.mockResolvedValue({ ...sceneForPlanning, contentText: "Texto restaurado", contentRevision: 8 });
    mocks.deleteScene.mockResolvedValue(undefined);
    mocks.analyzeScene.mockResolvedValue({
      summary: "Resumo da análise",
      tone: "Tenso",
      pacing: "Crescente",
      strengths: ["Conflito claro"],
      issues: ["Transição rápida"],
      suggestions: ["Expandir a reação"],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test.each(["effect reconciled", "cache updated before effect"])("a delayed restore preserves the draft when a newer revision is %s", async timing => {
    const restoring = createDeferred<typeof sceneForPlanning>();
    mocks.restoreSceneVersion.mockReturnValueOnce(restoring.promise);
    const { queryClient } = renderEditor(true);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Discard and restore" }));
    await waitFor(() => expect(mocks.restoreSceneVersion).toHaveBeenCalledTimes(1));

    const newer = { ...sceneForPlanning, contentText: "Revisao remota mais recente", contentRevision: 5 };
    if (timing === "effect reconciled") {
      act(() => queryClient.setQueryData(queryKeys.scene(sceneForPlanning.id), newer));
      await screen.findByText(/Existe uma revisão mais recente/);
    }
    await act(async () => {
      if (timing === "cache updated before effect") queryClient.setQueryData(queryKeys.scene(sceneForPlanning.id), newer);
      restoring.resolve({ ...sceneForPlanning, contentText: "Restauracao atrasada", contentRevision: 4 });
      await restoring.promise;
    });

    expect(screen.getByTestId("editor-content")).toHaveTextContent("Novo texto");
    expect(queryClient.getQueryData<typeof sceneForPlanning>(queryKeys.scene(sceneForPlanning.id))?.contentRevision).toBe(5);
    expect(screen.getByText(/Não foi possível confirmar a revisão restaurada/)).toBeInTheDocument();
    expect(listDrafts("restore-test-scope", "book-1", sceneForPlanning.id)[0]?.contentText).toBe("Novo texto");
    expect(await screen.findByText(/Existe uma revisão mais recente/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Comparar versões" }));
    expect(screen.getByLabelText("Texto no servidor")).toHaveValue("Revisao remota mais recente");
    expect(screen.getByRole("button", { name: "Usar rascunho sobre a revisão atual" })).toBeEnabled();
  });

  test.each(["before", "after"])("same-account reconciliation %s restore settles releases its history controls without applying the obsolete response", async timing => {
    const restoring = createDeferred<typeof sceneForPlanning>();
    mocks.restoreSceneVersion.mockReturnValueOnce(restoring.promise);
    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Restore clean" }));
    await waitFor(() => expect(mocks.restoreSceneVersion).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Close history" })).toBeDisabled();

    let token!: symbol;
    act(() => { token = beginSessionValidation(); });
    try {
      if (timing === "before") act(() => endSessionValidation(token));
      await act(async () => {
        restoring.resolve({ ...sceneForPlanning, contentText: "Obsolete synthetic restore", contentRevision: 8 });
        await restoring.promise;
      });
    } finally {
      act(() => endSessionValidation(token));
    }

    expect(screen.getByTestId("editor-content")).toHaveTextContent(sceneForPlanning.contentText!);
    expect(screen.queryByText("Obsolete synthetic restore")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Close history" })).toBeEnabled());
    expect(screen.getByRole("button", { name: "Restore clean" })).toBeEnabled();
  });

  test.each(["resolved", "rejected"])("a session check during a restore that is later %s tells the author to verify the scene", async outcome => {
    const restoring = createDeferred<typeof sceneForPlanning>();
    mocks.restoreSceneVersion.mockReturnValueOnce(restoring.promise.then(value => {
      if (outcome === "rejected") throw new Error("Synthetic failure");
      return value;
    }));
    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Restore clean" }));
    await waitFor(() => expect(mocks.restoreSceneVersion).toHaveBeenCalledTimes(1));
    await crossSessionCheck(() => restoring.resolve({ ...sceneForPlanning, contentText: "Obsolete synthetic restore", contentRevision: 8 }));

    // The server may have applied it, so the notice must not claim that nothing changed.
    expect(await screen.findByRole("alert")).toHaveTextContent("Confira o texto da cena antes de tentar novamente");
    expect(screen.getByRole("button", { name: "Close history" })).toBeEnabled();
  });

  test("a session check while saving before a restore says that the scene was not replaced", async () => {
    const saving = createDeferred<typeof sceneForPlanning>();
    mocks.updateSceneContent.mockReturnValueOnce(saving.promise);
    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Save and restore" }));
    await waitFor(() => expect(mocks.updateSceneContent).toHaveBeenCalledTimes(1));
    await crossSessionCheck(() => saving.resolve({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 }));

    expect(await screen.findByRole("alert")).toHaveTextContent("A versão não foi restaurada");
    expect(mocks.restoreSceneVersion).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-content")).toHaveTextContent("Novo texto");
  });

  test("an old restore cannot release a newer workflow after switching away and back to the same scene", async () => {
    const oldRestore = createDeferred<typeof sceneForPlanning>();
    const currentRestore = createDeferred<typeof sceneForPlanning>();
    mocks.restoreSceneVersion.mockReturnValueOnce(oldRestore.promise).mockReturnValueOnce(currentRestore.promise);
    const view = renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Restore clean" }));
    await waitFor(() => expect(mocks.restoreSceneVersion).toHaveBeenCalledTimes(1));

    view.rerender(<SceneEditor bookId="book-1" sceneId={null} canMutateStructure onSceneDeleted={vi.fn()} />);
    view.rerender(<SceneEditor bookId="book-1" sceneId={sceneForPlanning.id} canMutateStructure onSceneDeleted={vi.fn()} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Restore clean" }));
    await waitFor(() => expect(mocks.restoreSceneVersion).toHaveBeenCalledTimes(2));

    await act(async () => {
      oldRestore.resolve({ ...sceneForPlanning, contentText: "Obsolete synthetic restore", contentRevision: 8 });
      await oldRestore.promise;
    });
    expect(screen.getByTestId("editor-content")).toHaveTextContent(sceneForPlanning.contentText!);
    expect(screen.getByRole("button", { name: "Close history" })).toBeDisabled();
    await act(async () => {
      currentRestore.resolve({ ...sceneForPlanning, contentText: "Current synthetic restore", contentRevision: 9 });
      await currentRestore.promise;
    });
    expect(screen.getByTestId("editor-content")).toHaveTextContent("Current synthetic restore");
    expect(screen.queryByRole("button", { name: "Close history" })).not.toBeInTheDocument();
  });

  test("save and restore preserves text typed while its save is in flight", async () => {
    const saving = createDeferred<typeof sceneForPlanning>();
    mocks.updateSceneContent.mockReturnValueOnce(saving.promise);
    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Save and restore" }));
    await waitFor(() => expect(mocks.updateSceneContent).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Alterar novamente" }));
    await act(async () => {
      saving.resolve({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 });
      await saving.promise;
    });
    expect(mocks.restoreSceneVersion).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-content")).toHaveTextContent("Texto mais novo");
  });

  test("discard and restore is allowed when only a queued autosave exists and cancels it", async () => {
    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Discard and restore" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.restoreSceneVersion).toHaveBeenCalledWith(sceneForPlanning.id, "version-1", {
      expectedContentRevision: 3,
      operationId: "save-operation",
    });
    expect(mocks.randomUUID).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    vi.useRealTimers();

    expect(mocks.updateSceneContent).not.toHaveBeenCalled();
  });

  test("discard and restore is disabled while a content save is in flight", async () => {
    const inFlightSave = createDeferred<typeof sceneForPlanning>();
    mocks.updateSceneContent.mockReturnValueOnce(inFlightSave.promise);

    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    vi.useRealTimers();
    await waitFor(() => expect(mocks.updateSceneContent).toHaveBeenCalledTimes(1));

    openHistory();
    const discardButton = screen.getByRole("button", { name: "Discard and restore" });
    expect(discardButton).toBeDisabled();
    fireEvent.click(discardButton);
    expect(mocks.restoreSceneVersion).not.toHaveBeenCalled();
    await act(async () => {
      inFlightSave.resolve({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 });
      await inFlightSave.promise;
    });
  });

  test("save and restore stays available during an in-flight save and waits safely", async () => {
    const inFlightSave = createDeferred<typeof sceneForPlanning>();
    mocks.updateSceneContent
      .mockReturnValueOnce(inFlightSave.promise)
      .mockResolvedValueOnce({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 });

    renderEditor();
    await screen.findByRole("heading", { name: sceneForPlanning.title });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Alterar conteudo" }));
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    vi.useRealTimers();
    await waitFor(() => expect(mocks.updateSceneContent).toHaveBeenCalledTimes(1));

    openHistory();
    fireEvent.click(screen.getByRole("button", { name: "Save and restore" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.restoreSceneVersion).not.toHaveBeenCalled();

    inFlightSave.resolve({ ...sceneForPlanning, contentText: "Novo texto", contentRevision: 4 });

    await waitFor(() => {
      expect(mocks.updateSceneContent).toHaveBeenNthCalledWith(2, sceneForPlanning.id, expect.objectContaining({
        source: "MANUAL_SAVE",
        expectedContentRevision: 4,
        operationId: "restore-operation",
      }));
      expect(mocks.restoreSceneVersion).toHaveBeenCalledWith(sceneForPlanning.id, "version-1", {
        expectedContentRevision: 4,
        operationId: expect.any(String),
      });
    });
  });
});

function openHistory() {
  fireEvent.click(screen.getByRole("button", { name: /Hist/ }));
}

function renderEditor(withDraftScope = false) {
  return renderWithClient(
    withDraftScope ? <SeedEditor /> : <Editor />
  );
}

function SeedEditor() {
  useQueryClient().setQueryData(SESSION_QUERY_KEY, { draftScope: "restore-test-scope" });
  return <Editor />;
}

function Editor() {
  return (
    <SceneEditor
      bookId="book-1"
      sceneId={sceneForPlanning.id}
      canMutateStructure
      onSceneDeleted={vi.fn()}
    />
  );
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}
