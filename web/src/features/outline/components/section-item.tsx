import { SECTION_TYPE_LABELS } from "@/features/outline/section-type";
import { type FormEvent, useState } from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  type DragEndEvent,
  type DragStartEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { ChapterItem } from "@/features/outline/components/chapter-item";
import { CollapseChevronButton } from "@/features/outline/components/collapse-chevron-button";
import { InlineCreateForm } from "@/features/outline/components/inline-create-form";
import { ChapterDragPreview } from "@/features/outline/components/outline-drag-overlay";
import { Field, WordCount } from "@/features/outline/components/outline-sidebar-parts";
import type { OutlineChapter, OutlineSection, SectionType } from "@/features/outline/types";
import { getReorderedIds } from "@/features/outline/utils/reorder";

type SectionItemProps = {
  section: OutlineSection;
  /** Whether this book granted MUTATE_MANUSCRIPT_STRUCTURE; false renders the section read-only. */
  canMutateStructure: boolean;
  sectionTypes: SectionType[];
  selectedSceneId: string | null;
  editingSectionId: string | null;
  sectionTitle: string;
  sectionType: SectionType;
  editingChapterId: string | null;
  chapterTitle: string;
  chapterSummary: string;
  updateSectionPending: boolean;
  deleteSectionPending: boolean;
  createChapterPending: boolean;
  updateChapterPending: boolean;
  deleteChapterPending: boolean;
  createScenePending: boolean;
  deleteScenePending: boolean;
  reorderSectionPending: boolean;
  reorderChapterPending: boolean;
  reorderScenePending: boolean;
  isCollapsed: boolean;
  collapsedChapterIds: Set<string>;
  onSectionTitleChange: (title: string) => void;
  onSectionTypeChange: (type: SectionType) => void;
  onStartEditSection: (section: OutlineSection) => void;
  onCancelEditSection: () => void;
  onSubmitSection: (event: FormEvent<HTMLFormElement>, sectionId: string) => void;
  onDeleteSection: (section: OutlineSection) => void;
  onToggleSection: (sectionId: string) => void;
  onToggleChapter: (chapterId: string) => void;
  onCreateChapter: (sectionId: string, title: string) => void;
  onChapterTitleChange: (title: string) => void;
  onChapterSummaryChange: (summary: string) => void;
  onStartEditChapter: (chapter: OutlineChapter) => void;
  onCancelEditChapter: () => void;
  onSubmitChapter: (event: FormEvent<HTMLFormElement>, chapterId: string) => void;
  onDeleteChapter: (chapter: OutlineChapter) => void;
  onReorderChapters: (section: OutlineSection, orderedIds: string[]) => void;
  onCreateScene: (chapterId: string, title: string) => void;
  onSelectScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string, sceneTitle: string) => void;
  onReorderScenes: (chapter: OutlineChapter, orderedIds: string[]) => void;
};

export function SectionItem({
  section,
  canMutateStructure,
  sectionTypes,
  selectedSceneId,
  editingSectionId,
  sectionTitle,
  sectionType,
  editingChapterId,
  chapterTitle,
  chapterSummary,
  updateSectionPending,
  deleteSectionPending,
  createChapterPending,
  updateChapterPending,
  deleteChapterPending,
  createScenePending,
  deleteScenePending,
  reorderSectionPending,
  reorderChapterPending,
  reorderScenePending,
  isCollapsed,
  collapsedChapterIds,
  onSectionTitleChange,
  onSectionTypeChange,
  onStartEditSection,
  onCancelEditSection,
  onSubmitSection,
  onDeleteSection,
  onToggleSection,
  onToggleChapter,
  onCreateChapter,
  onChapterTitleChange,
  onChapterSummaryChange,
  onStartEditChapter,
  onCancelEditChapter,
  onSubmitChapter,
  onDeleteChapter,
  onReorderChapters,
  onCreateScene,
  onSelectScene,
  onDeleteScene,
  onReorderScenes,
}: SectionItemProps) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
    disabled: !canMutateStructure || reorderSectionPending || editingSectionId === section.id,
  });
  // Reordering is a manuscript structure mutation: without the capability the header stays a plain
  // collapse control instead of a drag activator.
  const dragAttributes = canMutateStructure ? attributes : {};
  const dragListeners = canMutateStructure ? listeners : undefined;
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const chapterSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  function handleChapterDragEnd(event: DragEndEvent) {
    setActiveChapterId(null);

    const orderedIds = getReorderedIds(section.chapters, String(event.active.id), event.over ? String(event.over.id) : null);
    if (!orderedIds) {
      return;
    }

    onReorderChapters(section, orderedIds);
  }

  function handleChapterDragStart(event: DragStartEvent) {
    setActiveChapterId(String(event.active.id));
  }

  function handleChapterDragCancel() {
    setActiveChapterId(null);
  }

  const activeChapter = activeChapterId ? section.chapters.find((chapter) => chapter.id === activeChapterId) : null;

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`group/section min-w-0 rounded-editorial-panel border border-line-subtle bg-surface-panel shadow-editorial-panel ${
        isDragging ? "z-10 opacity-40" : ""
      }`}
    >
      <div className="rounded-t-editorial-panel border-b border-line-subtle bg-surface-panel px-3 py-3 last:rounded-b-editorial-panel last:border-b-0">
        {editingSectionId === section.id ? (
          <form onSubmit={(event) => onSubmitSection(event, section.id)} className="grid min-w-0 gap-2">
            <Field label="Nome da seção">
              <input
                value={sectionTitle}
                onChange={(event) => onSectionTitleChange(event.target.value)}
                className="min-h-control-compact min-w-0 w-full rounded-editorial-control border border-line-strong bg-surface-panel px-2 py-1 text-sm outline-none focus-visible:border-accent-primary"
              />
            </Field>
            <Field label="Tipo">
              <Select
                value={sectionType}
                onChange={(event) => onSectionTypeChange(event.target.value as SectionType)}
                className="min-h-control-compact px-2 py-1 text-sm"
              >
                {sectionTypes.map((type) => (
                  <option key={type} value={type}>
                    {SECTION_TYPE_LABELS[type]}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={updateSectionPending || !sectionTitle.trim()}>
                Salvar
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={onCancelEditSection}>
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <div className="grid min-w-0 gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <CollapseChevronButton
                  isExpanded={!isCollapsed}
                  label={`${isCollapsed ? "Expandir" : "Recolher"} seção ${section.title}`}
                  onClick={() => onToggleSection(section.id)}
                />
                <button
                  type="button"
                  ref={setActivatorNodeRef}
                  className={`min-w-0 flex-1 rounded-editorial-control text-left transition duration-editorial-fast motion-reduce:transition-none hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 ${
                    canMutateStructure ? "cursor-grab active:cursor-grabbing" : ""
                  }`}
                  aria-expanded={!isCollapsed}
                  aria-label={`${isCollapsed ? "Expandir" : "Recolher"} seção ${section.title}`}
                  onClick={() => onToggleSection(section.id)}
                  {...dragAttributes}
                  {...dragListeners}
                >
                  <p className="text-[11px] font-medium uppercase text-ink-muted">Seção · {SECTION_TYPE_LABELS[section.type]}</p>
                  <h2 className="truncate text-sm font-semibold text-ink-primary">{section.title}</h2>
                </button>
              </div>
              <WordCount count={section.wordCount} />
            </div>
            {canMutateStructure ? (
              <div className="flex flex-wrap gap-1.5 transition duration-editorial-fast motion-reduce:transition-none">
                <button
                  type="button"
                  aria-label={`Reordenar seção ${section.title}`}
                  title="Reordenar seção"
                  disabled={reorderSectionPending}
                  className="inline-flex min-h-control-compact cursor-grab items-center justify-center rounded-editorial-control px-2 py-1 text-sm font-medium text-ink-primary transition duration-editorial-fast motion-reduce:transition-none hover:bg-surface-subtle active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-70"
                  {...dragListeners}
                >
                  ::
                </button>
                <Button type="button" variant="ghost" size="sm" onClick={() => onStartEditSection(section)}>
                  Editar
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={deleteSectionPending} onClick={() => onDeleteSection(section)}>
                  Excluir
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {!isCollapsed ? (
        <div className="grid gap-3 rounded-b-editorial-panel bg-surface-canvas p-3">
          {canMutateStructure ? (
            <InlineCreateForm
              compact
              ariaLabel={`Novo capítulo em ${section.title}`}
              placeholder="Novo capítulo"
              buttonLabel="Cap."
              disabled={createChapterPending}
              onCreate={(title) => onCreateChapter(section.id, title)}
            />
          ) : null}

          {section.chapters.length === 0 ? (
            <EmptyState size="sm" title="Nenhum capítulo" description="Esta seção ainda não tem capítulos." />
          ) : (
            <DndContext
              sensors={chapterSensors}
              collisionDetection={closestCenter}
              onDragStart={handleChapterDragStart}
              onDragEnd={handleChapterDragEnd}
              onDragCancel={handleChapterDragCancel}
            >
              <SortableContext items={section.chapters.map((chapter) => chapter.id)} strategy={verticalListSortingStrategy}>
                <div className="grid min-w-0 gap-4">
                  {section.chapters.map((chapter) => (
                    <ChapterItem
                      key={chapter.id}
                      chapter={chapter}
                      canMutateStructure={canMutateStructure}
                      isCollapsed={collapsedChapterIds.has(chapter.id)}
                      isEditing={editingChapterId === chapter.id}
                      chapterTitle={chapterTitle}
                      chapterSummary={chapterSummary}
                      selectedSceneId={selectedSceneId}
                      updatePending={updateChapterPending}
                      deletePending={deleteChapterPending}
                      createScenePending={createScenePending}
                      deleteScenePending={deleteScenePending}
                      reorderPending={reorderChapterPending}
                      reorderScenePending={reorderScenePending}
                      onTitleChange={onChapterTitleChange}
                      onSummaryChange={onChapterSummaryChange}
                      onStartEdit={onStartEditChapter}
                      onCancelEdit={onCancelEditChapter}
                      onSubmit={onSubmitChapter}
                      onDeleteChapter={onDeleteChapter}
                      onToggleChapter={onToggleChapter}
                      onCreateScene={onCreateScene}
                      onSelectScene={onSelectScene}
                      onDeleteScene={onDeleteScene}
                      onReorderScenes={onReorderScenes}
                    />
                  ))}
                </div>
              </SortableContext>
              <DragOverlay>{activeChapter ? <ChapterDragPreview chapter={activeChapter} /> : null}</DragOverlay>
            </DndContext>
          )}
        </div>
      ) : null}
    </section>
  );
}
