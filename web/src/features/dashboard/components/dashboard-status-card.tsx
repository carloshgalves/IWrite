import { Badge } from "@/components/ui/badge";
import { formatSceneCount, ROW_BUTTON } from "@/features/dashboard/components/dashboard-presentation";
import type { StatusCountResponse } from "@/features/dashboard/types";
import type { SceneStatus } from "@/features/scenes/types";

type DashboardStatusCardProps = {
  status: StatusCountResponse;
  onOpen: () => void;
};

const statusLabels: Record<SceneStatus, string> = {
  IDEA: "Ideia",
  PLANNED: "Planejada",
  DRAFT: "Rascunho",
  WRITTEN: "Escrita",
  REVISED: "Revisada",
  FINAL: "Final",
};

export function DashboardStatusCard({ status, onOpen }: DashboardStatusCardProps) {
  const label = statusLabels[status.status];

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Ver cenas com status ${label}`}
      className={`flex w-full flex-col justify-between p-3 text-left ${ROW_BUTTON}`}
    >
      <span className="flex items-start justify-between gap-3">
        <span>
          <span className="block text-sm font-medium text-ink-primary">{label}</span>
          <span className="mt-2 block text-xs text-ink-muted">{formatNumber(status.wordCount)} palavras</span>
        </span>
        <Badge variant="outline">{formatSceneCount(status.scenesCount)}</Badge>
      </span>
    </button>
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}
