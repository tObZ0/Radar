import type { Address } from "viem";

export type LaunchStatus = "live" | "upcoming" | "completed" | "ended" | "failed" | "cancelled";

export type Project = {
  id: string;
  source: "demo" | "live";
  name: string;
  symbol: string;
  tagline: string;
  description: string;
  category: string;
  hue: number;
  status: LaunchStatus;
  featured: boolean;
  saleType: "public" | "private";
  quote: string;
  quoteDecimals: number;
  price: number;
  raised: number;
  softCap: number;
  hardCap: number;
  minContribution: number;
  maxContribution: number;
  start: number;
  end: number;
  liquidityBps: number;
  lpLockDays: number;
  tgeBps: number;
  vestDays: number;
  totalSupply: number;
  allocation: { label: string; value: number }[];
  contributors: number;
  links: { label: string; url: string }[];
  team: { name: string; role: string }[];
  tokenAddress?: Address;
  /** Elysium Index: share of supply sent to the community vault, and whether backers earn Index shares. */
  index?: { share: number; eligible: boolean; shares: number };
  saleAddress?: Address;
  creator?: Address;
  perf?: { multiple: number; volume24h: number; liquidity: number; holders: number };
};
