"use client";

import { type FormEvent, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError, apiRequest } from "@/lib/api/client";
import { beginOfflineValidation, rejectOfflineValidation, saveOfflineScene, type OfflineScene } from "./working-set";
import { installOfflineShell } from "./install-shell";

export function PrepareOfflineScene({ sceneId, bookId, scope }: { sceneId: string; bookId: string; scope?: string }) {
  const [pending, setPending] = useState(false), [message, setMessage] = useState("");
  const preparation = useMutation({
    // Start the session-generation guard before any asynchronous preparation work.
    mutationFn: async () => {
      await installOfflineShell();
      return apiRequest<OfflineScene>(`/api/scenes/${sceneId}/offline`);
    },
  });
  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scope || pending) return;
    const form = event.currentTarget;
    const password = new FormData(form).get("offlinePassword") as string;
    form.reset();
    const validation = beginOfflineValidation(scope);
    setPending(true); setMessage("");
    try {
      const scene = await preparation.mutateAsync();
      if (scene.sceneId !== sceneId || scene.bookId !== bookId) {
        setMessage("Não foi possível preparar a consulta offline."); return;
      }
      setMessage(await saveOfflineScene(scene, validation, password)
        ? "Cena disponível offline por até 72 horas após esta validação. Use a senha local para consultar."
        : "Não foi possível armazenar a cena. A cópia anterior é preservada se ainda estiver autorizada. Revalide e tente novamente.");
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) rejectOfflineValidation(validation);
      setMessage("Não foi possível validar a cena ou instalar a consulta offline. É necessário HTTPS, armazenamento disponível e suporte a service worker e Web Locks.");
    } finally { setPending(false); }
  }
  return <details className="border-b p-4">
    <summary>Preparar consulta offline desta cena</summary>
    <p>Uma cena por vez, somente leitura para Owner, por até 72 horas desde a validação online. É possível reabrir o navegador ou aplicativo sem rede dentro desse prazo; reabrir não o renova. O aplicativo bloqueia expiração e retrocessos observáveis do relógio, mas não pode garantir o vencimento se relógio e armazenamento forem adulterados enquanto estiver fechado. Substitui a preparação anterior. Não use em dispositivo compartilhado sem uma senha local exclusiva. A senha não é recuperável; se a esquecer, prepare novamente online.</p>
    <form onSubmit={prepare} className="flex flex-wrap items-center gap-3 py-3">
      <label>Senha local (mínimo 16 caracteres)<input name="offlinePassword" type="password" autoComplete="new-password" minLength={16} required className="ml-2 rounded border p-2" /></label>
      <button type="submit" disabled={pending || !scope} className="rounded border p-2">{pending ? "Preparando…" : "Preparar cena para consulta offline"}</button>
    </form>
    {message ? <p role="status">{message}</p> : null}
    <a href="/offline/index.html">Abrir consulta offline</a>
  </details>;
}
