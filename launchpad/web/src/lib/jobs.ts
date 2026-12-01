"use client";
import { useQuery } from "@tanstack/react-query";
import { relayer } from "./relayer";
import type { StoredJob } from "./vault";

export function useJob(j: StoredJob, relayerUrl?: string) {
  return useQuery({
    queryKey: ["job", j.id],
    queryFn: () => relayer.job(j.id, relayerUrl),
    refetchInterval: (q) => (q.state.data?.status === "confirmed" || q.state.data?.status === "failed" ? false : 3000),
    retry: 1,
  });
}
