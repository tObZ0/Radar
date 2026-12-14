import { hexToBytes, type Prevout } from "@rune/protocol";
import { ProviderError, Throttle, getBytes, getJson, getText } from "./http";

/** Where the indexer reads Bitcoin blocks from. */
export interface BlockSource {
  readonly name: string;
  tipHeight(): Promise<number>;
  blockHash(height: number): Promise<string>;
  rawBlock(hash: string): Promise<Uint8Array>;
  /** Output script + confirmation height of an earlier transaction output (rune commitment checks). */
  prevout(txid: string, vout: number): Promise<Prevout>;
}

// ───────────────────────────── Esplora (mempool.space, blockstream.info, self-hosted electrs)

interface EsploraTx {
  vin: { prevout?: { scriptpubkey_address?: string } | null }[];
  vout: { scriptpubkey: string }[];
  status: { confirmed: boolean; block_height?: number };
}

/**
 * Esplora REST API. One request per block (`/block/:hash/raw`) plus one per
 * rune commitment check. Public instances rate-limit; use a self-hosted
 * electrs/mempool backend for sustained indexing.
 */
export class EsploraSource implements BlockSource {
  readonly name: string;
  private throttle: Throttle;
  constructor(
    private readonly baseUrl: string,
    opts: { concurrency?: number; minIntervalMs?: number } = {},
  ) {
    this.name = `esplora:${new URL(baseUrl).host}`;
    this.throttle = new Throttle(opts.concurrency ?? 4, opts.minIntervalMs ?? 60);
  }
  private url(p: string) {
    return this.baseUrl.replace(/\/$/, "") + p;
  }
  async tipHeight() {
    return this.throttle.run(async () => Number(await getText(this.url("/blocks/tip/height"), { provider: this.name })));
  }
  async blockHash(height: number) {
    return this.throttle.run(async () => (await getText(this.url(`/block-height/${height}`), { provider: this.name })).trim());
  }
  async rawBlock(hash: string) {
    return this.throttle.run(() => getBytes(this.url(`/block/${hash}/raw`), { provider: this.name, timeoutMs: 60_000 }));
  }
  async prevout(txid: string, vout: number): Promise<Prevout> {
    const tx = await this.throttle.run(() => getJson<EsploraTx>(this.url(`/tx/${txid}`), { provider: this.name }));
    const out = tx.vout[vout];
    if (!out) throw new ProviderError(this.name, "BAD_RESPONSE", `tx ${txid} has no output ${vout}`);
    return {
      scriptPubKey: hexToBytes(out.scriptpubkey),
      height: tx.status.confirmed ? (tx.status.block_height ?? null) : null,
      fundingAddress: tx.vin[0]?.prevout?.scriptpubkey_address ?? null,
    };
  }
}

// ───────────────────────────── Bitcoin Core JSON-RPC

/**
 * Bitcoin Core RPC. Requires `txindex=1` for commitment lookups. The
 * production configuration: full index from the first rune height.
 */
export class BitcoinCoreSource implements BlockSource {
  readonly name = "bitcoind";
  private id = 0;
  private headerHeights = new Map<string, number>();
  constructor(
    private readonly url: string,
    private readonly auth?: { user: string; pass: string },
  ) {}

  /** One RPC call; transient transport failures (timeouts, dropped sockets) are retried with backoff. */
  async call<T>(method: string, params: unknown[] = [], retries = 3): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.callOnce<T>(method, params);
      } catch (e) {
        const transient = e instanceof ProviderError && (e.code === "UNAVAILABLE" || e.code === "TIMEOUT");
        if (!transient || attempt >= retries) throw e;
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
  }

  private async callOnce<T>(method: string, params: unknown[]): Promise<T> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.auth) headers.authorization = "Basic " + Buffer.from(`${this.auth.user}:${this.auth.pass}`).toString("base64");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 60_000);
    let j: { result: T; error: { code: number; message: string } | null };
    try {
      // Core answers RPC errors with HTTP 500 + a JSON body, so read the body whatever the status.
      const res = await fetch(this.url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "1.0", id: ++this.id, method, params }), signal: ctrl.signal });
      if (res.status === 401 || res.status === 403) throw new ProviderError(this.name, "NOT_CONFIGURED", "RPC authentication failed");
      j = (await res.json()) as typeof j;
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      throw new ProviderError(this.name, (e as Error).name === "AbortError" ? "TIMEOUT" : "UNAVAILABLE", (e as Error).message);
    } finally {
      clearTimeout(t);
    }
    if (j.error) throw new ProviderError(this.name, j.error.code === -5 ? "NOT_FOUND" : "BAD_RESPONSE", `${method}: ${j.error.message}`);
    return j.result;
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
  async prevout(txid: string, vout: number): Promise<Prevout> {
    // verbosity 2 (Core ≥25) includes prevout data for inputs, giving the commit funder
    const tx = await this.call<{
      blockhash?: string;
      vout: { scriptPubKey: { hex: string } }[];
      vin: { prevout?: { scriptPubKey?: { address?: string } } }[];
    }>("getrawtransaction", [txid, 2]);
    const out = tx.vout[vout];
    if (!out) throw new ProviderError(this.name, "BAD_RESPONSE", `tx ${txid} has no output ${vout}`);
    let height: number | null = null;
    if (tx.blockhash) {
      height = this.headerHeights.get(tx.blockhash) ?? null;
      if (height === null) {
        height = (await this.call<{ height: number }>("getblockheader", [tx.blockhash])).height;
        this.headerHeights.set(tx.blockhash, height);
      }
    }
    return { scriptPubKey: hexToBytes(out.scriptPubKey.hex), height, fundingAddress: tx.vin[0]?.prevout?.scriptPubKey?.address ?? null };
  }
}
