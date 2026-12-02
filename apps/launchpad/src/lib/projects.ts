"use client";
import { DEMO_PROJECTS, DEMO_NOW } from "./demo";
import { LIVE } from "./contracts";
import { useLiveLaunches } from "./live";
import type { LaunchStatus, Project } from "./types";

/** Live projects when contracts are configured; otherwise clearly-labelled sample data. */
export function useProjects() {
  const q = useLiveLaunches();
  if (!LIVE) return { projects: DEMO_PROJECTS, demo: true, loading: false, error: null as string | null, now: DEMO_NOW };
  return { projects: q.data ?? [], demo: false, loading: q.isLoading, error: q.error ? String(q.error) : null, now: Date.now() };
}

export const STATUS_META: Record<LaunchStatus, { label: string; tone: "lime" | "info" | "muted" | "danger" | "warn" }> = {
  live: { label: "Live", tone: "lime" },
  upcoming: { label: "Upcoming", tone: "info" },
  completed: { label: "Completed", tone: "muted" },
  ended: { label: "Pending finalize", tone: "warn" },
  failed: { label: "Refunding", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "danger" },
};

export const isCompleted = (p: Project) => ["completed", "ended", "failed", "cancelled"].includes(p.status);
