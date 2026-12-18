/**
 * Treasury execution service. It trusts nothing it is sent: for every request it re-reads the
 * proposal and its approvals from the database, re-reads the live balance and UTXOs from the
 * chain, re-evaluates the policy, and only then builds (and, for /execute, signs) a transaction.
 */
import { evaluatePolicy, mayExecute, verifySignerSignature, firstIndexer, type ChainSource, type EsploraSource, type ProtocolIndexer, type TreasuryAction, type TreasuryPolicy } from "@scribe/core";
import { audit, treasuryPolicyRow, Prisma, type PrismaClient, type TreasuryProposal } from "@scribe/db";
import { buildTransaction, type BuildRequest, type BuiltTx } from "./build";
import type { TreasuryKey } from "./wallet";

export type SignerDeps = {
  db: PrismaClient;
  esplora: EsploraSource;
  broadcaster: ChainSource;
  indexers: ProtocolIndexer[];
  key: TreasuryKey | null;
  secret: string;
  broadcast: boolean; // false = sign but do not broadcast (dry run)
};

export class SignerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function policyFromRow(r: Awaited<ReturnType<typeof treasuryPolicyRow>>): TreasuryPolicy {
  return {
    maxPerTxSats: Number(r.maxPerTxSats),
    dailyLimitSats: Number(r.dailyLimitSats),
    monthlyLimitSats: Number(r.monthlyLimitSats),
    minReserveSats: Number(r.minReserveSats),
    approvalThresholdSats: Number(r.approvalThresholdSats),
    requiredApprovals: r.requiredApprovals,
    allowedActions: r.allowedActions as TreasuryAction[],
    alwaysApprove: r.alwaysApprove as TreasuryAction[],
    maxFeeRate: r.maxFeeRate,
    emergencyPaused: r.emergencyPaused,
    destinationAllowlist: r.destinationAllowlist,
  };
}

/** Outflow in a window: executed or in-flight proposals (amount + recorded fee estimate). */
export async function spentSince(db: PrismaClient, since: Date, excludeId?: string): Promise<number> {
  const rows = await db.treasuryProposal.findMany({ where: { status: { in: ["EXECUTED", "EXECUTING"] }, executedAt: { gte: since }, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { amountSats: true, simulation: true } });
  return rows.reduce((a, r) => a + Number(r.amountSats) + Number((r.simulation as { feeSats?: number } | null)?.feeSats ?? 0), 0);
}

export class SignerService {
  constructor(private d: SignerDeps) {}

  authorize(timestamp: string | undefined, signature: string | undefined, body: string) {
    if (!verifySignerSignature(this.d.secret, timestamp, signature, body)) throw new SignerError(401, "invalid or expired request signature");
  }

  health() {
    return { ok: true, enabled: !!this.d.key, address: this.d.key?.address ?? null, network: this.d.key?.network ?? null, addressType: this.d.key?.type ?? null, broadcast: this.d.broadcast };
  }

  private async load(id: string) {
    const p = await this.d.db.treasuryProposal.findUnique({ where: { id }, include: { approvals: true } });
    if (!p) throw new SignerError(404, "proposal not found");
    return p;
  }

  private async evaluate(p: TreasuryProposal & { approvals: { adminId: string; decision: string }[] }) {
    if (!this.d.key) throw new SignerError(503, "signing key not configured");
    const policy = policyFromRow(await treasuryPolicyRow(this.d.db));
    const balance = await this.d.esplora.address(this.d.key.address);
    const now = Date.now();
    const approvals = new Set(p.approvals.filter((a) => a.decision === "APPROVE").map((a) => a.adminId)).size;
    const result = evaluatePolicy(
      { action: p.action as TreasuryAction, amountSats: Number(p.amountSats), destination: p.destination, feeRate: p.feeRate, createdByAgent: p.createdBy === "agent" },
      policy,
      { balanceSats: balance.balanceSats, spentLast24hSats: await spentSince(this.d.db, new Date(now - 86400_000), p.id), spentLast30dSats: await spentSince(this.d.db, new Date(now - 30 * 86400_000), p.id), approvals },
    );
    return { result, policy };
  }

  private async request(p: TreasuryProposal): Promise<BuildRequest> {
    if (p.action === "BTC_TRANSFER" || p.action === "HOLDER_REWARD") return { kind: "transfer", destination: p.destination!, amountSats: Number(p.amountSats), feeRate: p.feeRate };
    if (p.action === "RUNE_BURN") {
      const params = p.params as { runeId?: string; amount?: string; utxo?: string };
      if (!params.runeId || !params.amount || !params.utxo) throw new SignerError(400, "rune burn requires params.runeId, params.amount and params.utxo (txid:vout)");
      const [txid, vout] = params.utxo.split(":");
      const utxos = await this.d.esplora.addressUtxos(this.d.key!.address);
      const u = utxos.find((x) => x.txid === txid && x.vout === Number(vout));
      if (!u || !u.confirmed) throw new SignerError(400, "rune UTXO is not a confirmed treasury output");
      // Holdings must be confirmed by a protocol indexer before anything is burned.
      const held = await firstIndexer(this.d.indexers, (i) => i.addressRunes(this.d.key!.address));
      if (!held.ok) throw new SignerError(409, `cannot verify rune holdings: ${held.reason}`);
      const h = held.value.find((r) => r.runeId === params.runeId);
      if (!h || BigInt(h.amount) < BigInt(params.amount)) throw new SignerError(409, `treasury holds ${h?.amount ?? 0} of ${params.runeId} per ${held.source}; requested ${params.amount}`);
      return { kind: "rune_burn", runeId: params.runeId, amount: BigInt(params.amount), runeUtxo: { txid: u.txid, vout: u.vout, valueSats: u.valueSats }, feeRate: p.feeRate };
    }
    throw new SignerError(501, `${p.action} has no execution integration`);
  }

  /** Build the exact transaction execution would sign, without signing. */
  async simulate(id: string): Promise<{ policy: unknown; tx: BuiltTx | null; error?: string }> {
    const p = await this.load(id);
    const { result } = await this.evaluate(p);
    let tx: BuiltTx | null = null;
    let error: string | undefined;
    try {
      const utxos = await this.d.esplora.addressUtxos(this.d.key!.address);
      tx = buildTransaction(this.d.key!, utxos, await this.request(p), false);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    await this.d.db.treasuryProposal.update({ where: { id }, data: { policyResult: result as unknown as Prisma.InputJsonValue, simulation: (tx ?? { error }) as unknown as Prisma.InputJsonValue } });
    return { policy: result, tx, error };
  }

  async execute(id: string, actor: string): Promise<{ txid: string; broadcast: boolean; hex: string }> {
    // Atomic claim: only an APPROVED proposal moves to EXECUTING, exactly once.
    const claimed = await this.d.db.treasuryProposal.updateMany({ where: { id, status: "APPROVED" }, data: { status: "EXECUTING", executedAt: new Date() } });
    if (claimed.count === 0) throw new SignerError(409, "proposal is not in APPROVED state");
    const p = await this.load(id);
    try {
      const { result } = await this.evaluate(p);
      if (!mayExecute(result)) throw new SignerError(403, `policy refused: ${[...result.violations, ...(result.approved ? [] : ["approval"]), ...(result.executable ? [] : ["not_executable"])].join(", ")}`);
      const utxos = await this.d.esplora.addressUtxos(this.d.key!.address);
      const built = buildTransaction(this.d.key!, utxos, await this.request(p), true);
      if (built.feeSats > result.estimatedFeeSats * 3) throw new SignerError(403, `fee ${built.feeSats} exceeds 3× policy estimate`);
      let txid = built.txid!;
      if (this.d.broadcast) txid = await this.d.broadcaster.broadcast(built.hex!);
      await this.d.db.treasuryProposal.update({
        where: { id },
        data: {
          status: this.d.broadcast ? "EXECUTED" : "APPROVED",
          executedTxid: this.d.broadcast ? txid : null,
          executedAt: this.d.broadcast ? new Date() : null,
          policyResult: result as unknown as Prisma.InputJsonValue,
          simulation: { ...built, hex: undefined, dryRun: !this.d.broadcast } as unknown as Prisma.InputJsonValue,
          error: this.d.broadcast ? null : "dry run: signed but not broadcast (SIGNER_BROADCAST is not enabled)",
        },
      });
      await audit(this.d.db, actor, this.d.broadcast ? "treasury.execute" : "treasury.execute_dry_run", id, { txid, feeSats: built.feeSats, action: p.action, amountSats: Number(p.amountSats) });
      return { txid, broadcast: this.d.broadcast, hex: built.hex! };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.d.db.treasuryProposal.update({ where: { id }, data: { status: "FAILED", error: msg.slice(0, 1000) } });
      await audit(this.d.db, actor, "treasury.execute_failed", id, { error: msg });
      throw e;
    }
  }
}
