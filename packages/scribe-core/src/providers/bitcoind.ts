/**
 * Bitcoin Core JSON-RPC adapter. Authoritative for blocks and transactions; Core has no
 * address index, so address lookups are not supported (use Esplora for the treasury).
 */
import { hexToBytes } from "../bitcoin/bytes";
import { parseTx } from "../bitcoin/tx";
import { httpRequest, ProviderError } from "./http";
import type { BlockSummary, ChainSource, NormalizedTx, TxStatus } from "./types";

export class BitcoinCoreSource implements ChainSource {
  readonly name = "bitcoin-core";
  readonly capabilities = { addresses: false, mempool: true, blockExtras: false, hashrate: true, broadcast: true };
  private id = 0;
  constructor(
    private url: string,
    private auth?: { user: string; pass: string },
  ) {}

  async call<T>(method: string, params: unknown[] = []): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.auth) headers.authorization = `Basic ${Buffer.from(`${this.auth.user}:${this.auth.pass}`).toString("base64")}`;
    const res = (await httpRequest(this.url, { provider: this.name, method: "POST", headers, body: JSON.stringify({ jsonrpc: "1.0", id: ++this.id, method, params }), as: "json" })) as {
      result: T;
      error: { message: string } | null;
    };
    if (res.error) throw new ProviderError(this.name, `${method}: ${res.error.message}`);
    return res.result;
  }

  tipHeight() {
    return this.call<number>("getblockcount");
  }
  blockHash(height: number) {
    return this.call<string>("getblockhash", [height]);
  }
  async rawBlock(hash: string) {
    return hexToBytes(await this.call<string>("getblock", [hash, 0]));
  }
  async blockSummary(hash: string): Promise<BlockSummary> {
    const b = await this.call<{ hash: string; height: number; time: number; nTx: number; size: number; weight: number; difficulty: number }>("getblock", [hash, 1]);
    let stats: { totalfee: number; feerate_percentiles: number[]; subsidy: number } | null = null;
    try {
      stats = await this.call("getblockstats", [hash, ["totalfee", "feerate_percentiles", "subsidy"]]);
    } catch {
      stats = null; // requires -txindex or recent block; leave unavailable
    }
    return {
      height: b.height,
      hash: b.hash,
      time: b.time,
      txCount: b.nTx,
      size: b.size,
      weight: b.weight,
      difficulty: b.difficulty,
      totalFeesSats: stats?.totalfee ?? null,
      medianFeeRate: stats?.feerate_percentiles?.[2] ?? null,
      feeRange: stats?.feerate_percentiles ?? null,
      pool: null,
      rewardSats: stats ? stats.subsidy + stats.totalfee : null,
    };
  }
  async recentBlocks(fromHeight?: number) {
    const tip = fromHeight ?? (await this.tipHeight());
    const out: BlockSummary[] = [];
    for (let h = tip; h > tip - 10 && h >= 0; h--) out.push(await this.blockSummary(await this.blockHash(h)));
    return out;
  }
  async tx(txid: string): Promise<NormalizedTx> {
    const t = await this.call<{ hex: string; blockhash?: string; blocktime?: number; confirmations?: number }>("getrawtransaction", [txid, true]);
    const p = parseTx(t.hex);
    let height: number | null = null;
    if (t.blockhash) height = (await this.call<{ height: number }>("getblockheader", [t.blockhash])).height;
    return {
      txid: p.txid,
      version: p.version,
      locktime: p.locktime,
      size: p.size,
      weight: p.weight,
      feeSats: null,
      status: { confirmed: !!t.blockhash, blockHeight: height, blockHash: t.blockhash ?? null, blockTime: t.blocktime ?? null },
      vin: p.inputs.map((i) => ({ txid: i.prevTxid, vout: i.prevVout, isCoinbase: p.isCoinbase, address: null, valueSats: null, witness: i.witness.map((w) => Buffer.from(w).toString("hex")) })),
      vout: p.outputs.map((o, n) => ({ n, address: o.address, type: o.type, valueSats: Number(o.value), scriptHex: Buffer.from(o.script).toString("hex") })),
    };
  }
  txHex(txid: string) {
    return this.call<string>("getrawtransaction", [txid, false]);
  }
  async txStatus(txid: string): Promise<TxStatus> {
    return (await this.tx(txid)).status;
  }
  private noAddr(): never {
    throw new ProviderError(this.name, "Bitcoin Core has no address index; configure an Esplora endpoint");
  }
  address(): never {
    this.noAddr();
  }
  addressTxs(): never {
    this.noAddr();
  }
  addressUtxos(): never {
    this.noAddr();
  }
  async fees() {
    const est = async (n: number) => ((await this.call<{ feerate?: number }>("estimatesmartfee", [n])).feerate ?? 0) * 1e5; // BTC/kvB → sat/vB
    const [fastest, halfHour, hour, economy] = await Promise.all([est(1), est(3), est(6), est(144)]);
    const info = await this.call<{ mempoolminfee: number }>("getmempoolinfo");
    return { fastest, halfHour, hour, economy, minimum: info.mempoolminfee * 1e5 };
  }
  async mempool() {
    const m = await this.call<{ size: number; bytes: number; total_fee: number }>("getmempoolinfo");
    return { count: m.size, vsize: m.bytes, totalFeeSats: Math.round(m.total_fee * 1e8) };
  }
  async recentMempoolTxs() {
    return [];
  }
  async difficultyAdjustment(): Promise<never> {
    throw new ProviderError(this.name, "not provided by Bitcoin Core");
  }
  async hashrate() {
    const m = await this.call<{ networkhashps: number; difficulty: number }>("getmininginfo");
    return { currentHashrate: m.networkhashps, currentDifficulty: m.difficulty };
  }
  broadcast(hex: string) {
    return this.call<string>("sendrawtransaction", [hex]);
  }
}
