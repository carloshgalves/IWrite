import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { SceneEditor } from "./scene-editor";
import { renderWithClient } from "@/test/test-utils";
import { sceneForPlanning } from "@/test/fixtures";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { ApiError } from "@/lib/api/client";
import { clearDrafts, listDrafts } from "@/features/scenes/drafts/draft-store";

const api = vi.hoisted(() => ({ getScene: vi.fn(), updateSceneContent: vi.fn(), updateScene: vi.fn(), deleteScene: vi.fn(), restoreSceneVersion: vi.fn() }));
vi.mock("@/features/scenes/api/scenes-api", () => api);
vi.mock("@/features/scenes/components/scene-ai-analysis-panel", () => ({ SceneAiAnalysisPanel: () => null }));
vi.mock("@/features/scenes/components/scene-version-history-panel", () => ({ SceneVersionHistoryPanel: () => null }));
vi.mock("@/features/scenes/components/scene-content-editor", () => ({ SceneContentEditor: ({ contentText, readOnly, onContentChange, sourceSceneId }: { contentText: string; readOnly: boolean; sourceSceneId: string; onContentChange: (id: string, json: string, text: string) => void }) =>
  <textarea aria-label="Editor sintético" value={contentText} readOnly={readOnly} onChange={e => onContentChange(sourceSceneId, JSON.stringify({ type: "doc", text: e.target.value }), e.target.value)} />,
}));
const scene = { ...sceneForPlanning, contentRevision: 3 };
function Seed({ scope }: { scope: string }) {
  const client = useQueryClient();
  client.setQueryData(SESSION_QUERY_KEY, { draftScope: scope });
  return <SceneEditor bookId={scene.bookId} sceneId={scene.id} canMutateStructure onSceneDeleted={() => undefined} />;
}
async function mount(scope = "scope-a") {
  const view = renderWithClient(<Seed scope={scope} />);
  await screen.findByLabelText("Editor sintético");
  return view;
}
function edit(text = "Synthetic local draft") { fireEvent.change(screen.getByLabelText("Editor sintético"), { target: { value: text } }); }
function save() { fireEvent.click(screen.getByRole("button", { name: "Salvar conteúdo" })); }
beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks();
  api.getScene.mockResolvedValue(scene);
  api.updateSceneContent.mockRejectedValue(new ApiError("Unavailable", 500));
});
test("dirty text survives unmount/reload before the autosave debounce and is offered only after server authorization", async () => {
  const view = await mount(); edit();
  expect(listDrafts("scope-a", scene.bookId, scene.id)[0].contentText).toBe("Synthetic local draft");
  view.unmount();
  await mount();
  expect(await screen.findByRole("button", { name: "Recuperar rascunho" })).toBeVisible();
  expect(screen.getByLabelText("Editor sintético")).toHaveValue(scene.contentText);
  fireEvent.click(screen.getByRole("button", { name: "Recuperar rascunho" }));
  expect(screen.getByLabelText("Editor sintético")).toHaveValue("Synthetic local draft");
  expect(api.updateSceneContent).not.toHaveBeenCalled();
});
test("500 then reload retries the exact operation, source and revision instead of creating a duplicate", async () => {
  const view = await mount(); edit(); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  await screen.findByText("Erro ao salvar");
  const request = api.updateSceneContent.mock.calls[0][1];
  view.unmount(); await mount();
  fireEvent.click(await screen.findByRole("button", { name: "Recuperar rascunho" }));
  api.updateSceneContent.mockResolvedValue({ ...scene, ...request, contentRevision: 4 }); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(2));
  expect(api.updateSceneContent.mock.calls[1][1]).toEqual(request);
  await waitFor(() => expect(listDrafts("scope-a", scene.bookId, scene.id)).toEqual([]));
});
test("a newer remote revision requires comparison and explicit rebase before saving", async () => {
  const view = await mount(); edit(); view.unmount();
  api.getScene.mockResolvedValue({ ...scene, contentText: "Synthetic remote revision", contentRevision: 7 });
  await mount(); fireEvent.click(await screen.findByRole("button", { name: "Recuperar rascunho" }));
  save(); expect(api.updateSceneContent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Comparar versões" }));
  expect(screen.getByLabelText("Texto no servidor")).toHaveValue("Synthetic remote revision");
  fireEvent.click(screen.getByRole("button", { name: "Usar rascunho sobre a revisão atual" }));
  await waitFor(() => expect(screen.queryByText(/Existe uma revisão/)).not.toBeInTheDocument());
  save(); await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  expect(api.updateSceneContent.mock.calls[0][1].expectedContentRevision).toBe(7);
});
test("another account/workspace never sees a draft, even for the same scene id", async () => {
  const view = await mount(); edit(); view.unmount(); await mount("scope-b");
  expect(screen.queryByRole("button", { name: "Recuperar rascunho" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Editor sintético")).toHaveValue(scene.contentText);
});
test("observed revocation removes local copies; a late response cannot resurrect cleared drafts", async () => {
  let resolve!: (value: typeof scene) => void;
  api.updateSceneContent.mockImplementation(() => new Promise(r => { resolve = r; }));
  await mount(); edit(); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  edit("Newer synthetic text");
  act(() => clearDrafts());
  await act(async () => resolve({ ...scene, contentRevision: 4 }));
  expect(listDrafts("scope-a", scene.bookId, scene.id)).toEqual([]);
});
test.each([401, 403, 404])("a delayed %s from an ended session cannot erase a new draft after relogin", async status => {
  let reject!: (error: Error) => void;
  api.updateSceneContent.mockImplementation(() => new Promise((_resolve, r) => { reject = r; }));
  const oldView = await mount(); edit("Synthetic old session text"); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  oldView.unmount();
  act(() => clearDrafts());
  await mount(); edit("Synthetic new session text");
  const newDrafts = listDrafts("scope-a", scene.bookId, scene.id);
  expect(newDrafts).toHaveLength(1);

  await act(async () => reject(new ApiError("Old session denied", status)));

  expect(listDrafts("scope-a", scene.bookId, scene.id)).toEqual(newDrafts);
  expect(screen.getByLabelText("Editor sintético")).toHaveValue("Synthetic new session text");
});
test("a save refused because the session ended keeps the text for the same account", async () => {
  api.updateSceneContent.mockRejectedValue(new ApiError("Session ended", 401));
  await mount(); edit("Synthetic text typed before expiry"); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  await screen.findByText("Erro ao salvar");
  expect(listDrafts("scope-a", scene.bookId, scene.id).map(d => d.contentText)).toEqual(["Synthetic text typed before expiry"]);
});
test.each([403, 404])("a save refused with %s still removes the copies", async status => {
  api.updateSceneContent.mockRejectedValue(new ApiError("Denied", status));
  await mount(); edit(); save();
  await waitFor(() => expect(listDrafts("scope-a", scene.bookId, scene.id)).toEqual([]));
});
test("revoked content authority destroys recovery instead of presenting a stale editable scene", async () => {
  const view = await mount(); edit(); view.unmount();
  api.getScene.mockResolvedValue({ ...scene, canEditContent: false }); await mount();
  expect(screen.queryByRole("button", { name: "Recuperar rascunho" })).not.toBeInTheDocument();
  expect(listDrafts("scope-a", scene.bookId, scene.id)).toEqual([]);
});

test("typing during a save keeps the newer text recoverable and never claims it was saved", async () => {
  let resolve!: (value: typeof scene) => void;
  api.updateSceneContent.mockImplementation(() => new Promise(r => { resolve = r; }));
  const view = await mount(); edit("First synthetic text"); save();
  await waitFor(() => expect(api.updateSceneContent).toHaveBeenCalledTimes(1));
  edit("Second synthetic text");
  const request = api.updateSceneContent.mock.calls[0][1];
  await act(async () => resolve({ ...scene, ...request, contentRevision: 4 }));
  expect(screen.getByText("Digitando...")).toBeInTheDocument();
  expect(listDrafts("scope-a", scene.bookId, scene.id)[0]).toEqual(expect.objectContaining({
    contentText: "Second synthetic text", baseRevision: 4, pending: null,
  }));
  view.unmount(); await mount();
  expect(await screen.findByLabelText("Texto recuperável")).toHaveValue("Second synthetic text");
});

test("storage quota failure is visible and a dirty page cancels beforeunload", async () => {
  await mount();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  edit();
  expect(screen.getByText(/A cópia local falhou/)).toBeVisible();
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  vi.restoreAllMocks();
  api.updateSceneContent.mockResolvedValue({ ...scene,
    contentJson: JSON.stringify({ type: "doc", text: "Synthetic local draft" }),
    contentText: "Synthetic local draft", contentRevision: 4,
  });
  save();
  await waitFor(() => expect(screen.queryByText(/A cópia local falhou/)).not.toBeInTheDocument());
});
