import { FeedbackMessage } from "@/components/ui/feedback-message";
import type { ContentSaveStatus } from "@/features/scenes/components/scene-editor-header";
import { TiptapEditor } from "@/features/scenes/editor/tiptap-editor";
import { SceneSaveStatus } from "@/features/scenes/components/scene-save-status";
import { Button } from "@/components/ui/button";

type SceneContentEditorProps = {
  contentKey: string;
  sourceSceneId: string;
  contentJson: string;
  contentText: string;
  /** True when the backend grants no path to a content save; the editor then only displays the text. */
  readOnly: boolean;
  wordCount: number;
  isSuccess: boolean;
  isError: boolean;
  saveStatus: ContentSaveStatus;
  isFocusMode?: boolean;
  /** Shares the existing validated content-save mutation with the header button. */
  onSaveContent?: () => void;
  onEscapeFocusMode?: () => void;
  onContentChange: (sourceSceneId: string, contentJson: string, contentText: string) => void;
};

export function SceneContentEditor({
  contentKey,
  sourceSceneId,
  contentJson,
  contentText,
  readOnly,
  wordCount,
  isSuccess,
  isError,
  saveStatus,
  isFocusMode = false,
  onSaveContent,
  onEscapeFocusMode,
  onContentChange,
}: SceneContentEditorProps) {

  return (
    <div className={`grid min-w-0 w-full grid-cols-[minmax(0,1fr)] gap-4 rounded-b-editorial-panel bg-surface-panel ${isFocusMode ? "px-4 py-5 md:px-8 md:py-7" : "px-4 py-6 md:px-7"}`}>
      <div className={`mx-auto grid min-w-0 w-full grid-cols-[minmax(0,1fr)] gap-4 ${isFocusMode ? "max-w-4xl" : "max-w-5xl"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-base font-semibold text-ink-primary">Conteúdo textual</h2>
            <p className="text-xs text-ink-muted">
              {readOnly
                ? "Somente leitura: este livro não autoriza você a alterar o conteúdo desta cena."
                : "Salvamento automático e manual. A contagem de palavras muda a cada salvamento."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">{wordCount} palavras salvas</span>
            {readOnly ? null : (
              <SceneSaveStatus status={saveStatus} />
            )}
          </div>
        </div>

        <TiptapEditor
          key={contentKey}
          onSaveContent={readOnly ? undefined : onSaveContent}
          onEscapeFocusMode={isFocusMode ? onEscapeFocusMode : undefined}
          toolbarActions={readOnly || !onSaveContent ? undefined : (
            <>
              <SceneSaveStatus status={saveStatus} announce />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                title="Salvar agora (Ctrl+S ou Cmd+S)"
                aria-keyshortcuts="Control+S Meta+S"
                disabled={saveStatus === "saving"}
                onMouseDown={(event) => event.preventDefault()}
                onClick={onSaveContent}
                className="shrink-0 disabled:cursor-wait"
              >
                {saveStatus === "saving" ? "Salvando..." : "Salvar agora"}
              </Button>
            </>
          )}
          initialContentJson={contentJson}
          initialContentText={contentText}
          readOnly={readOnly}
          onChange={(nextContentJson, nextContentText) =>
            onContentChange(sourceSceneId, JSON.stringify(nextContentJson), nextContentText)
          }
          className="min-h-[66vh] rounded-editorial-control border border-line-subtle bg-surface-panel px-5 py-5 text-[17px] leading-8 shadow-editorial-panel focus:ring-2 focus:ring-focus md:px-8 md:py-7"
        />

        <div className="min-h-10">
          {isSuccess ? (
            <FeedbackMessage variant="success">Conteúdo salvo. Contagem de palavras atualizada.</FeedbackMessage>
          ) : null}

          {isError ? (
            <FeedbackMessage variant="error">
              Não foi possível salvar o conteúdo agora. As alterações continuam no editor para nova tentativa.
            </FeedbackMessage>
          ) : null}
        </div>
      </div>
    </div>
  );
}
