import { describe, it, expect } from "vitest";
import {
  evaluatePolicy,
  mayExecute,
  DEFAULT_POLICY,
  oauthSignature,
  verifyGrounding,
  fitPost,
  xLength,
  encodeEdictRunestone,
  decipher,
  detectFeeSpike,
  planForQuestion,
  composeObservation,
  type CandidateEvent,
  type Tx,
} from "../src/index";

const DEST = "bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h";
const state = { balanceSats: 50_000_000, spentLast24hSats: 0, spentLast30dSats: 0, approvals: 0 };

describe("treasury policy engine", () => {
  const base = { action: "BTC_TRANSFER" as const, amountSats: 100_000, destination: DEST, feeRate: 5, createdByAgent: false };

  it("allows a small transfer without approval", () => {
    const r = evaluatePolicy(base, DEFAULT_POLICY, state);
    expect(r.allowed).toBe(true);
    expect(r.requiresApproval).toBe(false);
    expect(mayExecute(r)).toBe(true);
  });
  it("requires approval at the threshold and for agent proposals", () => {
    expect(evaluatePolicy({ ...base, amountSats: DEFAULT_POLICY.approvalThresholdSats }, DEFAULT_POLICY, state).requiresApproval).toBe(true);
    const agent = evaluatePolicy({ ...base, createdByAgent: true }, DEFAULT_POLICY, state);
    expect(agent.requiresApproval).toBe(true);
    expect(mayExecute(agent)).toBe(false);
    expect(mayExecute(evaluatePolicy({ ...base, createdByAgent: true }, DEFAULT_POLICY, { ...state, approvals: 1 }))).toBe(true);
  });
  it("enforces per-transaction, daily, monthly and reserve limits", () => {
    expect(evaluatePolicy({ ...base, amountSats: DEFAULT_POLICY.maxPerTxSats + 1 }, DEFAULT_POLICY, state).violations).toContain("max_per_tx");
    expect(evaluatePolicy(base, DEFAULT_POLICY, { ...state, spentLast24hSats: DEFAULT_POLICY.dailyLimitSats }).violations).toContain("daily_limit");
    expect(evaluatePolicy(base, DEFAULT_POLICY, { ...state, spentLast30dSats: DEFAULT_POLICY.monthlyLimitSats }).violations).toContain("monthly_limit");
    expect(evaluatePolicy(base, DEFAULT_POLICY, { ...state, balanceSats: DEFAULT_POLICY.minReserveSats }).violations).toContain("reserve");
  });
  it("treats an unknown balance as a violation, never as zero or as enough", () => {
    const r = evaluatePolicy(base, DEFAULT_POLICY, { ...state, balanceSats: null });
    expect(r.violations).toContain("reserve");
    expect(r.balanceAfterSats).toBeNull();
  });
  it("refuses everything under emergency pause", () => {
    const r = evaluatePolicy(base, { ...DEFAULT_POLICY, emergencyPaused: true }, state);
    expect(r.allowed).toBe(false);
    expect(r.violations).toContain("emergency_pause");
  });
  it("validates destinations and the allowlist", () => {
    expect(evaluatePolicy({ ...base, destination: "not-an-address" }, DEFAULT_POLICY, state).violations).toContain("destination_valid");
    expect(evaluatePolicy(base, { ...DEFAULT_POLICY, destinationAllowlist: ["bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh"] }, state).violations).toContain("destination_allowlisted");
  });
  it("marks actions without an execution integration as not executable", () => {
    const r = evaluatePolicy({ ...base, action: "BUYBACK" }, { ...DEFAULT_POLICY, allowedActions: ["BUYBACK"] }, { ...state, approvals: 1 });
    expect(r.allowed).toBe(true);
    expect(r.executable).toBe(false);
    expect(mayExecute(r)).toBe(false);
  });
  it("caps the fee rate", () => {
    expect(evaluatePolicy({ ...base, feeRate: DEFAULT_POLICY.maxFeeRate + 1 }, DEFAULT_POLICY, state).violations).toContain("fee_rate");
  });
});

describe("X OAuth 1.0a", () => {
  it("matches the published signing example", () => {
    const sig = oauthSignature(
      "POST",
      "https://api.twitter.com/1.1/statuses/update.json",
      {
        include_entities: "true",
        status: "Hello Ladies + Gentlemen, a signed OAuth request!",
        oauth_consumer_key: "xvz1evFS4wEEPTGEFPHBog",
        oauth_nonce: "kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg",
        oauth_signature_method: "HMAC-SHA1",
        oauth_timestamp: "1318622958",
        oauth_token: "370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb",
        oauth_version: "1.0",
      },
      "kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw",
      "LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE",
    );
    expect(sig).toBe("hCtSmYh+iHYCEqBWrE7C7hYmtUk=");
  });
});

const ev: CandidateEvent = {
  type: "LARGE_TRANSFER",
  subjectKey: "large-transfer:abc",
  score: 70,
  height: 980660,
  headline: "1,137.29 BTC moved in one transaction",
  facts: [
    { label: "Total output", value: "1,137.29 BTC" },
    { label: "Inputs / outputs", value: "2 / 2" },
  ],
  interpretation: null,
  evidence: [{ kind: "tx", txid: "85ce0a5355dc3bee0000000000000000000000000000000000000000007423d9", height: 980660 }, { kind: "block", height: 980660 }],
  data: {},
};

describe("grounding check", () => {
  it("accepts text whose numbers and ids all appear in the facts", () => {
    expect(verifyGrounding("1,137.29 BTC moved in block 980,660 (tx 85ce0a5355dc3bee).", ev)).toEqual([]);
  });
  it("rejects invented numbers and ids", () => {
    expect(verifyGrounding("About 2,500 BTC moved.", ev)).toContain("2,500");
    expect(verifyGrounding("See tx deadbeefdeadbeefcafe.", ev)).toContain("deadbeefdeadbeefcafe");
  });
  it("template observations are grounded by construction", () => {
    const o = composeObservation(ev);
    expect(verifyGrounding(o.body, ev)).toEqual([]);
    expect(xLength(o.post)).toBeLessThanOrEqual(280);
  });
});

describe("post fitting", () => {
  it("drops trailing paragraphs to fit 280 and counts links as 23", () => {
    const url = "https://example.org/" + "x".repeat(200);
    const t = fitPost(["a".repeat(200), "b".repeat(100)], url);
    expect(xLength(t)).toBeLessThanOrEqual(280);
    expect(t.endsWith(url)).toBe(true);
  });
});

describe("runestone encoding", () => {
  it("round-trips an edict runestone through the decoder", () => {
    const script = encodeEdictRunestone([{ id: { block: 840000n, tx: 3n }, amount: 12345n, output: 0 }], 1);
    const tx: Tx = { txid: "00", version: 2, inputs: [], outputs: [{ value: 0n, script, type: "op_return", address: null }, { value: 546n, script: new Uint8Array([0x51]), type: "unknown" as never, address: null }], locktime: 0, size: 0, weight: 0, vsize: 0, isCoinbase: false };
    const art = decipher(tx);
    expect(art?.kind).toBe("runestone");
    if (art?.kind !== "runestone") return;
    expect(art.edicts).toEqual([{ id: { block: 840000n, tx: 3n }, amount: 12345n, output: 0 }]);
    expect(art.pointer).toBe(1);
  });
});

describe("fee spike detector", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  it("stays silent for ordinary fees and missing baselines", () => {
    expect(detectFeeSpike(10, 8, now)).toBeNull();
    expect(detectFeeSpike(200, null, now)).toBeNull();
  });
  it("fires on a large multiple of the trailing median, with a stable key", () => {
    const a = detectFeeSpike(120, 10, now)!;
    const b = detectFeeSpike(150, 10, new Date(now.getTime() + 3600_000))!;
    expect(a.type).toBe("FEE_SPIKE");
    expect(a.subjectKey).toBe(b.subjectKey); // one event per 6-hour bucket
  });
});

describe("chat fallback planner", () => {
  it("routes identifiers to the matching tool", () => {
    expect(planForQuestion("what is in " + "a".repeat(64))[0]!.tool).toBe("get_transaction");
    expect(planForQuestion("show " + "b".repeat(64) + "i0")[0]!.tool).toBe("get_inscription");
    expect(planForQuestion("tell me about rune 840000:3")[0]).toEqual({ tool: "get_rune", input: { query: "840000:3" } });
    expect(planForQuestion("what happened in block 840000")[0]!.tool).toBe("get_block");
    expect(planForQuestion("current fees?")[0]!.tool).toBe("network_status");
  });
});
