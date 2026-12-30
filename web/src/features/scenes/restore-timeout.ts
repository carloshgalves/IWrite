/** Without a limit, a connection that never answers would keep the scene from being restored again. */
export const RESTORE_TIMEOUT_MS = 30_000;

/** Aborts the work with a `TimeoutError` once the limit passes. `AbortSignal.timeout` is newer than some browsers in use. */
export async function abortAfterRestoreTimeout<T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException("A restauração excedeu o tempo limite.", "TimeoutError")),
    RESTORE_TIMEOUT_MS
  );
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/** Stops waiting, without cancelling: a save the restore depends on may still finish on its own. */
export async function waitWithinRestoreTimeout<T>(pending: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), RESTORE_TIMEOUT_MS); });
  try {
    return await Promise.race([pending, limit]);
  } finally {
    clearTimeout(timer);
  }
}
