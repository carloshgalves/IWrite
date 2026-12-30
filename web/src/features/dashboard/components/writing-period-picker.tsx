import { Button } from "@/components/ui/button";
import type { WritingProgressPeriod } from "@/features/dashboard/api/dashboard-api";

export const WRITING_PROGRESS_PERIODS: Array<{ value: WritingProgressPeriod; label: string; description: string }> = [
  { value: "7d", label: "7 dias", description: "Últimos 7 dias" },
  { value: "15d", label: "15 dias", description: "Últimos 15 dias" },
  { value: "30d", label: "30 dias", description: "Últimos 30 dias" },
  { value: "3m", label: "3 meses", description: "Últimos 3 meses" },
  { value: "6m", label: "6 meses", description: "Últimos 6 meses" },
  { value: "12m", label: "12 meses", description: "Últimos 12 meses" },
];

export function WritingPeriodPicker({ label, value, onChange }: { label: string; value: WritingProgressPeriod; onChange: (period: WritingProgressPeriod) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit max-w-full flex-wrap gap-1 rounded-editorial-panel border border-line-subtle bg-surface-subtle p-1">
      {WRITING_PROGRESS_PERIODS.map((period) => (
        <Button
          key={period.value}
          type="button"
          size="sm"
          variant={period.value === value ? "primary" : "ghost"}
          aria-pressed={period.value === value}
          onClick={() => onChange(period.value)}
        >
          {period.label}
        </Button>
      ))}
    </div>
  );
}
