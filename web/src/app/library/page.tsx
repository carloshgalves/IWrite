import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/page-heading";
import { BooksList } from "@/features/books/components/books-list";
import { CreateBookForm } from "@/features/books/components/create-book-form";

export default function LibraryPage() {
  return (
    // Grows past the session shell instead of scrolling inside it: the window keeps the scroll, so the
    // keyboard works before any click and the browser restores the position on the way back.
    <main className="flex-[1_0_auto] bg-surface-canvas px-5 py-6 text-ink-primary md:px-8 md:py-8">
      <div className="mx-auto grid w-full max-w-6xl gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="grid min-w-0 content-start gap-6">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <PageHeading icon="notebook" title="Biblioteca" description="Seus livros em andamento, prontos para quando for hora de escrever." />
            <Link href="/dashboard" className={buttonClassName({ variant: "secondary", size: "sm" })}>
              Ver minha escrita
            </Link>
          </header>
          <BooksList />
        </section>

        <aside className="content-start lg:sticky lg:top-8 lg:self-start">
          <CreateBookForm />
        </aside>
      </div>
    </main>
  );
}
