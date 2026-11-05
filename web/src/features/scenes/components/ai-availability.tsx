"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";

/** A missing, failed or malformed capability response keeps the control hidden. */
export function AiAvailability({ children }: { children: ReactNode }) {
  const capability = useQuery({
    queryKey: ["scene-analysis-availability"],
    queryFn: () => apiRequest<{ sceneAnalysis: boolean }>("/api/capabilities/scene-analysis"),
    staleTime: 60_000,
    retry: false,
  });
  return capability.isSuccess && !capability.isFetching && capability.data?.sceneAnalysis === true ? children : null;
}
