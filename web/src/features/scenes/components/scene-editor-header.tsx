import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import type { Scene } from "@/features/scenes/types";
import { BookSessionMenu } from "@/features/auth/components/book-session-menu";
import { SceneSaveStatus } from "@/features/scenes/components/scene-save-status";

export type ContentSaveStatus = "saved" | "editing" | "saving" | "error";

type SceneEditorHeaderProps = {
  scene: Scene;
  metadataFormId: string;
  title: string;
  /** Structure mutations (scene metadata, deletion) are offered only with the capability. */
  canMutateStructure: boolean;
  /** Whether a content save may be attempted at all for this book. */
  canEditContent: boolean;
  contentSaveStatus: ContentSaveStatus;
  metadataPending: boolean;
  contentPending: boolean;
  deletePending: boolean;
  deleteError: boolean;
  isFocusMode?: boolean;
  isFullscreenAvailable?: boolean;
  isFullscreenActive?: boolean;
  onEnterFocusMode?: () => void;
  onExitFocusMode?: () => void;
  onToggleFullscreen?: () => void;
  onSaveContent: () => void;
  onOpenHistory: () => void;
  onDeleteScene: (sceneTitle: string) => void;
};

export function SceneEditorHeader({
  scene,
  metadataFormId,
  title,
  canMutateStructure,
  canEditContent,
  contentSaveStatus,
  metadataPending,
  contentPending,
  deletePending,
  deleteError,
  isFocusMode = false,
  isFullscreenAvailable = false,
  isFullscreenActive = false,
  onEnterFocusMode,
  onExitFocusMode,
  onToggleFullscreen,
  onSaveContent,
  onOpenHistory,
  onDeleteScene,
}: SceneEditorHeaderProps) {
  return (
    <header className="border-b border-line-subtle bg-surface-panel px-4 py-4 md:px-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Cena</p>
          <h1 className="mt-1 break-words font-editorial text-lg font-semibold text-ink-primary md:text-xl">{scene.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge>{scene.status}</Badge>
            <Badge variant="outline">{scene.wordCount} palavras</Badge>
            {canEditContent ? (
              <SceneSaveStatus status={contentSaveStatus} />
            ) : (
              <span className="rounded-editorial-pill border border-line-subtle bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-muted">
                Somente leitura
              </span>
            )}
          </div>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 rounded-editorial-control bg-surface-subtle p-1">
          {isFocusMode ? (
            <>
              {isFullscreenAvailable ? (
                <Button type="button" variant="secondary" size="sm" onClick={onToggleFullscreen}>
                  {isFullscreenActive ? "Sair da tela cheia" : "Tela cheia"}
                </Button>
              ) : null}
              <Button type="button" variant="primary" size="sm" onClick={onExitFocusMode}>
                Sair do foco
              </Button>
              <BookSessionMenu />
            </>
          ) : (
            <Button type="button" variant="secondary" size="sm" onClick={onEnterFocusMode}>
              Modo foco
            </Button>
          )}
          {canMutateStructure ? (
            <Button
              type="submit"
              form={metadataFormId}
              variant="ghost"
              size="sm"
              disabled={metadataPending || !title.trim()}
            >
              {metadataPending ? "Salvando..." : "Salvar cena"}
            </Button>
          ) : null}
          {canEditContent ? (
            <Button type="button" variant="secondary" size="sm" onClick={onSaveContent} disabled={contentPending}>
              {contentPending ? "Salvando..." : "Salvar conteúdo"}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="sm" onClick={onOpenHistory}>
            Histórico
          </Button>
          {canMutateStructure ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-status-error-text hover:bg-status-error-surface"
              onClick={() => onDeleteScene(scene.title)}
              disabled={deletePending}
            >
              {deletePending ? "Excluindo..." : "Excluir cena"}
            </Button>
          ) : null}
        </div>
      </div>

      {deleteError ? (
        <FeedbackMessage variant="error" className="mt-3">
          Não foi possível excluir a cena. Verifique a API e tente novamente.
        </FeedbackMessage>
      ) : null}
    </header>
  );
}
