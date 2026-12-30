import { afterEach, expect, test, vi } from "vitest";
import { RESTORE_TIMEOUT_MS, restoreSceneVersion } from "@/features/scenes/api/scenes-api";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test("a restore that is never answered ends when its time limit does", async () => {
  const limit = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(limit.signal);
  document.cookie = "XSRF-TOKEN=synthetic";
  vi.stubGlobal("fetch", vi.fn((_path: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason));
  })));
  const restoring = restoreSceneVersion("scene-1", "version-1", { expectedContentRevision: 1, operationId: "operation-1" });
  const failed = expect(restoring).rejects.toMatchObject({ name: "TimeoutError" });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  limit.abort(new DOMException("Synthetic timeout", "TimeoutError"));
  await failed;
  expect(timeout).toHaveBeenCalledWith(RESTORE_TIMEOUT_MS);
});
