"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { SessionBar } from "@/features/auth/components/session-bar";
import { SessionPresentation } from "@/features/auth/components/session-presentation";
import { BACKEND_UNAVAILABLE_MESSAGE } from "@/features/auth/components/login-form";
import { adoptCatalogScrollScope } from "@/features/workspace/scene-scroll";
import { adoptDraftScope } from "@/features/scenes/drafts/draft-store";
import { adoptRestoreNoticeScope } from "@/features/scenes/restore-notice";
import { useSession } from "@/features/auth/session";
import { useSessionReconciliation } from "@/features/auth/session-sync";
import { adoptOfflineScope } from "@/features/offline/working-set";
import { OfflineStatus, useOnline } from "@/features/offline/offline-status";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";
import { isSessionValidationPending } from "@/features/auth/session-validation";

const LOGIN_ROUTE = "/login";
const REGISTER_ROUTE = "/register";
const LIBRARY_ROUTE = "/library";
/** Public, unauthenticated destinations: render immediately, no session required, and whoever
 *  already has one is bounced to the library instead of staying on either. */
const PUBLIC_AUTH_ROUTES = [LOGIN_ROUTE, REGISTER_ROUTE];

/**
 * Convenience, not authorization. The backend refuses every unauthenticated request on its own;
 * this only spares the reader a screen full of failures and sends them where they can act. It
 * wraps the whole app so a new route is protected by existing rather than by remembering to.
 */
export function SessionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { replace } = useRouter();
  const { data: session, isPending, isError, isFetching, errorUpdateCount, refetch } = useSession();
  // Mounted unconditionally (not just on protected routes) so a login in another tab is still
  // picked up while this tab happens to be sitting on /login.
  const { isReconciling, validationFailed, epoch, shieldRevision, retry } = useSessionReconciliation(pathname);
  const online = useOnline();
  const isPublicAuthRoute = PUBLIC_AUTH_ROUTES.includes(pathname);
  const hadSession = useRef(false);
  const [adoptedDraftScope, setAdoptedDraftScope] = useState<string | null | undefined>(null);
  const lastAcceptedSession = useRef<AuthenticatedSession | null>(null);
  const protectedRoot = useRef<HTMLDivElement>(null);
  const lastFocusedElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const rememberFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && protectedRoot.current?.contains(event.target)) {
        lastFocusedElement.current = event.target;
      }
    };
    document.addEventListener("focusin", rememberFocus);
    return () => document.removeEventListener("focusin", rememberFocus);
  }, []);
  useLayoutEffect(() => {
    if (!isReconciling && !validationFailed && !isSessionValidationPending()) {
      document.documentElement.classList.remove("session-shield");
      if (protectedRoot.current) {
        protectedRoot.current.removeAttribute("inert");
        protectedRoot.current.removeAttribute("aria-hidden");
      }
      if (lastFocusedElement.current?.isConnected && document.hasFocus()) {
        lastFocusedElement.current.focus({ preventScroll: true });
      }
    }
  }, [isReconciling, validationFailed, shieldRevision]);

  useEffect(() => {
    if (!online || isPending || isError || isReconciling || validationFailed) return;
    // Only an accepted query result may affect local drafts. Putting this in fetchSession would
    // let a cancelled, late /me response clear another account's drafts as a side effect.
    adoptDraftScope(session?.draftScope ?? null);
    adoptRestoreNoticeScope(session?.draftScope ?? null);
    adoptCatalogScrollScope(session?.draftScope ?? null);
    adoptOfflineScope(session?.draftScope ?? null);
    setAdoptedDraftScope(session?.draftScope);
  }, [online, isPending, isError, isReconciling, validationFailed, session]);

  useEffect(() => {
    if (!online || isPending || isError || isReconciling || validationFailed) {
      return;
    }

    if (session) {
      hadSession.current = true;
      if (isPublicAuthRoute) {
        replace(LIBRARY_ROUTE);
      }
      return;
    }

    if (!isPublicAuthRoute) {
      // Having held a session in this session of the app means it ended rather than never existed,
      // which is the difference between "your session expired" and a plain login screen.
      replace(hadSession.current ? `${LOGIN_ROUTE}?reason=expired` : LOGIN_ROUTE);
    }
  }, [online, isPending, isError, isReconciling, validationFailed, session, isPublicAuthRoute, replace]);

  // Login and register render whatever the session says: they are the destination of every
  // redirect, and gating them on a resolved session would leave a logged-out reader looking at a
  // spinner.
  if (isPublicAuthRoute) {
    return <>{children}</>;
  }

  if (!online) return <OfflineStatus />;

  // Another tab's login/logout, or this tab regaining focus, means the cookie underneath this app
  // may no longer name the identity the cache was built for. Nothing protected renders — not even
  // stale data already in the cache — until /api/auth/me has answered again.
  if (isReconciling && !lastAcceptedSession.current) {
    return <GuardStatus variant="info">Verificando sessão…</GuardStatus>;
  }

  // A network blip or a 5xx leaves this query in a terminal error state: it never retries on its
  // own and never refetches on focus (both deliberate, so nobody is logged out at random), and this
  // guard stays mounted across navigation — so without an explicit way to ask again, a reader whose
  // backend came back sees the outage screen until they reload by hand. One button, one request per
  // press, no automatic loop. React Query clears the error and reports `pending` again while a
  // query with no data refetches, so `isError` alone would replace this screen — button included —
  // with a spinner the moment the retry starts.
  const isRetryingAfterFailure = isPending && isFetching && errorUpdateCount > 0;

  if (!isReconciling && (isError || isRetryingAfterFailure || validationFailed)) {
    return (
      <GuardStatus
        variant="error"
        action={
          <Button type="button" variant="secondary" disabled={isFetching} onClick={() => validationFailed ? retry() : refetch()}>
            {isFetching ? "Tentando…" : "Tentar novamente"}
          </Button>
        }
      >
        {BACKEND_UNAVAILABLE_MESSAGE}
      </GuardStatus>
    );
  }

  if (!isReconciling && (isPending || !session || adoptedDraftScope !== session.draftScope)) {
    return <GuardStatus variant="info">Carregando…</GuardStatus>;
  }

  const displayedSession = isReconciling ? lastAcceptedSession.current : session;
  if (!displayedSession) return <GuardStatus variant="info">Carregando…</GuardStatus>;
  if (!isReconciling) lastAcceptedSession.current = displayedSession;

  return (
    <>
      <div aria-live="polite" className="sr-only">{isReconciling ? "Verificando sessão…" : ""}</div>
      <SessionVeil />
      <div ref={protectedRoot} key={epoch} data-session-protected className="flex h-screen flex-col" inert={isReconciling} aria-hidden={isReconciling || undefined}
        style={isReconciling ? { opacity: 0 } : undefined}>
        <SessionPresentation.Provider value={displayedSession}>
          {/^\/books\/[^/]+\/?$/.test(pathname) ? null : <SessionBar session={displayedSession} />}
          {children}
        </SessionPresentation.Provider>
      </div>
    </>
  );
}

/**
 * What a reader sees in place of the shielded tree. It holds no account or book data, so it can be
 * painted before the session is confirmed. CSS shows it with the shield, in the same synchronous step.
 */
function SessionVeil() {
  return (
    <div aria-hidden="true" data-session-veil className="session-veil">
      <p className="font-editorial text-2xl font-semibold text-ink-primary">IWrite</p>
      <p className="text-sm text-ink-muted">Página protegida enquanto a sessão é confirmada.</p>
    </div>
  );
}

/** `action` sits outside the announced message so the alert reads as the status, not as a control. */
function GuardStatus({
  variant,
  action,
  children,
}: {
  variant: "info" | "error";
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-surface-canvas px-5">
      <div className="grid justify-items-center gap-3">
        <FeedbackMessage variant={variant}>{children}</FeedbackMessage>
        {action}
      </div>
    </main>
  );
}
