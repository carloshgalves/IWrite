"use client";

import { createContext, useContext } from "react";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";

// Presentation uses the session already accepted by SessionGuard. This grants no authority
// and never adds a second session query or changes the reconciliation boundary.
export const SessionPresentation = createContext<AuthenticatedSession | null>(null);

export function usePresentedSession() {
  return useContext(SessionPresentation);
}
