"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import { handleTiptapTabKey } from "@/features/scenes/editor/tab-keymap";

type TiptapEditorProps = {
  initialContentJson?: JSONContent | string | null;
  initialContentText?: string | null;
  /** Read-only mode: the document renders, the toolbar is inert and no edit reaches onChange. */
  readOnly?: boolean;
  onChange: (contentJson: JSONContent, contentText: string) => void;
  className?: string;
  /** Optional domain actions (save/status), kept next to formatting in the same sticky row. */
  toolbarActions?: ReactNode;
  /** Ctrl/Cmd+S inside the editable surface saves without moving editor selection. */
  onSaveContent?: () => void;
  onEscapeFocusMode?: () => void;
};

function plainTextToDocument(text: string): JSONContent {
  const paragraphs = text.split(/\r?\n/);

  return {
    type: "doc",
    content: paragraphs.map((paragraph) => ({
      type: "paragraph",
      content: paragraph ? [{ type: "text", text: paragraph }] : undefined,
    })),
  };
}

function parseContentJson(contentJson: JSONContent | string | null | undefined): JSONContent | null {
  if (!contentJson) {
    return null;
  }

  if (typeof contentJson === "string") {
    try {
      const parsed = JSON.parse(contentJson) as JSONContent;
      return parsed?.type === "doc" ? parsed : null;
    } catch {
      return null;
    }
  }

  return contentJson.type === "doc" ? contentJson : null;
}

type ToolbarButtonProps = {
  label: ReactNode;
  ariaLabel?: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

function ToolbarButton({ label, ariaLabel, title, active, disabled, onClick }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={active}
      title={title}
      disabled={disabled}
      onClick={onClick}
      // Mouse click on the formatting toolbar must not collapse the current text selection.
      // Keyboard focus remains available via Tab/Shift+Tab from outside the editable surface.
      onMouseDown={(event) => event.preventDefault()}
      className={`inline-flex min-h-control-compact shrink-0 items-center justify-center rounded-editorial-control border px-2.5 text-sm font-medium transition duration-editorial-fast motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${
        active
          ? "border-accent-primary bg-accent-primary text-accent-on-primary"
          : "border-line-subtle bg-surface-panel text-ink-primary hover:border-line-strong hover:bg-surface-subtle"
      }`}
    >
      {label}
    </button>
  );
}

type AlignIconProps = {
  align: "left" | "center" | "right" | "justify";
};

function AlignIcon({ align }: AlignIconProps) {
  const lines: Record<AlignIconProps["align"], Array<{ x1: number; x2: number; y: number }>> = {
    left: [
      { x1: 3, x2: 21, y: 5 },
      { x1: 3, x2: 15, y: 10 },
      { x1: 3, x2: 21, y: 15 },
      { x1: 3, x2: 13, y: 20 },
    ],
    center: [
      { x1: 3, x2: 21, y: 5 },
      { x1: 6, x2: 18, y: 10 },
      { x1: 3, x2: 21, y: 15 },
      { x1: 7, x2: 17, y: 20 },
    ],
    right: [
      { x1: 3, x2: 21, y: 5 },
      { x1: 9, x2: 21, y: 10 },
      { x1: 3, x2: 21, y: 15 },
      { x1: 11, x2: 21, y: 20 },
    ],
    justify: [
      { x1: 3, x2: 21, y: 5 },
      { x1: 3, x2: 21, y: 10 },
      { x1: 3, x2: 21, y: 15 },
      { x1: 3, x2: 21, y: 20 },
    ],
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {lines[align].map((line) => (
        <line key={`${line.x1}-${line.x2}-${line.y}`} x1={line.x1} x2={line.x2} y1={line.y} y2={line.y} />
      ))}
    </svg>
  );
}

function TiptapToolbar({ editor, actions }: { editor: Editor | null; actions?: ReactNode }) {
  // Selection-only transactions do not emit onChange. Subscribe within the toolbar so
  // active formatting stays accurate without rerendering or rehydrating the manuscript.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current?.isActive("bold"),
      italic: current?.isActive("italic"),
      paragraph: current?.isActive("paragraph"),
      heading: current?.isActive("heading", { level: 2 }),
      left: current?.isActive({ textAlign: "left" }),
      center: current?.isActive({ textAlign: "center" }),
      right: current?.isActive({ textAlign: "right" }),
      justify: current?.isActive({ textAlign: "justify" }),
      canUndo: current?.can().undo() ?? false,
      canRedo: current?.can().redo() ?? false,
    }),
  });

  return (
    <div role="toolbar" aria-label="Ferramentas de escrita" className="sticky top-0 z-20 flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 rounded-t-editorial-control border border-b-0 border-line-subtle bg-surface-subtle p-2 shadow-editorial-panel">
      <div role="group" aria-label="Formatação" className="flex min-w-0 basis-full items-center gap-2 overflow-x-auto overscroll-x-contain pb-1 sm:basis-0 sm:flex-1">
      <ToolbarButton label="B" ariaLabel="Negrito" title="Negrito" active={state?.bold} disabled={!editor} onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleBold().run()} />
      <ToolbarButton label="I" ariaLabel="Itálico" title="Itálico" active={state?.italic} disabled={!editor} onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleItalic().run()} />
      <ToolbarButton
        label="Parágrafo"
        active={state?.paragraph}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).setParagraph().run()}
      />
      <ToolbarButton
        label="Título"
        active={state?.heading}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleHeading({ level: 2 }).run()}
      />
      <ToolbarButton
        label={<AlignIcon align="left" />}
        ariaLabel={"Alinhar \u00e0 esquerda"}
        title="Alinhar a esquerda"
        active={state?.left}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).setTextAlign("left").run()}
      />
      <ToolbarButton
        label={<AlignIcon align="center" />}
        ariaLabel="Centralizar"
        title="Centralizar"
        active={state?.center}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).setTextAlign("center").run()}
      />
      <ToolbarButton
        label={<AlignIcon align="right" />}
        ariaLabel={"Alinhar \u00e0 direita"}
        title="Alinhar a direita"
        active={state?.right}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).setTextAlign("right").run()}
      />
      <ToolbarButton
        label={<AlignIcon align="justify" />}
        ariaLabel="Justificar"
        title="Justificar"
        active={state?.justify}
        disabled={!editor}
        onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).setTextAlign("justify").run()}
      />
      <ToolbarButton label="Desfazer" disabled={!state?.canUndo} onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).undo().run()} />
      <ToolbarButton label="Refazer" disabled={!state?.canRedo} onClick={() => editor?.chain().focus(undefined, { scrollIntoView: false }).redo().run()} />
      </div>
      {actions ? <div className="flex max-w-full flex-wrap items-center gap-2 sm:border-l sm:border-line-subtle sm:pl-2">{actions}</div> : null}
    </div>
  );
}

export function TiptapEditor({
  initialContentJson,
  initialContentText,
  readOnly = false,
  onChange,
  className = "",
  toolbarActions,
  onSaveContent,
  onEscapeFocusMode,
}: TiptapEditorProps) {
  const initialContent = useMemo(
    () => parseContentJson(initialContentJson) ?? plainTextToDocument(initialContentText ?? ""),
    [initialContentJson, initialContentText]
  );

  const onSaveContentRef = useRef(onSaveContent);
  const readOnlyRef = useRef(readOnly);
  const onEscapeFocusModeRef = useRef(onEscapeFocusMode);
  onSaveContentRef.current = onSaveContent;
  readOnlyRef.current = readOnly;
  onEscapeFocusModeRef.current = onEscapeFocusMode;

  const editor = useEditor({
    extensions: [StarterKit, TextAlign.configure({ types: ["paragraph", "heading"] })],
    content: initialContent,
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: `min-h-[320px] whitespace-pre-wrap rounded-editorial-control border border-line-subtle bg-surface-panel px-4 py-4 text-base leading-7 text-ink-primary outline-none [tab-size:4] focus:border-accent-primary ${className}`,
        "aria-label": "Scene content editor",
        "data-testid": "scene-content-editor",
      },
      handleKeyDown: (view, event) => {
        if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented && onEscapeFocusModeRef.current) {
          event.preventDefault();
          onEscapeFocusModeRef.current();
          return true;
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s" &&
            !readOnlyRef.current && onSaveContentRef.current) {
          event.preventDefault();
          onSaveContentRef.current();
          return true;
        }
        // Preserve the existing Tab/Shift+Tab editor behavior.
        return handleTiptapTabKey(view, event);
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onChange(updatedEditor.getJSON(), updatedEditor.getText());
    },
  });

  // The effective access arrives from the backend after the editor is created, so the editable flag
  // has to follow it rather than being fixed at construction time.
  //
  // Without emitting an update: setEditable emits one by default, and this call runs on mount and on
  // every permission change. That update would reach onChange with no human edit behind it, marking
  // the scene dirty and arming autosave just for opening it or for a capability arriving late.
  useEffect(() => {
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  return (
    <div className="min-w-0 w-full">
      {readOnly ? null : <TiptapToolbar editor={editor} actions={toolbarActions} />}
      <EditorContent editor={editor} />
    </div>
  );
}
