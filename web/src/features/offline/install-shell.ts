/** Install only the static consultation shell; no Next document or API response is cached. */
export async function installOfflineShell(): Promise<void> {
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    throw new Error("offline-shell-unavailable");
  }
  const registration = await navigator.serviceWorker.register("/offline-sw.js", { scope: "/", updateViaCache: "none" });
  const worker = registration.active ?? registration.installing ?? registration.waiting;
  if (!worker) throw new Error("offline-shell-unavailable");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error("offline-shell-timeout")); }, 15000);
    function cleanup() { clearTimeout(timer); worker?.removeEventListener("statechange", changed); }
    function changed() {
      if (worker?.state === "activated") { cleanup(); resolve(); }
      else if (worker?.state === "redundant") { cleanup(); reject(new Error("offline-shell-unavailable")); }
    }
    worker.addEventListener("statechange", changed);
    changed();
  });
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { cleanup(); reject(new Error("offline-shell-timeout")); }, 15000);
    function cleanup() { clearTimeout(timer); channel.port1.close(); channel.port2.close(); }
    channel.port1.onmessage = event => {
      cleanup();
      if (event.data === true) resolve(); else reject(new Error("offline-shell-unavailable"));
    };
    try { worker.postMessage("PREPARE_OFFLINE_SHELL", [channel.port2]); }
    catch (error) { cleanup(); reject(error); }
  });
}
