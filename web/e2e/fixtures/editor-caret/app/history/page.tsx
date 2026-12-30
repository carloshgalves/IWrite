"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { SceneEditor } from "@/features/scenes/components/scene-editor";

/** Synthetic HTTP is supplied by Playwright. No session/backend authorization is proved here. */
export default function SceneHistoryFixture() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  const [focus, setFocus] = useState(false);
  return <QueryClientProvider client={client}>
    <main style={{ height: "100dvh" }}>
      <SceneEditor bookId="book-1" sceneId="synthetic-history" canMutateStructure={false} isFocusMode={focus} onEnterFocusMode={() => setFocus(true)} onExitFocusMode={() => setFocus(false)} onSceneDeleted={() => {}} />
    </main>
  </QueryClientProvider>;
}
