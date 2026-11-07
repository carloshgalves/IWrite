"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "@/features/auth/components/session-bar";
import { usePresentedSession } from "@/features/auth/components/session-presentation";

export function BookSessionMenu() {
  const session = usePresentedSession();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  if (!session) return null;
  function closeAccount() {
    if (!detailsRef.current) return;
    detailsRef.current.open = false;
    detailsRef.current.querySelector("summary")?.focus();
  }

  return (
    <details ref={detailsRef} className="relative shrink-0" onKeyDown={event => {
      if (event.key === "Escape" && detailsRef.current?.open) {
        event.stopPropagation();
        closeAccount();
      }
    }}>
      <summary aria-label={`Conta de ${session.user.displayName} no workspace ${session.activeWorkspace.name}`} className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-editorial-pill border border-line-subtle text-ink-muted hover:bg-surface-subtle [&::-webkit-details-marker]:hidden">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" />
        </svg>
      </summary>
      <div className="absolute right-0 top-10 z-20 grid w-64 gap-3 overflow-y-auto rounded-editorial-panel border border-line-subtle bg-surface-panel p-4 shadow-editorial-raised max-sm:fixed max-sm:right-2 max-sm:top-12 max-sm:max-h-[calc(100dvh-4rem)] max-sm:max-w-[calc(100vw-1rem)]">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 break-words text-sm text-ink-muted">
            <span className="block font-semibold text-ink-primary">{session.user.displayName}</span>
            <span className="block">{session.activeWorkspace.name}</span>
          </p>
          <Button type="button" size="sm" variant="ghost" aria-label="Fechar conta" onClick={closeAccount}>×</Button>
        </div>
        <LogoutButton />
      </div>
    </details>
  );
}
