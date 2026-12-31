import type { ReactNode } from "react";
import { Brand } from "@/components/ui/brand";
import { Card } from "@/components/ui/card";
import { ManuscriptArtwork } from "@/features/auth/components/manuscript-artwork";

/** The frame shared by every page a reader meets before having a session. */
export function AuthShell({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer: ReactNode }) {
  return (
    <main className="min-h-screen bg-surface-canvas text-ink-primary lg:grid lg:grid-cols-2">
      <section className="flex flex-col justify-center gap-5 px-5 pb-6 pt-8 md:px-10 lg:gap-8 lg:border-r lg:border-line-subtle lg:bg-surface-heading lg:px-14 lg:py-16">
        <Brand className="self-start" />
        <div className="grid gap-3">
          <h1 className="font-editorial text-3xl font-semibold leading-tight text-ink-primary md:text-4xl lg:text-5xl">
            Dê forma à sua história.
          </h1>
          <p className="max-w-md text-base leading-7 text-ink-muted">
            Organize manuscritos, cenas, personagens e ideias em um espaço criado para escrever.
          </p>
        </div>
        {/* Decorative, and the first thing to go when the viewport gets short: on mobile the form
            is what the reader came for. */}
        <ManuscriptArtwork className="hidden lg:block" />
      </section>

      <section className="flex items-center justify-center px-5 pb-10 md:px-10 lg:py-16">
        <Card className="grid w-full max-w-md gap-6 p-5 sm:p-8">
          <div className="grid gap-2">
            <h2 className="font-editorial text-2xl font-semibold text-ink-primary">{title}</h2>
            <p className="text-sm leading-6 text-ink-muted">{description}</p>
          </div>

          {children}

          <div className="grid gap-3 border-t border-line-subtle pt-5">
            <p className="text-sm text-ink-muted">{footer}</p>
            <p className="text-xs leading-5 text-ink-muted">
              Seus manuscritos permanecem privados em seu espaço de trabalho.
            </p>
          </div>
        </Card>
      </section>
    </main>
  );
}
