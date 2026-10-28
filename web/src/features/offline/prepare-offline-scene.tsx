"use client";

import { useState } from "react";
import { ApiError, apiRequest } from "@/lib/api/client";
import { beginOfflineValidation, rejectOfflineValidation, saveOfflineScene, type OfflineScene } from "./working-set";

export function PrepareOfflineScene({ sceneId, scope }: { sceneId: string; scope?: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function prepare() {
    if (!scope || pending) return;
    const validation = beginOfflineValidation(scope);
    setPending(true);
    setMessage("");
    try {
      const scene = await apiRequest<OfflineScene>(`/api/scenes/${sceneId}/offline`);
      if (scene.sceneId !== sceneId) {
        setMessage("Não foi possível preparar a consulta offline.");
        return;
      }
      setMessage(saveOfflineScene(scene, validation)
        ? "Cena disponível para consulta offline por até 24 horas após esta validação."
        : "Não foi possível armazenar a cena neste dispositivo. Revalide para tentar novamente.");
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) rejectOfflineValidation(validation);
      setMessage("Não foi possível validar o acesso. Reconecte e tente novamente.");
    } finally { setPending(false); }
  }
  return <div className="grid gap-2 border-b p-4">
    <button type="button" disabled={!scope || pending} onClick={() => void prepare()} className="justify-self-start rounded border px-3 py-2">
      {pending ? "Validando acesso…" : "Disponibilizar esta cena para consulta offline"}
    </button>
    {message ? <p role="status">{message}</p> : null}
  </div>;
}
