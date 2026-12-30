import { SCENE_STATUS_LABELS } from "@/features/scenes/scene-status";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { OutlineScene } from "@/features/outline/types";

type SceneRowProps = {
  scene: OutlineScene;
  /** Whether this book granted MUTATE_MANUSCRIPT_STRUCTURE; false leaves selection as the only action. */
  canMutateStructure: boolean;
  isSelected: boolean;
  deletePending: boolean;
  reorderPending: boolean;
  onSelect: (sceneId: string) => void;
  onDelete: (sceneId: string, sceneTitle: string) => void;
};

export function SceneRow({
  scene,
  canMutateStructure,
  isSelected,
  deletePending,
  reorderPending,
  onSelect,
  onDelete,
}: SceneRowProps) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: scene.id,
    disabled: !canMutateStructure || reorderPending,
  });
  const dragAttributes = canMutateStructure ? attributes : {};
  const dragListeners = canMutateStructure ? listeners : undefined;
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group/scene grid min-w-0 grid-cols-[minmax(0,1fr)] items-stretch rounded-editorial-control border transition duration-editorial-fast motion-reduce:transition-none ${
        isSelected
          ? "border-line-selected bg-surface-selected text-ink-primary shadow-editorial-panel"
          : "border-transparent bg-surface-panel text-ink-primary hover:border-line-subtle hover:bg-surface-subtle"
      } ${isDragging ? "z-10 opacity-40" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        aria-current={isSelected ? "location" : undefined}
        onClick={() => onSelect(scene.id)}
        className={`min-h-control-compact min-w-0 rounded-editorial-control px-2.5 py-1.5 text-left text-sm transition duration-editorial-fast motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 ${
          canMutateStructure ? "cursor-grab active:cursor-grabbing" : ""
        }`}
        {...dragAttributes}
        {...dragListeners}
      >
        <span className="block truncate font-medium">{scene.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-ink-muted">
          <span>{SCENE_STATUS_LABELS[scene.status]}</span>
          <span className="tabular-nums">{scene.wordCount} palavras</span>
        </span>
      </button>
      {canMutateStructure ? (
        <div className="flex flex-wrap items-stretch justify-end">
          <button
            type="button"
            aria-label={`Reordenar cena ${scene.title}`}
            title="Reordenar cena"
            disabled={reorderPending}
            className="min-h-control-compact cursor-grab rounded-editorial-control px-2 text-xs font-semibold text-ink-muted transition duration-editorial-fast motion-reduce:transition-none hover:bg-surface-subtle hover:text-ink-primary active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40"
            {...dragListeners}
          >
            ::
          </button>
          <button
            type="button"
            onClick={() => onDelete(scene.id, scene.title)}
            disabled={deletePending}
            className="min-h-control-compact rounded-editorial-control px-2 text-xs font-medium text-ink-muted transition duration-editorial-fast motion-reduce:transition-none hover:bg-status-error-surface hover:text-status-error-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 disabled:opacity-60"
          >
            Excluir
          </button>
        </div>
      ) : null}
    </div>
  );
}
