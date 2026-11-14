import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, test, vi } from "vitest";
import { SceneVersionHistoryPanel } from "@/features/scenes/components/scene-version-history-panel";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";
import { renderWithClient } from "@/test/test-utils";

const api = vi.hoisted(() => ({ listSceneVersions: vi.fn(), getSceneVersion: vi.fn() }));
vi.mock("@/features/scenes/api/scenes-api", () => api);

const detail = (id: string) => ({
  id, sceneId: "synthetic-scene", originalSceneId: "synthetic-scene",
  sceneTitleSnapshot: "Synthetic title", wordCount: 2, source: "MANUAL_SAVE" as const,
  createdAt: "2026-06-08T10:00:00Z", contentTextPreview: `Synthetic summary ${id}`,
  contentJson: "{}", contentText: `Synthetic detail ${id}`,
});
const page = { items: [detail("one"), detail("two")], page: 0, size: 20, hasNext: true };

beforeEach(() => {
  vi.resetAllMocks();
  api.listSceneVersions.mockResolvedValue(page);
  api.getSceneVersion.mockImplementation((_scene: string, id: string) => Promise.resolve(detail(id)));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

test.each([401, 403, 404])("detail denial %s blocks selection of another cached version and background recovery", async status => {
  const restore = vi.fn();
  const view = renderWithClient(<SceneVersionHistoryPanel sceneId="synthetic-scene"
    hasUnsavedContent contentSaveInFlight={false} restoreDisabled={false} restorePending={false}
    restoreError={null} onClose={vi.fn()} onRestoreVersion={restore} />);
  await screen.findByText("Synthetic detail one");
  const other = screen.getByRole("button", { name: /Synthetic summary two/ });
  fireEvent.click(other);
  await screen.findByText("Synthetic detail two");
  fireEvent.click(screen.getByRole("button", { name: /Synthetic summary one/ }));
  await screen.findByText("Synthetic detail one");
  fireEvent.click(screen.getByRole("button", { name: "Restaurar versao" }));

  const key = queryKeys.sceneVersion("synthetic-scene", "one");
  api.getSceneVersion.mockRejectedValue(new ApiError("Synthetic denied", status));
  await act(async () => { await view.queryClient.refetchQueries({ queryKey: key, exact: true }); });
  await screen.findByText("Nao foi possivel carregar esta versao.");
  expect(view.queryClient.getQueryData(key)).toEqual(detail("one"));
  expect(view.queryClient.getQueryData(queryKeys.sceneVersion("synthetic-scene", "two"))).toEqual(detail("two"));
  const pending = deferred<ReturnType<typeof detail>>();
  api.getSceneVersion.mockReturnValue(pending.promise);
  // Attempt the same click that exposed a different cached detail after denial.
  // A closed history gate removes this control, including its React event target.
  fireEvent.click(other);
  expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
  expect(screen.queryByText(/Synthetic summary/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Synthetic detail/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Carregar versoes anteriores" })).not.toBeInTheDocument();
  for (const name of ["Restaurar versao", "Salvar alterações e restaurar", "Descartar alterações locais e restaurar"]) {
    const button = screen.getByRole("button", { name });
    expect(button).toBeDisabled();
    fireEvent.click(button);
  }
  expect(restore).not.toHaveBeenCalled();

  // Neither a late response nor successful background refetch is explicit recovery.
  await act(async () => { pending.resolve(detail("two")); });
  api.getSceneVersion.mockImplementation((_scene: string, id: string) => Promise.resolve(detail(id)));
  await act(async () => {
    await view.queryClient.refetchQueries({ queryKey: queryKeys.sceneVersions("synthetic-scene") });
  });
  await waitFor(() => expect(view.queryClient.isFetching()).toBe(0));
  expect(screen.queryByText(/Synthetic summary|Synthetic detail/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
  expect(restore).not.toHaveBeenCalled();
});

test.each([
  ["list", 401], ["list", 403], ["list", 404], ["detail", 401], ["detail", 403], ["detail", 404],
] as const)("%s denial %s is not retried automatically even when the client enables retries", async (target, status) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 1, retryDelay: 0 } } });
  const retry = deferred<typeof page | ReturnType<typeof detail>>();
  let refetch: Promise<void> | undefined;
  const view = render(<QueryClientProvider client={client}>
    <SceneVersionHistoryPanel sceneId="synthetic-scene" hasUnsavedContent={false}
      contentSaveInFlight={false} restoreDisabled={false} restorePending={false}
      restoreError={null} onClose={vi.fn()} onRestoreVersion={vi.fn()} />
  </QueryClientProvider>);
  try {
    await screen.findByText("Synthetic detail one");
    const request = target === "list" ? api.listSceneVersions : api.getSceneVersion;
    request.mockRejectedValueOnce(new ApiError("Synthetic denied", status)).mockReturnValue(retry.promise);
    await act(async () => {
      refetch = client.refetchQueries({ queryKey: target === "list"
        ? queryKeys.sceneVersions("synthetic-scene") : queryKeys.sceneVersion("synthetic-scene", "one"), exact: true });
    });
    await waitFor(() => expect(screen.queryByText("Synthetic detail one")).not.toBeInTheDocument());
    expect(screen.queryByText(/Synthetic summary/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restaurar versao" })).toBeDisabled();
    await refetch;
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => {
      retry.resolve(target === "list" ? page : detail("one"));
      await refetch;
      view.unmount();
      await client.cancelQueries();
      client.clear();
    });
  }
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
