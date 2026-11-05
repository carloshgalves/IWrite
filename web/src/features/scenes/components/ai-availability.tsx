"use client";

import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api/client";

const AVAILABILITY_KEY = ["scene-analysis-availability"] as const;
type Availability = { sceneAnalysis: boolean };

/** Keep an approved panel mounted while checking again, but never submit during uncertainty. */
export function AiAvailability({ children }: { children: (confirmed: boolean, canSubmit: () => boolean) => ReactNode }) {
  const client = useQueryClient();
  const capability = useQuery({
    queryKey: AVAILABILITY_KEY,
    queryFn: () => apiRequest<Availability>("/api/capabilities/scene-analysis"),
    staleTime: 60_000,
    retry: false,
  });
  const canSubmit = () => {
    const current = client.getQueryState<Availability>(AVAILABILITY_KEY);
    return current?.status === "success" && current.fetchStatus === "idle" && current.data?.sceneAnalysis === true;
  };
  return capability.isSuccess && capability.data?.sceneAnalysis === true
    ? children(capability.fetchStatus === "idle", canSubmit)
    : null;
}
