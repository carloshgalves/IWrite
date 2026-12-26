"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { isStaleMutation, purgeAuthenticatedCaches, stampMutationGeneration } from "@/features/auth/session-cache";
import { announceSessionChanged } from "@/features/auth/session-sync";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { ApiError } from "@/lib/api/client";
import { suspendDrafts } from "@/features/scenes/drafts/draft-store";
import { clearSceneScrollPositions } from "@/features/workspace/scene-scroll";
import { invalidateOfflineWorkingSet } from "@/features/offline/working-set";
import { isSessionValidationPending } from "@/features/auth/session-validation";

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => {
    // The handler needs the client the caches belong to, and the caches are built before it
    // exists, so it reaches the client through a holder filled in below.
    const created: { client?: QueryClient } = {};

    // A session can expire or be revoked while the app is open. Whichever protected request notices
    // it first, the answer is the same: the session is gone, and every cache entry fetched under it
    // is the previous tenant's data. purgeAuthenticatedCaches leaves the session key itself alone —
    // overwriting it with null here, rather than removing it, lets the route guard redirect on this
    // same render pass instead of first refetching /api/auth/me and racing a second 401.
    //
    // Guarded by the session key already being null: several protected requests can fail with 401
    // around the same moment (a burst of queries on one screen, a query and a mutation together),
    // and only the first one that actually flips the session to null should purge and broadcast —
    // the rest are redundant echoes of the same real-world event, not new ones.
    const endSessionOnUnauthorized = () => {
      const client = created.client;
      if (!client) return;
      if (client.getQueryData(SESSION_QUERY_KEY) === null) return;
      suspendDrafts();
      purgeAuthenticatedCaches(client);
      clearSceneScrollPositions();
      client.setQueryData(SESSION_QUERY_KEY, null);
      announceSessionChanged();
    };

    const client = new QueryClient({
      queryCache: new QueryCache({
        onError: (error) => {
          // Non-enumerable 404 may mean revoked Book/Scene access. Discard this optional snapshot
          // conservatively, without touching the independent pending-draft retention contract.
          if (error instanceof ApiError && [403, 404].includes(error.status)) invalidateOfflineWorkingSet();
          if (error instanceof ApiError && error.status === 401) {
            endSessionOnUnauthorized();
          }
        },
      }),
      mutationCache: new MutationCache({
        onError: (error, _variables, _context, mutation) => {
          // A 401 from the login mutation itself means invalid credentials, not a revoked session:
          // useLogin marks it with meta.ignoreGlobalSessionExpiry so it stays a local form error and
          // never ends (or announces the end of) a still-valid session — a mistyped-password attempt
          // to switch accounts in one tab must not log out an already-authenticated tab.
          if (mutation.meta?.ignoreGlobalSessionExpiry) return;
          // An outgoing session's delayed rejection cannot revoke the session adopted since then
          // or erase its device drafts. The current session still handles its own 401 normally.
          const client = created.client;
          if (client && isStaleMutation(client, mutation)) return;
          if (error instanceof ApiError && [403, 404].includes(error.status)) invalidateOfflineWorkingSet();
          if (error instanceof ApiError && error.status === 401) {
            endSessionOnUnauthorized();
          }
        },
        // Stamps the reconciliation generation (session-cache.ts) current at the moment this
        // mutation started, before its mutationFn runs — the only point at which "which identity did
        // this mutation start under" can still be answered.
        onMutate: (_variables, mutation) => {
          const client = created.client;
          if (client) stampMutationGeneration(client, mutation);
        },
        // A cross-tab or focus reconciliation (session-sync.ts) can land while this exact mutation
        // was already in flight under the identity that reconciliation just discarded. Its own
        // onSuccess already ran and may have written stale data by the time this fires — this purges
        // it right back out. Ordinary mutations are never affected: isStaleMutation is false unless a
        // reconciliation actually happened after this mutation started.
        onSettled: (_data, error, _variables, _context, mutation) => {
          // Login/register deliberately advance the generation and already purge the outgoing
          // identity. Their response is session data, not an old domain projection; purging again
          // here can reset a fast library query that has already loaded for the new session.
          if (mutation.meta?.establishesSession) return;
          const client = created.client;
          // A rejected old write has no successful projection to purge. Resetting the new
          // session's active queries here would strand its UI after the stale 401 was ignored.
          if (!error && client && isStaleMutation(client, mutation) && !isSessionValidationPending()) {
            // Remove the old mutation's projections without revoking a snapshot that
            // the current identity may already have authorized since reconciliation.
            purgeAuthenticatedCaches(client, true);
          }
        },
      }),
      defaultOptions: {
        queries: {
          staleTime: 10_000,
          refetchOnWindowFocus: false,
        },
      },
    });

    created.client = client;
    return client;
  });

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
