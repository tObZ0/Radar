/**
 * Esplora-compatible REST adapter. Works with mempool.space (default), a self-hosted
 * mempool/electrs instance, or Blockstream's Esplora (block extras/hashrate are mempool-only).
 */
import { getBytes, getJson, getText, httpRequest, ProviderError } from "./http";
import type { AddressSummary, AddressTx, BlockSummary, ChainSource, DifficultyAdjustment, FeeEstimates, Hashrate, MempoolInfo, NormalizedTx, TxStatus } from "./types";

type ETx = {
  txid: string;
  version: number;
  locktime: number;
  size: number;
  weight: number;
  fee?: number;
  status: { confirmed: boolean; block_height?: number; block_hash?: string; block_time?: number };
  vin: { txid: string; vout: number; is_coinbase: boolean; witness?: string[]; prevout?: { scriptpubkey_address?: string; value: number } | null }[];
  vout: { scriptpubkey: string; scriptpubkey_type: string; scriptpubkey_address?: string; value: number }[];
};
type EBlock = {
  id: string;
  height: number;
  timestamp: number;
  tx_count: number;
  size: number;
  weight: number;
  difficulty?: number;
  extras?: { totalFees?: number; medianFee?: number; feeRange?: number[]; reward?: number; pool?: { name?: string } };
};

const status = (s: ETx["status"]): TxStatus => ({ confirmed: s.confirmed, blockHeight: s.block_height ?? null, blockHash: s.block_hash ?? null, blockTime: s.block_time ?? null });

export class EsploraSource implements ChainSource {
  readonly name: string;
  readonly capabilities;
  constructor(
    readonly baseUrl = "https://mempool.space/api",
    opts: { name?: string; mempoolExtras?: boolean } = {},
  ) {
    this.name = opts.name ?? new URL(baseUrl).host;
    const extras = opts.mempoolExtras ?? /mempool/.test(baseUrl);
    this.capabilities = { addresses: true, mempool: true, blockExtras: extras, hashrate: extras, broadcast: true };
  }

  private o = () => ({ provider: this.name });
  private u = (p: string) => `${this.baseUrl.replace(/\/$/, "")}${p}`;

  async tipHeight() {
    return Number(await getText(this.u("/blocks/tip/height"), this.o()));
  }
  async blockHash(height: number) {
    return (await getText(this.u(`/block-height/${height}`), this.o())).trim();
  }
  blockTxids(hash: string) {
    return getJson<string[]>(this.u(`/block/${hash}/txids`), this.o());
  }
  async blockTxid(hash: string, index: number) {
    return (await getText(this.u(`/block/${hash}/txid/${index}`), this.o())).trim();
  }
  rawBlock(hash: string) {
    return getBytes(this.u(`/block/${hash}/raw`), { ...this.o(), timeoutMs: 60_000 });
  }
  private sum(b: EBlock): BlockSummary {
    return {
      height: b.height,
      hash: b.id,
      time: b.timestamp,
      txCount: b.tx_count,
      size: b.size,
      weight: b.weight,
      difficulty: b.difficulty ?? null,
      totalFeesSats: b.extras?.totalFees ?? null,
      medianFeeRate: b.extras?.medianFee ?? null,
      feeRange: b.extras?.feeRange ?? null,
      pool: b.extras?.pool?.name ?? null,
      rewardSats: b.extras?.reward ?? null,
    };
  }
  async blockSummary(hash: string) {
    const path = this.capabilities.blockExtras ? `/v1/block/${hash}` : `/block/${hash}`;
    return this.sum(await getJson<EBlock>(this.u(path), this.o()));
  }
  async recentBlocks(fromHeight?: number) {
    const base = this.capabilities.blockExtras ? "/v1/blocks" : "/blocks";
    const list = await getJson<EBlock[]>(this.u(fromHeight === undefined ? base : `${base}/${fromHeight}`), this.o());
    return list.map((b) => this.sum(b));
  }
  async tx(txid: string): Promise<NormalizedTx> {
    const t = await getJson<ETx>(this.u(`/tx/${txid}`), this.o());
    return {
      txid: t.txid,
      version: t.version,
      locktime: t.locktime,
      size: t.size,
      weight: t.weight,
      feeSats: t.fee ?? null,
      status: status(t.status),
      vin: t.vin.map((v) => ({ txid: v.txid, vout: v.vout, isCoinbase: v.is_coinbase, address: v.prevout?.scriptpubkey_address ?? null, valueSats: v.prevout?.value ?? null, witness: v.witness ?? [] })),
      vout: t.vout.map((v, n) => ({ n, address: v.scriptpubkey_address ?? null, type: v.scriptpubkey_type, valueSats: v.value, scriptHex: v.scriptpubkey })),
    };
  }
  txHex(txid: string) {
    return getText(this.u(`/tx/${txid}/hex`), this.o());
  }
  async txStatus(txid: string) {
    return status(await getJson<ETx["status"]>(this.u(`/tx/${txid}/status`), this.o()));
  }
  async address(addr: string): Promise<AddressSummary> {
    const a = await getJson<{ address: string; chain_stats: { funded_txo_sum: number; spent_txo_sum: number; tx_count: number }; mempool_stats: { funded_txo_sum: number; spent_txo_sum: number } }>(
      this.u(`/address/${addr}`),
      this.o(),
    );
    const funded = a.chain_stats.funded_txo_sum;
    const spent = a.chain_stats.spent_txo_sum;
    return { address: a.address, fundedSats: funded, spentSats: spent, balanceSats: funded - spent, txCount: a.chain_stats.tx_count, mempoolBalanceDeltaSats: a.mempool_stats.funded_txo_sum - a.mempool_stats.spent_txo_sum };
  }
  async addressTxs(addr: string): Promise<AddressTx[]> {
    const txs = await getJson<ETx[]>(this.u(`/address/${addr}/txs`), this.o());
    return txs.map((t) => {
      const inSum = t.vin.filter((v) => v.prevout?.scriptpubkey_address === addr).reduce((a, v) => a + (v.prevout?.value ?? 0), 0);
      const outSum = t.vout.filter((v) => v.scriptpubkey_address === addr).reduce((a, v) => a + v.value, 0);
      return { txid: t.txid, status: status(t.status), deltaSats: outSum - inSum, feeSats: t.fee ?? null };
    });
  }
  async addressUtxos(addr: string) {
    const u = await getJson<{ txid: string; vout: number; value: number; status: { confirmed: boolean } }[]>(this.u(`/address/${addr}/utxo`), this.o());
    return u.map((x) => ({ txid: x.txid, vout: x.vout, valueSats: x.value, confirmed: x.status.confirmed }));
  }
  async fees(): Promise<FeeEstimates> {
    if (this.capabilities.blockExtras) {
      const f = await getJson<{ fastestFee: number; halfHourFee: number; hourFee: number; economyFee: number; minimumFee: number }>(this.u("/v1/fees/recommended"), this.o());
      return { fastest: f.fastestFee, halfHour: f.halfHourFee, hour: f.hourFee, economy: f.economyFee, minimum: f.minimumFee };
    }
    const f = await getJson<Record<string, number>>(this.u("/fee-estimates"), this.o());
    return { fastest: f["1"] ?? 0, halfHour: f["3"] ?? 0, hour: f["6"] ?? 0, economy: f["144"] ?? 0, minimum: f["1008"] ?? 0 };
  }
  async mempool(): Promise<MempoolInfo> {
    const m = await getJson<{ count: number; vsize: number; total_fee?: number }>(this.u("/mempool"), this.o());
    return { count: m.count, vsize: m.vsize, totalFeeSats: m.total_fee ?? null };
  }
  async recentMempoolTxs() {
    const r = await getJson<{ txid: string; fee: number; vsize: number; value: number }[]>(this.u("/mempool/recent"), this.o());
    return r.map((x) => ({ txid: x.txid, feeSats: x.fee, vsize: x.vsize, valueSats: x.value }));
  }
  async difficultyAdjustment(): Promise<DifficultyAdjustment> {
    if (!this.capabilities.blockExtras) throw new ProviderError(this.name, "difficulty adjustment endpoint not supported");
    const d = await getJson<DifficultyAdjustment>(this.u("/v1/difficulty-adjustment"), this.o());
    return { progressPercent: d.progressPercent, difficultyChange: d.difficultyChange, remainingBlocks: d.remainingBlocks, estimatedRetargetDate: d.estimatedRetargetDate, nextRetargetHeight: d.nextRetargetHeight, previousRetarget: d.previousRetarget ?? null };
  }
  async hashrate(): Promise<Hashrate> {
    if (!this.capabilities.hashrate) throw new ProviderError(this.name, "hashrate endpoint not supported");
    const h = await getJson<{ currentHashrate: number; currentDifficulty: number }>(this.u("/v1/mining/hashrate/3d"), this.o());
    return { currentHashrate: h.currentHashrate, currentDifficulty: h.currentDifficulty };
  }
  async broadcast(hex: string) {
    return (await httpRequest(this.u("/tx"), { ...this.o(), method: "POST", body: hex, as: "text", retries: 0, headers: { "content-type": "text/plain" } })) as string;
  }
}
