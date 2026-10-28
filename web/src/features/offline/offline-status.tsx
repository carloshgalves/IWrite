"use client";
import { useSyncExternalStore } from "react";
function subscribe(listener: () => void) {
  window.addEventListener("online", listener); window.addEventListener("offline", listener);
  return () => { window.removeEventListener("online", listener); window.removeEventListener("offline", listener); };
}
export function useOnline() { return useSyncExternalStore(subscribe, () => navigator.onLine, () => true); }
export function OfflineStatus() {
  return <main className="mx-auto grid max-w-3xl gap-4 p-6">
    <p role="status">Offline — edição, IA e colaboração exigem conexão.</p>
    <a href="/offline/index.html">Abrir consulta offline previamente preparada</a>
    <p>Somente leitura, com senha local e autorização de até 72 horas. Rascunhos pendentes serão recuperados após reautorização online.</p>
  </main>;
}
