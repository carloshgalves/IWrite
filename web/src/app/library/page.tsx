import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { BooksList } from "@/features/books/components/books-list";
import { CreateBookForm } from "@/features/books/components/create-book-form";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-surface-canvas px-5 py-8 text-ink-primary md:px-8 md:py-12">
      <div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[1fr_360px]">
        <section className="grid content-start gap-6">
          <header className="grid gap-3">
            <Badge variant="outline">Biblioteca</Badge>
            <div className="grid gap-2">
              <h1 className="font-editorial text-4xl font-semibold tracking-normal text-ink-primary md:text-5xl">IWrite</h1>
              <p className="max-w-2xl text-base leading-7 text-ink-muted">
                Organize seus livros em andamento e entre no workspace quando for hora de escrever.
              </p>
              <Link
                href="/dashboard"
                className="inline-flex w-fit min-h-9 items-center justify-center rounded-editorial-control border border-line-strong bg-surface-panel px-3 py-2 text-sm font-medium text-ink-primary transition duration-editorial-fast hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none"
              >
                Ver minha escrita
              </Link>
            </div>
          </header>
          <BooksList />
        </section>

        <aside className="content-start lg:sticky lg:top-8">
          <div className="grid gap-3">
            <div>
              <h2 className="font-editorial text-lg font-semibold text-ink-primary">Novo livro</h2>
              <p className="text-sm text-ink-muted">Comece com um título. O restante pode nascer depois.</p>
            </div>
            <CreateBookForm />
          </div>
        </aside>
      </div>
    </main>
  );
}
