"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import { BookWorkspace } from "@/features/workspace/components/book-workspace";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";

export default function WorkspaceFixture() {
  const [client] = useState(() => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(SESSION_QUERY_KEY, { draftScope: "synthetic-workspace-scope" });
    return queryClient;
  });
  return <QueryClientProvider client={client}><Suspense><div style={{ height: "100dvh", display: "flex" }}><BookWorkspace bookId="book-1" initialSceneId="synthetic-history" /></div></Suspense></QueryClientProvider>;
}
