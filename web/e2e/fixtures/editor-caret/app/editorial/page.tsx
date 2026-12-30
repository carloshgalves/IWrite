"use client";

import { useState } from "react";
import { SceneContentEditor } from "@/features/scenes/components/scene-content-editor";
import { SceneEditorHeader, type ContentSaveStatus } from "@/features/scenes/components/scene-editor-header";
import { sceneForPlanning } from "@/test/fixtures";

const initialText = Array.from({ length: 120 }, (_, i) => `Parágrafo sintético ${i + 1} para verificar seleção e escrita longa.`).join("\n");

/** Presentation fixture only: no session, API, autosave or persistence is simulated. */
export default function EditorialWritingFixture() {
  const [text, setText] = useState(initialText);
  const [json, setJson] = useState("");
  const [status, setStatus] = useState<ContentSaveStatus>("editing");
  const [focus, setFocus] = useState(false);
  const save = () => setStatus("saving");

  return (
    <main>
      <div className="flex flex-wrap gap-2 p-2" aria-label="Controles da fixture">
        <button onClick={() => setStatus("saved")}>Simular confirmação</button>
        <button onClick={() => setStatus("error")}>Simular erro</button>
      </div>
      <section data-testid="editorial-scrollport" style={{ height: "70vh" }} className="overflow-y-auto bg-surface-canvas p-2">
        <SceneEditorHeader
          scene={{ ...sceneForPlanning, title: "Cena sintética para revisão Editorial" }}
          metadataFormId="fixture-metadata"
          title="Cena sintética"
          canMutateStructure={false}
          canEditContent
          contentSaveStatus={status}
          metadataPending={false}
          contentPending={status === "saving"}
          deletePending={false}
          deleteError={false}
          isFocusMode={focus}
          onEnterFocusMode={() => setFocus(true)}
          onExitFocusMode={() => setFocus(false)}
          onSaveContent={save}
          onOpenHistory={() => {}}
          onDeleteScene={() => {}}
        />
        <SceneContentEditor
          contentKey="synthetic-scene:0"
          sourceSceneId="synthetic-scene"
          contentJson={json}
          contentText={text}
          readOnly={false}
          wordCount={sceneForPlanning.wordCount}
          isSuccess={status === "saved"}
          isError={status === "error"}
          saveStatus={status}
          isFocusMode={focus}
          onSaveContent={save}
          onContentChange={(_, nextJson, nextText) => {
            setJson(nextJson);
            setText(nextText);
            setStatus("editing");
          }}
        />
      </section>
    </main>
  );
}
