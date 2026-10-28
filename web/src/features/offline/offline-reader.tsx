"use client";

import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { OFFLINE_CHANGED, offlineScope, readOfflineWorkingSet } from "./working-set";

function subscribeConnectivity(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
export function useOnline() {
  return useSyncExternalStore(subscribeConnectivity, () => navigator.onLine, () => true);
}

/** Separate consultation surface: no editor, draft recovery, AI or server mutation is mounted. */
export function OfflineReader() {
  const [, refresh] = useReducer(value => value + 1, 0);
  const [selected, setSelected] = useState<string | null>(null);
  // Another tab may adopt a new account while this reader remains mounted. It must not follow it.
  const [scope] = useState(offlineScope);
  const { scenes, expired } = readOfflineWorkingSet(scope);
  const earliestDeadline = Math.min(...scenes.map(entry => entry.deadline));
  const current = scenes.find(entry => entry.scene.sceneId === selected)?.scene;

  useEffect(() => {
    const timer = Number.isFinite(earliestDeadline)
      ? window.setTimeout(refresh, Math.max(0, earliestDeadline - Date.now())) : undefined;
    // Suspension may delay timers; becoming visible must check the deadline again immediately.
    const events = ["focus", "pageshow", "storage", OFFLINE_CHANGED];
    events.forEach(event => window.addEventListener(event, refresh));
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, refresh));
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [earliestDeadline]);

  return (
    <main className="mx-auto grid max-w-4xl gap-4 p-6">
      <p role="status">Offline — somente consulta. Edição, IA e colaboração exigem conexão.</p>
      <h1 className="text-xl font-semibold">Cenas disponíveis neste dispositivo</h1>
      {expired ? <p role="alert">Autorização offline expirada. Reconecte para revalidar o acesso.</p> : null}
      {!scenes.length && !expired ? <p>Nenhuma cena autorizada disponível offline. Reconecte para preparar a consulta.</p> : null}
      <nav aria-label="Cenas offline" className="flex flex-wrap gap-3">
        {scenes.map(({ scene, deadline }) => (
          <button key={scene.sceneId} type="button" onClick={() => setSelected(scene.sceneId)}
            className="rounded border p-3" aria-pressed={selected === scene.sceneId}>
            {scene.title} — válida até {new Date(deadline).toLocaleString("pt-BR")}
          </button>
        ))}
      </nav>
      {current ? <article aria-label="Consulta offline da cena">
        <h2 className="text-lg font-semibold">{current.title}</h2>
        <p className="whitespace-pre-wrap">{current.contentText}</p>
      </article> : null}
    </main>
  );
}
