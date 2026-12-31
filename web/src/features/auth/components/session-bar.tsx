"use client";

import { Brand } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";
import { useLogout } from "@/features/auth/session";

/**
 * Shows who the server decided you are. The name and workspace come from the session payload, so
 * what is on screen is the same identity the backend uses to scope every query.
 */
export function SessionBar({ session }: { session: AuthenticatedSession }) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-line-subtle bg-surface-panel px-5 py-2 md:px-8">
      <Brand />
      <div className="flex min-w-0 items-center gap-3">
        <p className="min-w-0 break-words text-right text-sm text-ink-muted">
          <span className="font-medium text-ink-primary">{session.user.displayName}</span>
          <span className="px-2 text-line-strong" aria-hidden="true">/</span>
          <span>{session.activeWorkspace.name}</span>
        </p>
        <LogoutButton />
      </div>
    </header>
  );
}

export function LogoutButton() {
  const logout = useLogout();
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => logout.mutate()}
      disabled={logout.isPending}
    >
      {logout.isPending ? "Saindo…" : "Sair"}
    </Button>
  );
}
