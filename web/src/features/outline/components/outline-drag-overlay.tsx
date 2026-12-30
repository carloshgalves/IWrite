import type { ReactNode } from "react";
import { SCENE_STATUS_LABELS } from "@/features/scenes/scene-status";
import { SECTION_TYPE_LABELS } from "@/features/outline/section-type";
import type { OutlineChapter, OutlineScene, OutlineSection } from "@/features/outline/types";

type SectionDragPreviewProps = {
  section: OutlineSection;
};

type ChapterDragPreviewProps = {
  chapter: OutlineChapter;
};

type SceneDragPreviewProps = {
  scene: OutlineScene;
};

export function SectionDragPreview({ section }: SectionDragPreviewProps) {
  const scenesCount = section.chapters.reduce((total, chapter) => total + chapter.scenes.length, 0);

  return (
    <DragPreviewShell eyebrow={`Seção · ${SECTION_TYPE_LABELS[section.type]}`} title={section.title}>
      <PreviewMetric label="capítulos" value={section.chapters.length} />
      <PreviewMetric label="cenas" value={scenesCount} />
      <PreviewMetric label="palavras" value={section.wordCount} />
    </DragPreviewShell>
  );
}

export function ChapterDragPreview({ chapter }: ChapterDragPreviewProps) {
  return (
    <DragPreviewShell eyebrow="Capítulo" title={chapter.title}>
      <PreviewMetric label="cenas" value={chapter.scenes.length} />
      <PreviewMetric label="palavras" value={chapter.wordCount} />
    </DragPreviewShell>
  );
}

export function SceneDragPreview({ scene }: SceneDragPreviewProps) {
  return (
    <DragPreviewShell eyebrow="Cena" title={scene.title}>
      <span className="rounded-editorial-control border border-line-subtle bg-surface-subtle px-2 py-1 text-[11px] font-medium uppercase text-ink-muted">
        {SCENE_STATUS_LABELS[scene.status]}
      </span>
      <PreviewMetric label="palavras" value={scene.wordCount} />
    </DragPreviewShell>
  );
}

function DragPreviewShell({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="w-72 rounded-editorial-control border border-line-strong bg-surface-panel px-3 py-2 text-left shadow-editorial-raised">
      <p className="text-[11px] font-medium uppercase text-ink-muted">{eyebrow}</p>
      <p className="mt-0.5 truncate text-sm font-semibold text-ink-primary">{title}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function PreviewMetric({ label, value }: { label: string; value: number }) {
  return (
    <span className="rounded-editorial-control border border-line-subtle bg-surface-subtle px-2 py-1 text-[11px] text-ink-muted">
      <span className="font-semibold tabular-nums text-ink-primary">{value}</span> {label}
    </span>
  );
}
