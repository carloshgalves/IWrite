import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { restoreSceneVersion } from "@/features/scenes/api/scenes-api";
import { RESTORE_TIMEOUT_MS } from "@/features/scenes/restore-timeout";

const setCookie = (value: string) => { document.cookie = `XSRF-TOKEN=${value}`; };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn((_path: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason));
  })));
});
afterEach(() => {
  setCookie("; max-age=0");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each([
  ["the restore", "synthetic", "/api/scenes/scene-1/versions/version-1/restore"],
  ["its CSRF token", "; max-age=0", "/api/auth/csrf"],
])("a restore ends at its time limit when %s is never answered", async (_step, cookie, path) => {
  setCookie(cookie);
  const settled = vi.fn();
  void restoreSceneVersion("scene-1", "version-1", { expectedContentRevision: 1, operationId: "operation-1" })
    .catch(error => settled(error.name));
  await vi.advanceTimersByTimeAsync(RESTORE_TIMEOUT_MS - 1);
  expect(vi.mocked(fetch).mock.calls.map(call => call[0])).toEqual([path]);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toHaveBeenCalledWith("TimeoutError");
});
