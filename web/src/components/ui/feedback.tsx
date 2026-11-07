import { FeedbackMessage } from "@/components/ui/feedback-message";

export function LoadingState({ label = "Carregando..." }: { label?: string }) {
  return <div className="rounded-editorial-control border border-line-subtle bg-surface-panel p-4 text-sm text-ink-muted">{label}</div>;
}

export function ErrorState({ message }: { message: string }) {
  return (
    <FeedbackMessage variant="error" className="p-4">
      {message}
    </FeedbackMessage>
  );
}
