import type { ClassifiedTx, DefiActivity, EvidenceRef } from "./types";

/**
 * Summarise deposits and withdrawals of receipt tokens (see classify.ts
 * receiptFlow) per receipt contract, plus probable bridge transfers.
 */
export function summarizeDefi(txs: ClassifiedTx[]): DefiActivity {
  const protocols = new Map<string, DefiActivity["protocols"][number]>();
  const bridges = new Map<string, DefiActivity["bridges"][number]>();
  let liquidityAdds = 0;
  let liquidityRemoves = 0;
  const ev = (t: ClassifiedTx, label: string): EvidenceRef => ({ hash: t.hash, timestamp: t.timestamp, label });

  for (const t of txs) {
    if (t.category === "deposit" || t.category === "withdraw") {
      const deposit = t.category === "deposit";
      const receipt = t.deltas.find((d) => (deposit ? d.amount > 0 : d.amount < 0))!.asset;
      const assets = t.deltas.filter((d) => d.asset.address !== receipt.address).map((d) => d.asset.symbol);
      const liquidity = assets.length >= 2;
      if (liquidity) deposit ? liquidityAdds++ : liquidityRemoves++;
      const p = protocols.get(receipt.address) ?? {
        contract: receipt.address,
        receipt: receipt.symbol,
        kind: liquidity ? "liquidity" : "single-asset",
        deposits: 0,
        withdrawals: 0,
        assets: [],
        firstAt: t.timestamp,
        lastAt: t.timestamp,
        evidence: [],
      };
      if (liquidity) p.kind = "liquidity";
      deposit ? p.deposits++ : p.withdrawals++;
      for (const a of assets) if (!p.assets.includes(a)) p.assets.push(a);
      p.firstAt = Math.min(p.firstAt, t.timestamp);
      p.lastAt = Math.max(p.lastAt, t.timestamp);
      p.evidence = [...p.evidence, ev(t, `${deposit ? "Deposit" : "Withdrawal"}: ${assets.join(" + ")} ${deposit ? "→" : "←"} ${receipt.symbol}`)].slice(-5);
      protocols.set(receipt.address, p);
    } else if (t.category === "bridge_out") {
      const method = t.method ?? "unknown";
      const b = bridges.get(method) ?? { method, count: 0, lastAt: t.timestamp, evidence: [] };
      b.count++;
      b.lastAt = Math.max(b.lastAt, t.timestamp);
      b.evidence = [...b.evidence, ev(t, `${method}: ${t.deltas.map((d) => `${Math.abs(d.amount).toPrecision(4)} ${d.asset.symbol}`).join(", ")}`)].slice(-5);
      bridges.set(method, b);
    }
  }
  const all = [...protocols.values()];
  return {
    deposits: all.reduce((a, p) => a + p.deposits, 0),
    withdrawals: all.reduce((a, p) => a + p.withdrawals, 0),
    liquidityAdds,
    liquidityRemoves,
    bridgeOut: [...bridges.values()].reduce((a, b) => a + b.count, 0),
    protocols: all.sort((a, b) => b.lastAt - a.lastAt),
    bridges: [...bridges.values()].sort((a, b) => b.count - a.count),
  };
}
