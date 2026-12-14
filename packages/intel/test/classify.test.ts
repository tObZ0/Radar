import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { classifyWallet, RULES, type DeltaEvent, type RuneFacts, type WalletInput } from "../src/classify";
import { concentration, distributionBuckets, ratio, spike } from "../src/stats";
import { checkWebhookUrl, isPrivateIp, signPayload } from "../src/webhook";

const TIP = 900_000;
const rune = (o: Partial<RuneFacts> = {}): RuneFacts => ({ id: "850000:1", spacedName: "TEST•RUNE", block: 850_000, circulating: 1_000_000n, holders: 500, complete: true, ...o });
let n = 0;
const ev = (height: number, delta: bigint, runeId = "850000:1"): DeltaEvent => ({ txid: (++n).toString(16).padStart(64, "0"), runeId, height, delta });
function input(o: Partial<WalletInput> & { rune?: RuneFacts }): WalletInput {
  const r = o.rune ?? rune();
  return { address: "bc1qtest", events: [], positions: [], runes: new Map([[r.id, r]]), tip: TIP, indexStart: 840_000, ...o };
}
const labels = (w: WalletInput) => classifyWallet(w).labels.map((l) => l.label);

describe("classifyWallet", () => {
  it("returns nothing for an empty wallet", () => {
    const r = classifyWallet(input({}));
    expect(r.labels).toEqual([]);
    expect(r.metrics.txCount).toBe(0);
  });

  it("labels a whale by supply share in a rune with a real holder base", () => {
    const w = input({ events: [ev(TIP - 10_000, 50_000n)], positions: [{ runeId: "850000:1", balance: 50_000n, rank: 3, receiveRank: 900 }] });
    const whale = classifyWallet(w).labels.find((l) => l.label === "WHALE");
    expect(whale).toBeDefined();
    expect(whale!.evidence[0]!.text).toContain("5.00%");
    expect(whale!.score).toBeGreaterThanOrEqual(40);
  });

  it("does not call the sole holder of a tiny rune a whale", () => {
    const r = rune({ holders: RULES.whaleShareMinHolders - 1 });
    const w = input({ rune: r, events: [ev(TIP - 10_000, 1_000_000n)], positions: [{ runeId: r.id, balance: 1_000_000n, rank: 1, receiveRank: 1 }] });
    expect(labels(w)).not.toContain("WHALE");
  });

  it("labels an early buyer and cites the receiving transaction", () => {
    const first = ev(850_010, 100n);
    const w = input({ events: [first], positions: [{ runeId: "850000:1", balance: 100n, rank: 400, receiveRank: 400 }] });
    const early = classifyWallet(w).labels.find((l) => l.label === "EARLY_BUYER");
    expect(early?.evidence[0]?.txid).toBe(first.txid);
  });

  it("reports early-buyer as unevaluable when the rune predates the index", () => {
    const r = rune({ complete: false });
    const w = input({ rune: r, events: [ev(TIP - 100, 5n)], positions: [{ runeId: r.id, balance: 5n, rank: 400, receiveRank: null }] });
    const res = classifyWallet(w);
    expect(res.labels.map((l) => l.label)).not.toContain("EARLY_BUYER");
    expect(res.unevaluable.map((u) => u.label)).toContain("EARLY_BUYER");
  });

  it("separates accumulators from distributors", () => {
    const acc = input({ events: [ev(TIP - 9000, 100n), ev(TIP - 100, 50n), ev(TIP - 90, 50n), ev(TIP - 80, 50n)], positions: [{ runeId: "850000:1", balance: 250n, rank: 300, receiveRank: 999 }] });
    expect(labels(acc)).toContain("ACCUMULATOR");
    expect(labels(acc)).not.toContain("DISTRIBUTOR");
    const dist = input({ events: [ev(TIP - 9000, 1000n), ev(TIP - 100, -300n), ev(TIP - 90, -300n)], positions: [{ runeId: "850000:1", balance: 400n, rank: 300, receiveRank: 999 }] });
    expect(labels(dist)).toContain("DISTRIBUTOR");
    expect(labels(dist)).not.toContain("ACCUMULATOR");
  });

  it("requires both directions for an active trader", () => {
    const onlyIn = Array.from({ length: 12 }, (_, i) => ev(TIP - i, 1n));
    expect(labels(input({ events: onlyIn }))).not.toContain("ACTIVE_TRADER");
    const both = Array.from({ length: 12 }, (_, i) => ev(TIP - i, i % 2 ? 1n : -1n));
    expect(labels(input({ events: both }))).toContain("ACTIVE_TRADER");
  });

  it("labels long-term holders only after the holding period", () => {
    const held = input({ events: [ev(TIP - RULES.longTermBlocks - 5, 10n)], positions: [{ runeId: "850000:1", balance: 10n, rank: 200, receiveRank: 999 }] });
    expect(labels(held)).toContain("LONG_TERM_HOLDER");
    const recent = input({ events: [ev(TIP - 100, 10n)], positions: [{ runeId: "850000:1", balance: 10n, rank: 200, receiveRank: 999 }] });
    expect(labels(recent)).not.toContain("LONG_TERM_HOLDER");
  });

  it("only calls a wallet new when prior coverage shows no activity", () => {
    expect(labels(input({ events: [ev(TIP - 10, 1n)] }))).toContain("NEW_PARTICIPANT");
    const shallow = classifyWallet(input({ events: [ev(TIP - 10, 1n)], indexStart: TIP - 500 }));
    expect(shallow.labels.map((l) => l.label)).not.toContain("NEW_PARTICIPANT");
    expect(shallow.unevaluable.map((u) => u.label)).toContain("NEW_PARTICIPANT");
  });
});

describe("stats", () => {
  it("ratio handles zero denominators", () => {
    expect(ratio(1n, 0n)).toBe(0);
    expect(ratio(1n, 4n)).toBe(0.25);
  });
  it("concentration of equal balances has zero gini", () => {
    const c = concentration([10n, 10n, 10n, 10n]);
    expect(c.holders).toBe(4);
    expect(c.gini).toBeCloseTo(0, 6);
    expect(c.hhi).toBeCloseTo(0.25, 6);
  });
  it("concentration ignores zero balances and ranks the top holder", () => {
    const c = concentration([0n, 90n, 10n]);
    expect(c.holders).toBe(2);
    expect(c.top1Share).toBeCloseTo(0.9, 6);
  });
  it("spike needs a baseline and reports the multiple", () => {
    expect(spike([1, 2])).toBeNull();
    const s = spike([2, 2, 2, 10])!;
    expect(s.multiple).toBe(5);
    expect(s.z).toBe(Infinity);
  });
  it("distribution buckets sum to the holder count", () => {
    const b = distributionBuckets([500n, 50n, 5n, 1n, 0n], 1000n);
    expect(b.reduce((s, x) => s + x.holders, 0)).toBe(4);
    expect(b[0]!.holders).toBe(1);
  });
});

describe("webhooks", () => {
  it("flags private and reserved addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.20.1.1", "192.168.1.1", "100.64.0.1", "::1", "fd00::1"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it("rejects unsafe webhook URLs without network access", async () => {
    await expect(checkWebhookUrl("not a url")).rejects.toThrow(/valid URL/);
    await expect(checkWebhookUrl("http://8.8.8.8/hook")).rejects.toThrow(/https/);
    await expect(checkWebhookUrl("https://user:pw@8.8.8.8/hook")).rejects.toThrow(/credentials/);
    await expect(checkWebhookUrl("https://169.254.169.254/latest")).rejects.toThrow(/private/);
    await expect(checkWebhookUrl("https://8.8.8.8/hook")).resolves.toBeInstanceOf(URL);
  });
  it("signs payloads with a verifiable HMAC", () => {
    const sig = signPayload("s3cret", '{"a":1}', 1700000000);
    const expected = createHmac("sha256", "s3cret").update('1700000000.{"a":1}').digest("hex");
    expect(sig).toBe(`t=1700000000,v1=${expected}`);
  });
});
