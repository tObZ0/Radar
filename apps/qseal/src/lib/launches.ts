/**
 * Launch registry, v1: stored in this browser's localStorage.
 * A shared index needs an indexer that scans for the Qseal memo; see README "Roadmap".
 */
import type { SealCertificate } from "./seal";

export interface LaunchRecord {
  mint: string;
  signature: string;
  name: string;
  symbol: string;
  image?: string;
  metadataUri?: string;
  certificate: SealCertificate;
  launchedAt: string;
}

const KEY = "qseal.launches.v1";

export function loadLaunches(): LaunchRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LaunchRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLaunch(rec: LaunchRecord): void {
  const all = loadLaunches().filter((r) => r.mint !== rec.mint);
  all.unshift(rec);
  window.localStorage.setItem(KEY, JSON.stringify(all.slice(0, 100)));
}

export function findLaunch(mint: string): LaunchRecord | undefined {
  return loadLaunches().find((r) => r.mint === mint);
}
