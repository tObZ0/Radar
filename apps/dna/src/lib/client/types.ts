import type { Classification, DnaProfile, EvidenceRef, LabelKey, Score, Trade, AssetRef } from "@radar/dna";
import type { CrossNetworkEntry } from "@radar/dna/server";

export type { Classification, DnaProfile, EvidenceRef, LabelKey, Score, Trade, AssetRef, CrossNetworkEntry };

export interface NetworkInfo {
  slug: string;
  chainId: number;
  name: string;
  shortName: string;
  color: string;
  demo: boolean;
  status: "live" | "unconfigured" | "demo";
  historyProviders: string[];
  priceProvider: string | null;
  explorerUrl: string;
  notes: string[];
}

export type ProfileDto = Omit<DnaProfile, "trades"> & {
  tradeCount: number;
  recentTrades: Trade[];
  gated: { relationshipGraph: boolean; advancedBehavior: boolean };
  updatedAt: string;
};

export interface JobRef {
  id: string;
  status: "QUEUED" | "RUNNING" | "COMPLETE" | "FAILED";
  error: string | null;
  errorCode: string | null;
  createdAt: string;
}

export interface ProfileResponse {
  profile: ProfileDto | null;
  latestJob: JobRef | null;
  watchId: string | null;
  /** The same address on other live networks (analysed first). */
  otherNetworks?: CrossNetworkEntry[];
}

export interface AnalysisStatus {
  id: string;
  status: JobRef["status"];
  stage: string | null;
  progress: number;
  detail: string | null;
  error: string | null;
  errorCode: string | null;
  stages: { key: string; progress: number; label: string }[];
}

export interface WorkspaceInfo {
  id: string;
  plan: "FREE" | "PRO";
  account: { email: string; verifiedAt: string | null } | null;
  auth: { enabled: boolean; delivery: "email" | "log"; ttlMin: number };
  limits: { dailyInvestigations: number | null; maxPages: number; watchlist: number; dailyAiReports: number; features: Record<string, boolean> };
  usage: { investigations: number; aiReports: number };
  settings: Record<string, unknown>;
  recent: { network: string; address: string; query: string; at: string }[];
  unreadAlerts: number;
  billing: {
    configured: boolean;
    subscription: { plan: "FREE" | "PRO"; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
    canManage: boolean;
  };
  system: { ai: boolean; jobMode: string; demo: boolean; historyProvider: string; alchemy: boolean; etherscan: boolean; goldrush: boolean; moralis: boolean; priceProvider: string; volumeProvider: string; watchIntervalMin: number };
}

export interface SignInRequestResult {
  email: string;
  delivery: "email" | "log";
  sent: boolean;
  expiresAt: string;
  message: string;
  devLink?: string;
}

export interface SignInResult {
  email: string;
  outcome: "linked" | "switched" | "already" | "created";
  merged: { watchesMoved: number; watchesSkippedDuplicate: number; watchesSkippedLimit: number; searchesMoved: number } | null;
  discarded: boolean;
}
