import { getAddress, isAddressEqual, sliceHex, toFunctionSelector, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { ownableAbi } from "./abis";
import { fetchJson } from "./http";

export type Severity = "info" | "low" | "medium" | "high" | "critical";

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  description: string;
  evidence: string[];
  method: "bytecode-selector-scan" | "storage-slot-read" | "contract-call" | "verified-abi" | "holder-distribution" | "liquidity-check" | "third-party";
  limitations: string;
  references: { label: string; url: string }[];
}

export interface RiskReport {
  chainId: number;
  address: Address;
  analyzedAt: string;
  isContract: boolean;
  bytecodeSize: number;
  proxy: { kind: "eip-1967" | "eip-1967-beacon" | "eip-1167" | null; implementation?: Address; admin?: Address };
  owner: { address: Address | null; renounced: boolean; readable: boolean };
  findings: Finding[];
  score: { value: number; max: number; breakdown: { id: string; points: number }[]; disclaimer: string };
  sources: string[];
}

/** Map of capability → function signatures whose selectors indicate it. */
export const RISK_SIGNATURES: Record<string, { title: string; severity: Severity; sigs: string[]; description: string }> = {
  mint: {
    title: "Mint function present",
    severity: "high",
    description: "The contract exposes a function that can create new tokens, which can dilute holders if callable by a privileged account.",
    sigs: ["mint(address,uint256)", "mint(uint256)", "mintTo(address,uint256)", "_mint(address,uint256)", "issue(uint256)"],
  },
  blacklist: {
    title: "Blacklist / blocklist capability",
    severity: "high",
    description: "Functions that can block specific addresses from transferring were detected.",
    sigs: [
      "blacklist(address)",
      "addToBlacklist(address)",
      "setBlacklist(address,bool)",
      "blacklistAddress(address,bool)",
      "addBlackList(address)",
      "setBot(address,bool)",
      "setBots(address[],bool)",
      "blockBots(address[])",
      "isBlacklisted(address)",
    ],
  },
  pause: {
    title: "Pausable transfers",
    severity: "medium",
    description: "The contract can be paused, which typically halts transfers.",
    sigs: ["pause()", "unpause()", "setPaused(bool)"],
  },
  fees: {
    title: "Modifiable fees / taxes",
    severity: "medium",
    description: "A privileged account may be able to change buy/sell/transfer fees.",
    sigs: [
      "setFee(uint256)",
      "setFees(uint256,uint256)",
      "setTaxFee(uint256)",
      "setBuyFee(uint256)",
      "setSellFee(uint256)",
      "setTaxes(uint256,uint256)",
      "updateFees(uint256,uint256)",
      "setBuyTax(uint256)",
      "setSellTax(uint256)",
    ],
  },
  trading: {
    title: "Trading enable / restriction switch",
    severity: "medium",
    description: "Trading may be gated behind an owner-controlled switch or limits (max tx / max wallet).",
    sigs: [
      "enableTrading()",
      "openTrading()",
      "setTradingEnabled(bool)",
      "setMaxTxAmount(uint256)",
      "setMaxWalletSize(uint256)",
      "setMaxWallet(uint256)",
      "setCooldownEnabled(bool)",
    ],
  },
  exclude: {
    title: "Fee / limit exemption lists",
    severity: "low",
    description: "Specific addresses can be exempted from fees or limits, which can be used to favour insiders.",
    sigs: ["excludeFromFee(address)", "includeInFee(address)", "setExcludedFromFees(address,bool)", "excludeFromFees(address,bool)"],
  },
  upgrade: {
    title: "Upgrade entrypoint",
    severity: "high",
    description: "Upgrade functions allow the contract logic to be replaced.",
    sigs: ["upgradeTo(address)", "upgradeToAndCall(address,bytes)"],
  },
};

const SLOT_IMPL = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const SLOT_ADMIN = "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103";
const SLOT_BEACON = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";

/** Walk EVM bytecode and collect every PUSH4 operand (candidate function selectors). */
export function extractSelectors(code: Hex): Set<string> {
  const bytes = Buffer.from(code.slice(2), "hex");
  const out = new Set<string>();
  for (let i = 0; i < bytes.length; i++) {
    const op = bytes[i]!;
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f;
      if (op === 0x63 && i + 4 < bytes.length) out.add("0x" + bytes.subarray(i + 1, i + 5).toString("hex"));
      i += n;
    }
  }
  return out;
}

/** EIP-1167 minimal proxy: 363d3d373d3d3d363d73<impl>5af43d82803e903d91602b57fd5bf3 */
export function detectMinimalProxy(code: Hex): Address | null {
  const c = code.toLowerCase();
  const m = /^0x363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/.exec(c);
  return m ? getAddress("0x" + m[1]) : null;
}

const slotToAddress = (v: Hex | undefined): Address | null => {
  if (!v || v === "0x" || BigInt(v) === 0n) return null;
  return getAddress(sliceHex(v, 12, 32));
};

const POINTS: Record<Severity, number> = { info: 0, low: 1, medium: 3, high: 6, critical: 10 };

export interface RiskContext {
  verifiedAbi?: unknown[];
  holderShares?: { address: Address; share: number }[];
  excludedHolders?: Address[];
  liquidityUsd?: number | null;
  goplus?: boolean;
}

export async function analyzeContract(chain: ChainConfig, client: PublicClient, address: Address, ctx: RiskContext = {}): Promise<RiskReport> {
  const findings: Finding[] = [];
  const sources = [`${chain.name} RPC`];
  const addrUrl = `${chain.explorerUrl}/address/${address}`;
  const code = (await client.getCode({ address })) ?? "0x";
  const isContract = code !== "0x";
  const report: RiskReport = {
    chainId: chain.id,
    address,
    analyzedAt: new Date().toISOString(),
    isContract,
    bytecodeSize: (code.length - 2) / 2,
    proxy: { kind: null },
    owner: { address: null, renounced: false, readable: false },
    findings,
    score: { value: 0, max: 0, breakdown: [], disclaimer: "" },
    sources,
  };
  if (!isContract) {
    findings.push({
      id: "eoa",
      title: "Address is not a contract",
      severity: "info",
      description: "No bytecode is deployed at this address; it is an externally owned account or an undeployed address.",
      evidence: ["eth_getCode returned 0x"],
      method: "contract-call",
      limitations: "A contract may be deployed here later (e.g. CREATE2).",
      references: [{ label: "Explorer", url: addrUrl }],
    });
    return finalize(report);
  }

  // --- Proxy detection
  let logicCode: Hex = code;
  const minimal = detectMinimalProxy(code);
  const [implSlot, adminSlot, beaconSlot] = await Promise.all([
    client.getStorageAt({ address, slot: SLOT_IMPL }).catch(() => undefined),
    client.getStorageAt({ address, slot: SLOT_ADMIN }).catch(() => undefined),
    client.getStorageAt({ address, slot: SLOT_BEACON }).catch(() => undefined),
  ]);
  const impl = slotToAddress(implSlot);
  const admin = slotToAddress(adminSlot);
  const beacon = slotToAddress(beaconSlot);
  if (minimal) {
    report.proxy = { kind: "eip-1167", implementation: minimal };
    findings.push({
      id: "proxy-1167",
      title: "Minimal proxy (EIP-1167 clone)",
      severity: "info",
      description: "This contract delegates all calls to a fixed implementation. Clones are not upgradeable.",
      evidence: [`Implementation ${minimal} embedded in bytecode`],
      method: "bytecode-selector-scan",
      limitations: "Behaviour depends entirely on the implementation contract.",
      references: [{ label: "EIP-1167", url: "https://eips.ethereum.org/EIPS/eip-1167" }, { label: "Implementation", url: `${chain.explorerUrl}/address/${minimal}` }],
    });
  } else if (impl || beacon) {
    report.proxy = { kind: impl ? "eip-1967" : "eip-1967-beacon", implementation: impl ?? undefined, admin: admin ?? undefined };
    findings.push({
      id: "proxy-upgradeable",
      title: "Upgradeable proxy",
      severity: "high",
      description: "Contract logic lives in a separate implementation that can be replaced by the proxy admin. Token behaviour can change after you buy.",
      evidence: [
        impl ? `EIP-1967 implementation slot → ${impl}` : `EIP-1967 beacon slot → ${beacon}`,
        ...(admin ? [`EIP-1967 admin slot → ${admin}`] : []),
      ],
      method: "storage-slot-read",
      limitations: "Non-standard proxy layouts (custom storage slots, diamonds) are not detected by this check.",
      references: [{ label: "EIP-1967", url: "https://eips.ethereum.org/EIPS/eip-1967" }, { label: "Explorer", url: addrUrl }],
    });
  }
  const implAddr = minimal ?? impl;
  if (implAddr) {
    const ic = await client.getCode({ address: implAddr }).catch(() => undefined);
    if (ic && ic !== "0x") logicCode = ic;
  }

  // --- Ownership
  let owner: Address | null = null;
  for (const fn of ["owner", "getOwner"] as const) {
    try {
      owner = await client.readContract({ address, abi: ownableAbi, functionName: fn });
      report.owner.readable = true;
      break;
    } catch {
      /* not ownable via this getter */
    }
  }
  report.owner.address = owner;
  report.owner.renounced = owner != null && (isAddressEqual(owner, zeroAddress) || isAddressEqual(owner, "0x000000000000000000000000000000000000dEaD"));
  if (report.owner.readable) {
    findings.push(
      report.owner.renounced
        ? {
            id: "owner-renounced",
            title: "Ownership renounced",
            severity: "info",
            description: "owner() returns a burn address. Owner-only functions are no longer callable through Ownable.",
            evidence: [`owner() = ${owner}`],
            method: "contract-call",
            limitations: "Other roles (AccessControl, hidden admin variables) may still hold privileges.",
            references: [{ label: "Explorer", url: addrUrl }],
          }
        : {
            id: "owner-active",
            title: "Active owner",
            severity: "low",
            description: "A privileged owner account exists and can call owner-restricted functions.",
            evidence: [`owner() = ${owner}`],
            method: "contract-call",
            limitations: "Whether the owner is a multisig, timelock or EOA is not determined here.",
            references: [{ label: "Owner", url: `${chain.explorerUrl}/address/${owner}` }],
          },
    );
  }

  // --- Capability scan (bytecode selectors, plus verified ABI if present)
  const selectors = extractSelectors(logicCode);
  const abiNames = new Set(
    (ctx.verifiedAbi ?? [])
      .filter((x): x is { type: string; name: string; inputs?: { type: string }[] } => typeof x === "object" && x != null && (x as { type?: string }).type === "function")
      .map((f) => `${f.name}(${(f.inputs ?? []).map((i) => i.type).join(",")})`),
  );
  if (ctx.verifiedAbi) sources.push("Verified ABI from explorer");
  for (const [id, cap] of Object.entries(RISK_SIGNATURES)) {
    const hits = cap.sigs.filter((s) => selectors.has(toFunctionSelector(s)) || abiNames.has(s));
    if (!hits.length) continue;
    const viaAbi = hits.some((s) => abiNames.has(s));
    const ownerless = report.owner.renounced;
    findings.push({
      id: `cap-${id}`,
      title: cap.title,
      severity: ownerless && cap.severity !== "low" ? "low" : cap.severity,
      description: cap.description + (ownerless ? " Ownership appears renounced, which may limit who can call it." : ""),
      evidence: hits.map((s) => `${s} → selector ${toFunctionSelector(s)}${abiNames.has(s) ? " (in verified ABI)" : " (in bytecode)"}`),
      method: viaAbi ? "verified-abi" : "bytecode-selector-scan",
      limitations:
        "Selector presence shows a function exists, not who can call it or what it does. Custom function names with the same capability are not detected; a PUSH4 constant can occasionally match by coincidence.",
      references: [{ label: implAddr ? "Implementation" : "Contract", url: `${chain.explorerUrl}/address/${implAddr ?? address}` }],
    });
  }

  // --- Holder concentration
  if (ctx.holderShares?.length) {
    sources.push("Indexed holder list");
    const excluded = new Set((ctx.excludedHolders ?? []).map((a) => a.toLowerCase()));
    const relevant = ctx.holderShares.filter((h) => !excluded.has(h.address.toLowerCase()));
    const top1 = relevant[0]?.share ?? 0;
    const top10 = relevant.slice(0, 10).reduce((s, h) => s + h.share, 0);
    const sev: Severity = top1 > 0.5 || top10 > 0.9 ? "high" : top1 > 0.2 || top10 > 0.6 ? "medium" : "info";
    findings.push({
      id: "holder-concentration",
      title: sev === "info" ? "Holder distribution" : "High holder concentration",
      severity: sev,
      description: `The largest non-excluded holder owns ${(top1 * 100).toFixed(2)}% and the top 10 own ${(top10 * 100).toFixed(2)}% of total supply.`,
      evidence: relevant.slice(0, 5).map((h) => `${h.address}: ${(h.share * 100).toFixed(2)}%`),
      method: "holder-distribution",
      limitations: "Burn addresses and discovered liquidity pools are excluded. Exchange, bridge and vesting contracts are not labelled and may inflate concentration.",
      references: relevant.slice(0, 3).map((h) => ({ label: h.address.slice(0, 10), url: `${chain.explorerUrl}/address/${h.address}` })),
    });
  }

  // --- Liquidity depth
  if (ctx.liquidityUsd !== undefined) {
    const l = ctx.liquidityUsd;
    if (l == null || l < 10_000) {
      findings.push({
        id: "low-liquidity",
        title: l == null ? "No USD-referenced liquidity found" : "Low liquidity",
        severity: l == null ? "medium" : l < 1_000 ? "high" : "medium",
        description: l == null ? "No pool against wrapped native or a registered stablecoin was found on configured DEXes." : `Discovered pools hold about $${Math.round(l).toLocaleString()} in total.`,
        evidence: ["Factory getPair/getPool lookups against configured quote assets"],
        method: "liquidity-check",
        limitations: "Only configured DEXes and quote tokens are searched. Liquidity on other venues is not counted. LP lock status is not checked.",
        references: [],
      });
    }
  }

  // --- Third-party (GoPlus) cross-check, clearly labelled
  if (ctx.goplus) {
    const gp = await goplusTokenSecurity(chain.id, address).catch(() => null);
    if (gp) {
      sources.push("GoPlus Security API");
      const flags: string[] = [];
      if (gp.is_honeypot === "1") flags.push("is_honeypot=1");
      if (gp.cannot_sell_all === "1") flags.push("cannot_sell_all=1");
      if (gp.transfer_pausable === "1") flags.push("transfer_pausable=1");
      if (gp.is_blacklisted === "1") flags.push("is_blacklisted=1");
      if (gp.slippage_modifiable === "1") flags.push("slippage_modifiable=1");
      if (gp.sell_tax && Number(gp.sell_tax) > 0.1) flags.push(`sell_tax=${gp.sell_tax}`);
      if (gp.buy_tax && Number(gp.buy_tax) > 0.1) flags.push(`buy_tax=${gp.buy_tax}`);
      if (flags.length) {
        findings.push({
          id: "goplus-honeypot",
          title: gp.is_honeypot === "1" ? "Potential honeypot (third-party)" : "Trading restriction indicators (third-party)",
          severity: gp.is_honeypot === "1" || gp.cannot_sell_all === "1" ? "critical" : "medium",
          description: "GoPlus Security reports indicators associated with sell restrictions or high taxes.",
          evidence: flags,
          method: "third-party",
          limitations: "Third-party simulation; RADAR did not independently simulate a sell. Results can be stale or wrong.",
          references: [{ label: "GoPlus", url: `https://gopluslabs.io/token-security/${chain.id}/${address}` }],
        });
      }
    }
  }

  return finalize(report);
}

function finalize(r: RiskReport): RiskReport {
  const breakdown = r.findings.map((f) => ({ id: f.id, points: POINTS[f.severity] }));
  const value = breakdown.reduce((s, b) => s + b.points, 0);
  r.score = {
    value,
    max: 40,
    breakdown,
    disclaimer:
      "Indicator score = sum of finding weights (low 1, medium 3, high 6, critical 10). Higher means more risk indicators were detected. A low score does not mean a token is safe.",
  };
  r.findings.sort((a, b) => POINTS[b.severity] - POINTS[a.severity]);
  return r;
}

interface GoPlusToken {
  is_honeypot?: string;
  cannot_sell_all?: string;
  transfer_pausable?: string;
  is_blacklisted?: string;
  slippage_modifiable?: string;
  buy_tax?: string;
  sell_tax?: string;
}

export async function goplusTokenSecurity(chainId: number, address: Address): Promise<GoPlusToken | null> {
  const r = await fetchJson<{ code: number; result: Record<string, GoPlusToken> }>(
    `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address}`,
    { provider: "goplus", timeoutMs: 8_000, retries: 1 },
  );
  return r.result?.[address.toLowerCase()] ?? null;
}
