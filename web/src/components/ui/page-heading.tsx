import { Icon, type IconName } from "@/components/ui/icon";

export function PageHeading({ icon, title, description }: { icon: IconName; title: string; description: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-accent-primary">
        <Icon name={icon} size={24} />
      </span>
      <div className="min-w-0">
        <h1 className="font-editorial text-3xl font-semibold leading-tight text-ink-primary">{title}</h1>
        <p className="text-sm text-ink-muted">{description}</p>
      </div>
    </div>
  );
}
