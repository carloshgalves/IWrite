"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { deleteBook, updateBook } from "@/features/books/api/books-api";
import type { Book, BookStatus } from "@/features/books/types";
import { queryKeys } from "@/lib/query/keys";

const statusLabels: Record<BookStatus, string> = {
  PLANNING: "Planejamento",
  WRITING: "Escrita",
  REVISING: "Revisão",
  FINISHED: "Finalizado",
  ARCHIVED: "Arquivado",
};

const bookStatuses = Object.keys(statusLabels) as BookStatus[];

export function BookCard({ book }: { book: Book }) {
  const queryClient = useQueryClient();
  const canEditSettings = book.capabilities.includes("EDIT_BOOK_SETTINGS");
  const canDeleteBook = book.capabilities.includes("DELETE_BOOK");
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle ?? "");
  const [description, setDescription] = useState(book.description ?? "");
  const [status, setStatus] = useState<BookStatus>(book.status);

  const updateMutation = useMutation({
    mutationFn: () =>
      updateBook(book.id, {
        title: title.trim(),
        subtitle: subtitle.trim(),
        description: description.trim(),
        status,
      }),
    onSuccess: () => {
      setIsEditing(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.books });
      void queryClient.invalidateQueries({ queryKey: queryKeys.book(book.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.outline(book.id) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteBook(book.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.books });
      void queryClient.removeQueries({ queryKey: queryKeys.outline(book.id) });
    },
  });

  function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      return;
    }

    updateMutation.mutate();
  }

  function handleCancelEdit() {
    setTitle(book.title);
    setSubtitle(book.subtitle ?? "");
    setDescription(book.description ?? "");
    setStatus(book.status);
    setIsEditing(false);
    updateMutation.reset();
  }

  function handleDelete() {
    const confirmed = window.confirm(
      `Excluir o livro "${book.title}"? Esta ação remove suas seções, capítulos e cenas.`
    );

    if (confirmed) {
      deleteMutation.mutate();
    }
  }

  if (isEditing) {
    return (
      <form
        onSubmit={handleEditSubmit}
        aria-label={`Editar ${book.title}`}
        className="grid min-h-48 min-w-0 gap-3 rounded-editorial-panel border border-line-selected bg-surface-panel p-5 shadow-editorial-panel"
      >
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-ink-muted">Título</span>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-ink-muted">Subtítulo</span>
          <Input
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-ink-muted">Status</span>
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as BookStatus)}
          >
            {bookStatuses.map((bookStatus) => (
              <option key={bookStatus} value={bookStatus}>
                {statusLabels[bookStatus]}
              </option>
            ))}
          </Select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-ink-muted">Descrição</span>
          <Textarea
            value={description}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        {updateMutation.isError ? (
          <FeedbackMessage variant="error">Não foi possível atualizar o livro.</FeedbackMessage>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={updateMutation.isPending || !title.trim()}>
            {updateMutation.isPending ? "Salvando..." : "Salvar"}
          </Button>
          <Button type="button" variant="secondary" onClick={handleCancelEdit}>
            Cancelar
          </Button>
        </div>
      </form>
    );
  }

  return (
    <article className="group relative grid min-h-48 min-w-0 content-between overflow-hidden rounded-editorial-panel border border-line-subtle bg-surface-panel py-5 pl-7 pr-5 shadow-editorial-panel transition duration-editorial-fast hover:border-line-selected hover:shadow-editorial-raised motion-reduce:transition-none">
      {/* The spine of the book. */}
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-2 border-r border-line-subtle bg-accent-subtle transition duration-editorial-fast group-hover:bg-line-selected motion-reduce:transition-none" />
      <div className="grid gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="line-clamp-2 break-words font-editorial text-xl font-semibold leading-7 text-ink-primary">{book.title}</h2>
            {book.subtitle ? <p className="mt-0.5 line-clamp-1 text-sm text-ink-muted">{book.subtitle}</p> : null}
          </div>
          <Badge className="shrink-0">{statusLabels[book.status]}</Badge>
        </div>

        <p className="line-clamp-3 break-words text-sm leading-6 text-ink-muted">{book.description || "Sem descrição ainda."}</p>
      </div>

      <div className="mt-5 grid gap-3 border-t border-line-subtle pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/books/${book.id}`} className={`${buttonClassName({ size: "sm" })} mr-auto`}>
            Abrir workspace
          </Link>
          {canEditSettings ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
              Editar
            </Button>
          ) : null}
          {canDeleteBook ? (
            <Button type="button" variant="ghost" size="sm" onClick={handleDelete} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending ? "Excluindo..." : "Excluir"}
            </Button>
          ) : null}
        </div>
        {deleteMutation.isError ? (
          <FeedbackMessage variant="error">Não foi possível excluir o livro.</FeedbackMessage>
        ) : null}
      </div>
    </article>
  );
}
