"use client";

import { FormEvent, useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { Icon } from "@/components/ui/icon";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import { createBook } from "@/features/books/api/books-api";
import { trackEvent } from "@/lib/analytics/analytics";
import { queryKeys } from "@/lib/query/keys";

export function CreateBookForm() {
  const queryClient = useQueryClient();
  const headingId = useId();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const mutation = useMutation({
    mutationFn: createBook,
    onMutate: () => {
      setSuccessMessage("");
    },
    onSuccess: () => {
      setTitle("");
      setSubtitle("");
      setDescription("");
      setSuccessMessage("Livro criado com sucesso.");
      trackEvent({ name: "book_created" });
      void queryClient.invalidateQueries({ queryKey: queryKeys.books });
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!title.trim()) {
      return;
    }

    mutation.mutate({
      title: title.trim(),
      subtitle: subtitle.trim() || undefined,
      description: description.trim() || undefined,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-labelledby={headingId}
      className="overflow-hidden rounded-editorial-panel border border-line-subtle bg-surface-panel shadow-editorial-panel"
    >
      <div className="border-b border-line-subtle bg-surface-heading px-5 py-3">
        <h2 id={headingId} className="flex items-center gap-2.5 font-editorial text-lg font-semibold text-ink-primary">
          <Icon name="plus" size={20} className="text-accent-primary" />
          Novo livro
        </h2>
        <p className="mt-1 text-sm text-ink-muted">Comece com um título. O restante pode nascer depois.</p>
      </div>
      <div className="grid gap-4 p-5">
      <TextField
        label="Título do livro"
        value={title}
        placeholder="Ex.: A cidade de vidro"
        onChange={(event) => setTitle(event.target.value)}
      />
      <TextField label="Subtítulo" value={subtitle} placeholder="Opcional" onChange={(event) => setSubtitle(event.target.value)} />
      <TextAreaField
        label="Descrição"
        value={description}
        rows={4}
        placeholder="Uma frase sobre a ideia central, gênero ou promessa da história."
        onChange={(event) => setDescription(event.target.value)}
      />

      <Button type="submit" disabled={mutation.isPending || !title.trim()} className="mt-1 min-h-11 w-full">
        {mutation.isPending ? "Criando..." : "Criar livro"}
      </Button>

      {successMessage ? <FeedbackMessage variant="success">{successMessage}</FeedbackMessage> : null}

      {mutation.isError ? (
        <FeedbackMessage variant="error">
          Não foi possível criar o livro agora. Tente novamente em instantes.
        </FeedbackMessage>
      ) : null}
      </div>
    </form>
  );
}
