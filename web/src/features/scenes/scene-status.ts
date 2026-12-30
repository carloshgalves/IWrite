import type { SceneStatus } from "@/features/scenes/types";

/** Reader-facing names; the enum itself never reaches the interface. */
export const SCENE_STATUS_LABELS: Record<SceneStatus, string> = {
  IDEA: "Ideia",
  PLANNED: "Planejada",
  DRAFT: "Rascunho",
  WRITTEN: "Escrita",
  REVISED: "Revisada",
  FINAL: "Final",
};
