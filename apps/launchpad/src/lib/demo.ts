import type { Project, LaunchStatus } from "./types";

/**
 * SAMPLE DATA. Shown only when launchpad contracts are not configured (or alongside live data, clearly tagged).
 * None of these projects exist on-chain.
 */
export const DEMO_NOW = Date.UTC(2026, 11, 2, 12);
const D = 86_400_000;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

type Seed = [string, string, string, string, number, LaunchStatus, string, number, number, number, number, number, boolean, "public" | "private"];
// name, symbol, tagline, category, hue, status, quote, price, hardCap, raisedPct, startOffsetDays, durationDays, featured, type
const SEEDS: Seed[] = [
  ["Halcyon", "HAL", "Intent-based order routing for Elysium spot markets", "Infrastructure", 78, "live", "HYPE", 0.0042, 25_000, 0.72, -3, 6, true, "public"],
  ["Meridian Vaults", "MRDN", "Delta-neutral vault strategies on HyperEVM perps", "DeFi", 200, "live", "kHYPE", 0.018, 40_000, 0.41, -1, 5, true, "public"],
  ["Obsidian AI", "OBSD", "Onchain agent execution layer with verifiable inference", "AI", 270, "upcoming", "HYPE", 0.012, 30_000, 0, 3, 4, true, "public"],
  ["Lumen Perps", "LUMN", "Isolated-margin perpetuals for long-tail assets", "Trading", 45, "live", "HYPE", 0.0075, 18_000, 0.93, -4, 5, false, "private"],
  ["Verdant", "VRD", "Liquid staking derivatives index for HYPE validators", "Staking", 140, "upcoming", "KNTQ", 0.025, 50_000, 0, 6, 5, false, "public"],
  ["Nocturne", "NOCT", "Private order flow auctions with encrypted mempool", "Infrastructure", 300, "upcoming", "HYPE", 0.009, 22_000, 0, 10, 4, false, "private"],
  ["Parallax", "PRLX", "Cross-margin portfolio engine for structured products", "DeFi", 180, "completed", "HYPE", 0.006, 15_000, 1, -21, 4, true, "public"],
  ["Cinder Finance", "CNDR", "Fixed-rate lending markets backed by kHYPE", "Lending", 20, "completed", "kHYPE", 0.014, 35_000, 1, -35, 5, false, "public"],
  ["Tessera", "TSRA", "Tokenized equity basket rebalancer (research preview)", "RWA", 230, "completed", "HYPE", 0.02, 20_000, 0.86, -48, 6, false, "public"],
  ["Quill", "QUIL", "Onchain social graph and creator coins", "Social", 330, "failed", "HYPE", 0.003, 12_000, 0.31, -60, 5, false, "public"],
  ["Ferro", "FERRO", "MEV-aware DEX aggregator for Elysium", "Trading", 10, "completed", "HYPE", 0.011, 28_000, 1, -75, 5, false, "public"],
  ["Solace", "SLC", "Parametric cover for smart-contract and depeg risk", "Insurance", 100, "upcoming", "HYPE", 0.016, 24_000, 0, 16, 5, false, "public"],
];

export const DEMO_PROJECTS: Project[] = SEEDS.map((s, i) => {
  const [name, symbol, tagline, category, hue, status, quote, price, hardCap, rp, so, dur, featured, saleType] = s;
  const r = rng(i + 7);
  const start = DEMO_NOW + so * D;
  const raised = Math.round(hardCap * rp);
  const supply = [100e6, 250e6, 500e6, 1e9][i % 4]!;
  const saleShare = hardCap / price / supply;
  const liq = 0.6 + (i % 3) * 0.1;
  const creator = 0.12 + (i % 3) * 0.03;
  const treasury = 0.15;
  const multiple = status === "completed" ? 0.6 + r() * 3.2 : 0;
  return {
    id: symbol.toLowerCase(),
    source: "demo",
    name, symbol, tagline, category, hue, status, featured, saleType, quote,
    description: `${name} is a sample project used to demonstrate the launchpad interface. ${tagline}. This listing does not represent a real token, team or sale.`,
    quoteDecimals: 18,
    price, hardCap, raised,
    softCap: Math.round(hardCap * 0.4),
    minContribution: Math.max(1, Math.round(hardCap * 0.0004)),
    maxContribution: Math.round(hardCap * 0.04),
    start, end: start + dur * D,
    liquidityBps: Math.round(liq * 10_000),
    lpLockDays: [180, 365, 90][i % 3]!,
    tgeBps: [2500, 1000, 5000, 2000][i % 4]!,
    vestDays: [90, 180, 60, 120][i % 4]!,
    totalSupply: supply,
    allocation: [
      { label: "Sale", value: saleShare },
      { label: "Liquidity", value: saleShare * liq },
      { label: "Creator", value: creator },
      { label: "Treasury", value: treasury },
      { label: "Community", value: 1 - saleShare - saleShare * liq - creator - treasury },
    ],
    contributors: status === "upcoming" ? 0 : Math.round(raised / (hardCap * 0.006) + r() * 40),
    links: [], // sample projects have no real links
    team: [
      { name: "Sample Founder", role: "Founder / Protocol" },
      { name: "Sample Engineer", role: "Smart contracts" },
      { name: "Sample Designer", role: "Product" },
    ],
    perf: status === "completed"
      ? { multiple, volume24h: Math.round(hardCap * (0.2 + r() * 1.5)), liquidity: Math.round(raised * liq * 2 * multiple), holders: Math.round(300 + r() * 2400) }
      : undefined,
  };
});

export function demoTrades(p: Project, n = 24) {
  const r = rng(p.symbol.charCodeAt(0) * 31 + p.symbol.length);
  if (p.status === "upcoming") return [];
  const span = Math.min(p.end, DEMO_NOW) - p.start;
  const out = Array.from({ length: n }, (_, i) => {
    const t = p.start + span * ((i + r()) / n);
    const amt = Math.max(p.minContribution, Math.round(p.maxContribution * r() * 0.6));
    const addr = "0x" + Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(r() * 16)]).join("");
    return { t, amount: amt, address: addr };
  });
  return out.sort((a, b) => b.t - a.t);
}

export function demoRaiseCurve(p: Project) {
  if (p.status === "upcoming") return [];
  const r = rng(p.hue + 3);
  const steps = 30;
  const endT = Math.min(p.end, DEMO_NOW);
  let acc = 0;
  const w = Array.from({ length: steps }, () => 0.3 + r());
  const tot = w.reduce((a, b) => a + b, 0);
  return w.map((x, i) => {
    acc += (x / tot) * p.raised;
    return { t: p.start + ((endT - p.start) * (i + 1)) / steps, raised: Math.round(acc) };
  });
}

export function demoAnalytics() {
  const r = rng(42);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let cum = 0;
  const monthly = months.map((m, i) => {
    const launches = Math.round(2 + i * 0.8 + r() * 4);
    const raised = Math.round(launches * (12_000 + r() * 18_000));
    cum += raised;
    return { month: m, launches, raised, cumulative: cum, success: Math.round(launches * (0.7 + r() * 0.25)) };
  });
  const daily = Array.from({ length: 60 }, (_, i) => ({
    t: DEMO_NOW - (59 - i) * D,
    volume: Math.round(40_000 + Math.sin(i / 6) * 18_000 + r() * 30_000 + i * 900),
    liquidity: Math.round(900_000 + i * 11_000 + r() * 40_000),
  }));
  return { monthly, daily };
}
