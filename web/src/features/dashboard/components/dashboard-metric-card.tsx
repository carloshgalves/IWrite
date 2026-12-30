import { Card } from "@/components/ui/card";

type DashboardMetricCardProps = {
  label: string;
  value: string;
  helper?: string;
  /** Inside another card: no second frame and shadow around the number. */
  nested?: boolean;
};

export function DashboardMetricCard({ label, value, helper, nested = false }: DashboardMetricCardProps) {
  const content = (
    <>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className={`mt-1 font-editorial font-semibold tabular-nums text-ink-primary ${nested ? "text-xl" : "text-2xl"}`}>{value}</p>
      {helper ? <p className="mt-1 text-sm text-ink-muted">{helper}</p> : null}
    </>
  );

  return nested
    ? <div className="rounded-editorial-control bg-surface-canvas p-3">{content}</div>
    : <Card className="p-4">{content}</Card>;
}
