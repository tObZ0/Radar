"use client";
import { DemoBanner, LaunchBrowser } from "@/components/launches";
import { useProjects } from "@/lib/projects";

export default function Explore() {
  const { projects, demo, loading, now } = useProjects();
  return (
    <div className="space-y-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Explore</h1>
        <p className="mt-1 text-sm text-muted">Every launch on the network — filter by status, pair and sale type, or plan ahead with the calendar.</p>
      </div>
      {demo && <DemoBanner />}
      <LaunchBrowser projects={projects} now={now} loading={loading} defaultView="table" title="Launch directory" />
    </div>
  );
}
