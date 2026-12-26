import type { ReactNode } from "react";
import type { IconName } from "@/components/ui/icon";
import { SectionCard } from "@/components/ui/section-card";

/** A card on the entity sheet; a plain titled block inside the creation dialog, whose tabs already frame it. */
export function FormSection({ icon, title, children, compact = false }: { icon: IconName; title: string; children: ReactNode; compact?: boolean }) {
  if (!compact) return <SectionCard icon={icon} title={title}>{children}</SectionCard>;
  return (
    <section className="grid gap-2 border-t border-line-subtle pt-3">
      <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
      <div className="grid gap-2.5">{children}</div>
    </section>
  );
}
