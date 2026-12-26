import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";

export function SectionCard({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <section>
      <Card className="overflow-hidden">
        <h3 className="flex items-center gap-2.5 border-b border-line-subtle bg-surface-heading px-4 py-2.5 font-editorial text-lg font-semibold text-ink-primary md:px-5">
          <Icon name={icon} size={20} className="text-accent-primary" />
          {title}
        </h3>
        <div className="grid gap-3 p-4 md:px-5">{children}</div>
      </Card>
    </section>
  );
}
