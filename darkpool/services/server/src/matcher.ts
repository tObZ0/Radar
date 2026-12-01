/**
 * Sealed Matcher (S1: operator-isolated process).
 *
 * The only component that holds the HPKE private key. It decrypts envelopes, validates orders
 * against the chain, runs per-market batch auctions with @darkpool/matching, signs batches for
 * the relayer and emits status updates encrypted to each user's view key.
 *
 * At rest, the matcher's working book is AES-256-GCM encrypted with a key derived from the matcher seed,
 * so the shared database never holds order plaintext.
 */
import { keccak256, encodePacked, type Address, type Hex, type PublicClient, type PrivateKeyAccount, BaseError } from "viem";
import { aesDecrypt, aesEncrypt, deriveSubkey, fromB64, toB64, type RawKeyPair } from "@darkpool/crypto";
import {
  batchTypedData, cancelTypedData, openEnvelope, orderHash as hashOrder, orderToWire, orderFromWire, orderTypedData, sealStatus,
  ZERO_ADDRESS, type Order, type OrderEnvelope, type OrderState, type OrderStatus,
} from "@darkpool/sdk";
import { runBatch, type EngineOrder } from "@darkpool/matching";
import type { Db } from "./db";
import type { BaseConfig } from "./config";
import { Reader } from "./chain";
import { jsonBig, log } from "./log";

const L = log("matcher");

export interface MatcherOptions {
  seed: Uint8Array; // 32 bytes, derives HPKE key + state key
  hpke: RawKeyPair;
  signer: PrivateKeyAccount;
  batchMs: number;
  maxOrderLifetimeSec: number;
  maxOpenPerMaker: number;
  minBase: bigint; // anti-dust minimum, base atoms
  minQuote: bigint; // anti-dust minimum, quote atoms
}

interface Entry {
  handle: string;
  order: Order;
  orderHash: Hex;
  signature: Hex;
  viewKey: string; // hex
  receivedAt: number;
  state: OrderState;
  reason?: string;
  sold: bigint;
  bought: bigint;
  received: bigint;
  lastFillAt: number;
  lastBatchId?: bigint;
  lastTxHash?: Hex;
  lastPriceX18?: bigint;
  seq: number;
  receiptSig: Hex;
  penaltyUntil?: number;
}

const TERMINAL: OrderState[] = ["rejected", "filled", "expired", "cancelled"];

export class Matcher {
  private book = new Map<string, Entry>();
  private stateKey: Uint8Array;
  private reader: Reader;
  private pending: { marketId: Hex; batchId: bigint; fills: { handle: string; sellFilled: bigint; buyFilled: bigint; fee: bigint }[]; priceX18: bigint } | null = null;
  private feeBps = 0;

  constructor(private db: Db, private client: PublicClient, private cfg: BaseConfig, private opt: MatcherOptions) {
    this.stateKey = deriveSubkey(opt.seed, "DARKPOOL/matcher/v1", "state");
    this.reader = new Reader(client, cfg);
  }

  get market() {
    return { base: this.cfg.deployment.whype, quote: this.cfg.deployment.usdc, id: this.cfg.deployment.marketWhypeUsdc };
  }

  /** Refuse to run if the on-chain registry does not point at this matcher's keys. */
  async checkRegistry(): Promise<{ ok: boolean; mode: string; detail?: string }> {
    const m = await this.reader.matcher();
    const encHex = `0x${Buffer.from(this.opt.hpke.publicKey).toString("hex")}`;
    if (m.signer.toLowerCase() !== this.opt.signer.address.toLowerCase()) return { ok: false, mode: m.modeName, detail: `registry signer ${m.signer} != ${this.opt.signer.address}` };
    if (m.encryptionKey.toLowerCase() !== encHex.toLowerCase()) return { ok: false, mode: m.modeName, detail: "registry encryption key does not match this matcher" };
    return { ok: true, mode: m.modeName };
  }

  // ───────────────────────── persistence (encrypted at rest) ─────────────────────────

  async load() {
    const { rows } = await this.db.query<{ handle: string; blob: string }>("SELECT handle, blob FROM matcher_state");
    for (const r of rows) {
      try {
        const pt = await aesDecrypt(this.stateKey, fromB64(r.blob), new TextEncoder().encode(r.handle));
        const e = JSON.parse(new TextDecoder().decode(pt));
        this.book.set(r.handle, {
          ...e, order: orderFromWire(e.order), sold: BigInt(e.sold), bought: BigInt(e.bought ?? 0), received: BigInt(e.received),
          lastBatchId: e.lastBatchId ? BigInt(e.lastBatchId) : undefined, lastPriceX18: e.lastPriceX18 ? BigInt(e.lastPriceX18) : undefined,
        });
      } catch {
        L.warn("could not decrypt state row (different matcher key?)", { handle: r.handle });
      }
    }
    L.info("state loaded", { orders: this.book.size });
  }

  private async persist(e: Entry) {
    const pt = new TextEncoder().encode(jsonBig({ ...e, order: orderToWire(e.order) }));
    const blob = toB64(await aesEncrypt(this.stateKey, pt, new TextEncoder().encode(e.handle)));
    await this.db.query(
      "INSERT INTO matcher_state(handle, blob, updated_at) VALUES ($1,$2,now()) ON CONFLICT (handle) DO UPDATE SET blob=$2, updated_at=now()",
      [e.handle, blob],
    );
  }

  private async emit(e: Entry) {
    e.seq += 1;
    const status: OrderStatus = {
      v: 1, handle: e.handle, orderHash: e.orderHash, state: e.state, reason: e.reason?.slice(0, 160),
      sold: e.sold.toString(), received: e.received.toString(),
      lastBatchId: e.lastBatchId?.toString(), lastTxHash: e.lastTxHash, lastPriceX18: e.lastPriceX18?.toString(),
      updatedAt: Date.now(), receipt: { receivedAt: e.receivedAt, signature: e.receiptSig },
    };
    const viewKey = Buffer.from(e.viewKey.slice(2), "hex");
    const s = await sealStatus(new Uint8Array(viewKey), status, e.seq, this.cfg.deployment.chainId, this.cfg.deployment.settlement);
    await this.db.query("INSERT INTO statuses(handle, seq, enc, ct) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [s.handle, s.seq, s.enc, s.ct]);
    await this.persist(e);
  }

  private async reject(handle: string, reason: string, viewKey?: string, order?: Order, signature?: Hex) {
    if (!viewKey) return; // undecryptable envelope: no way (and no need) to answer
    const e: Entry = {
      handle, order: order ?? emptyOrder(), orderHash: order ? hashOrder(order) : (`0x${"0".repeat(64)}` as Hex), signature: signature ?? "0x",
      viewKey, receivedAt: Date.now(), state: "rejected", reason, sold: 0n, bought: 0n, received: 0n, lastFillAt: 0, seq: 0, receiptSig: "0x",
    };
    this.book.set(handle, e);
    await this.emit(e);
  }

  // ───────────────────────── ingest ─────────────────────────

  async ingest() {
    const cur = await this.db.query<{ last_envelope_id: string }>("SELECT last_envelope_id FROM matcher_cursor WHERE id=1");
    const last = cur.rows[0] ? BigInt(cur.rows[0].last_envelope_id) : 0n;
    const { rows } = await this.db.query<{ id: string; handle: string; enc: string; ct: string }>(
      "SELECT id, handle, enc, ct FROM envelopes WHERE id > $1 ORDER BY id LIMIT 500", [last.toString()],
    );
    for (const r of rows) {
      await this.ingestOne({ v: 1, handle: r.handle, enc: r.enc, ct: r.ct }).catch((err) => L.error("ingest failed", { handle: r.handle, err: String(err) }));
      await this.db.query(
        "INSERT INTO matcher_cursor(id, last_envelope_id) VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET last_envelope_id=$1", [r.id],
      );
    }
    return rows.length;
  }

  private async ingestOne(env: OrderEnvelope) {
    if (this.book.has(env.handle)) return;
    const { chainId, settlement } = this.cfg.deployment;
    let opened;
    try {
      opened = await openEnvelope(this.opt.hpke, env, chainId, settlement);
    } catch {
      L.warn("undecryptable envelope dropped", { handle: env.handle });
      return;
    }

    if (opened.kind === "cancel") {
      const c = opened.plaintext;
      const target = [...this.book.values()].find((e) => e.orderHash.toLowerCase() === c.orderHash.toLowerCase() && !TERMINAL.includes(e.state));
      if (!target || target.order.maker.toLowerCase() !== c.maker.toLowerCase()) return;
      const ok = await this.client
        .verifyTypedData({ address: c.maker, signature: c.signature, ...cancelTypedData(c.orderHash, chainId, settlement) } as never)
        .catch(() => false);
      if (!ok) return;
      target.state = "cancelled";
      target.reason = "cancelled off-chain by maker (cancel on-chain for a trustless guarantee)";
      await this.emit(target);
      return;
    }

    const { order, plaintext, viewKey } = opened;
    const vk = `0x${Buffer.from(viewKey).toString("hex")}`;
    const h = hashOrder(order);
    const now = Math.floor(Date.now() / 1000);
    const m = this.market;
    const isAsk = eq(order.sellToken, m.base) && eq(order.buyToken, m.quote);
    const isBid = eq(order.sellToken, m.quote) && eq(order.buyToken, m.base);

    const fail = (reason: string) => this.reject(env.handle, reason, vk, order, plaintext.signature);
    if (!isAsk && !isBid) return fail("unsupported market");
    if (order.counterparty !== ZERO_ADDRESS && !eq(order.counterparty, ZERO_ADDRESS)) return fail("OTC orders settle directly between counterparties, not via the matcher");
    if (order.expiry <= BigInt(now)) return fail("expired on arrival");
    if (order.expiry > BigInt(now + this.opt.maxOrderLifetimeSec)) return fail(`expiry too far (max ${this.opt.maxOrderLifetimeSec}s)`);
    if (isAsk && order.sellAmount < this.opt.minBase) return fail("below minimum order size");
    if (isBid && order.sellAmount < this.opt.minQuote) return fail("below minimum order size");
    if ([...this.book.values()].some((e) => e.orderHash === h && !TERMINAL.includes(e.state))) return fail("duplicate order");
    const open = [...this.book.values()].filter((e) => eq(e.order.maker, order.maker) && !TERMINAL.includes(e.state)).length;
    if (open >= this.opt.maxOpenPerMaker) return fail("too many open orders");

    const sigOk = await this.client
      .verifyTypedData({ address: order.maker, signature: plaintext.signature, ...orderTypedData(order, chainId, settlement) } as never)
      .catch(() => false);
    if (!sigOk) return fail("invalid signature");

    const [epoch] = await this.reader.epochs([order.maker]);
    if (epoch !== order.epoch) return fail("stale epoch (orders were cancelled on-chain)");
    const [cancelled] = await this.reader.cancelled([{ maker: order.maker, hash: h }]);
    if (cancelled) return fail("cancelled on-chain");
    const [st] = await this.reader.orderStates([h]);

    const receivedAt = Date.now();
    const receiptSig = await this.opt.signer.signMessage({
      message: { raw: keccak256(encodePacked(["string", "bytes32", "uint256"], [env.handle, h, BigInt(receivedAt)])) },
    });
    const e: Entry = {
      handle: env.handle, order, orderHash: h, signature: plaintext.signature, viewKey: vk, receivedAt,
      state: st!.sold > 0n ? "partially_filled" : "open", sold: st!.sold, bought: st!.bought, received: 0n, lastFillAt: st!.lastFillAt, seq: 0, receiptSig,
    };
    if (isComplete(e)) e.state = "filled";
    this.book.set(env.handle, e);
    await this.emit(e);
    L.info("order accepted", { handle: env.handle }); // no order details in logs
  }

  // ───────────────────────── chain sync ─────────────────────────

  private live() {
    return [...this.book.values()].filter((e) => !TERMINAL.includes(e.state));
  }

  async sync() {
    const live = this.live();
    if (!live.length) return;
    const now = Math.floor(Date.now() / 1000);
    const [states, cancels, epochs] = await Promise.all([
      this.reader.orderStates(live.map((e) => e.orderHash)),
      this.reader.cancelled(live.map((e) => ({ maker: e.order.maker, hash: e.orderHash }))),
      this.reader.epochs(live.map((e) => e.order.maker)),
    ]);
    for (let i = 0; i < live.length; i++) {
      const e = live[i]!;
      const st = states[i]!;
      let changed = false;
      if (st.sold !== e.sold || st.bought !== e.bought) {
        e.sold = st.sold;
        e.bought = st.bought;
        e.lastFillAt = st.lastFillAt;
        changed = true;
      }
      const prev = e.state;
      if (cancels[i]) { e.state = "cancelled"; e.reason = "cancelled on-chain"; }
      else if (epochs[i] !== e.order.epoch) { e.state = "cancelled"; e.reason = "epoch bumped on-chain"; }
      else if (isComplete(e)) e.state = "filled";
      else if (BigInt(now) > e.order.expiry) e.state = "expired";
      else e.state = e.sold > 0n ? "partially_filled" : "open";
      if (changed || prev !== e.state) await this.emit(e);
    }
  }

  // ───────────────────────── batch lifecycle ─────────────────────────

  /** React to the relayer's outcome for the pending batch. Returns true while a batch is still in flight. */
  async checkPending(): Promise<boolean> {
    if (!this.pending) return false;
    const { rows } = await this.db.query<{ status: string; tx_hash: string | null; error: string | null; error_name: string | null; error_args: string | null }>(
      "SELECT status, tx_hash, error, error_name, error_args FROM batches WHERE market_id=$1 AND batch_id=$2",
      [this.pending.marketId, this.pending.batchId.toString()],
    );
    const row = rows[0];
    if (!row || row.status === "signed" || row.status === "submitted") return true;

    const p = this.pending;
    this.pending = null;
    if (row.status === "confirmed") {
      for (const f of p.fills) {
        const e = this.book.get(f.handle);
        if (!e) continue;
        e.received += f.buyFilled - f.fee;
        e.lastBatchId = p.batchId;
        e.lastTxHash = row.tx_hash as Hex;
        e.lastPriceX18 = p.priceX18;
      }
      await this.sync(); // pulls authoritative `sold` and emits statuses
      L.info("batch confirmed", { batchId: p.batchId, fills: p.fills.length, tx: row.tx_hash });
      return false;
    }

    // Failed: identify the offending order or maker and keep it out of the next auction.
    L.warn("batch failed", { batchId: p.batchId, error: row.error_name ?? row.error });
    const args: unknown[] = row.error_args ? JSON.parse(row.error_args) : [];
    const offendingHash = args.find((a) => typeof a === "string" && /^0x[0-9a-fA-F]{64}$/.test(a)) as string | undefined;
    const offendingUser = row.error_name === "InsufficientBalance" ? (args[0] as string) : undefined;
    for (const f of p.fills) {
      const e = this.book.get(f.handle);
      if (!e) continue;
      if (offendingHash && eq(e.orderHash, offendingHash)) {
        e.state = "rejected";
        e.reason = `settlement check failed: ${row.error_name}`;
        await this.emit(e);
      } else if (offendingUser && eq(e.order.maker, offendingUser)) {
        e.penaltyUntil = Date.now() + 60_000; // balance moved after matching: sit out for a minute
      }
    }
    if (!offendingHash && !offendingUser) {
      // Unknown failure: back off every participant briefly to avoid a hot loop.
      for (const f of p.fills) {
        const e = this.book.get(f.handle);
        if (e) e.penaltyUntil = Date.now() + 10_000;
      }
    }
    return false;
  }

  async auction() {
    if (await this.reader.paused()) return;
    const now = Math.floor(Date.now() / 1000);
    const eligible = this.live().filter((e) => !e.penaltyUntil || e.penaltyUntil < Date.now());
    if (eligible.length < 2) return;

    // Solvency: allocate each maker's vault balance across their orders in arrival order.
    const pairs = new Map<string, { user: Address; token: Address }>();
    for (const e of eligible) pairs.set(`${e.order.maker.toLowerCase()}:${e.order.sellToken.toLowerCase()}`, { user: e.order.maker, token: e.order.sellToken });
    const keys = [...pairs.keys()];
    const bals = await this.reader.balances([...pairs.values()]);
    const remainingBal = new Map(keys.map((k, i) => [k, bals[i]!]));

    this.feeBps = await this.reader.feeBps();
    const engineOrders: EngineOrder[] = [];
    for (const e of [...eligible].sort((a, b) => a.receivedAt - b.receivedAt)) {
      const k = `${e.order.maker.toLowerCase()}:${e.order.sellToken.toLowerCase()}`;
      const bal = remainingBal.get(k) ?? 0n;
      const need = e.order.sellAmount - e.sold;
      if (isComplete(e)) continue;
      const available = bal < need ? bal : need;
      remainingBal.set(k, bal - available);
      engineOrders.push({
        handle: e.handle, orderHash: e.orderHash, maker: e.order.maker, sellToken: e.order.sellToken, buyToken: e.order.buyToken,
        sellAmount: e.order.sellAmount, minBuyAmount: e.order.minBuyAmount, maxBuyAmount: e.order.maxBuyAmount, minFillSell: e.order.minFillSell,
        maxFillPerBatch: e.order.maxFillPerBatch, minFillInterval: e.order.minFillInterval, validAfter: e.order.validAfter,
        expiry: e.order.expiry, counterparty: e.order.counterparty, sold: e.sold, bought: e.bought, lastFillAt: e.lastFillAt,
        receivedAt: e.receivedAt, available,
      });
    }

    const m = this.market;
    // Reference price: none on-chain until the HyperCore precompile ships (docs/01 §3).
    const result = runBatch({ base: m.base, quote: m.quote }, engineOrders, { now, feeBps: this.feeBps });
    if (!result.fills.length || result.priceX18 === null) return;

    const onchainLast = await this.reader.lastBatchId(m.id);
    const { rows } = await this.db.query<{ max: string | null }>("SELECT max(batch_id)::text AS max FROM batches WHERE market_id=$1", [m.id]);
    const localLast = rows[0]?.max ? BigInt(rows[0].max) : 0n;
    const batchId = (onchainLast > localLast ? onchainLast : localLast) + 1n;
    const deadline = BigInt(now + 60);

    const fills = result.fills.map((f) => {
      const e = this.book.get(f.handle)!;
      return { order: e.order, signature: e.signature, sellFilled: f.sellFilled, buyFilled: f.buyFilled };
    });
    const typed = batchTypedData(
      {
        marketId: m.id, batchId, priceX18: result.priceX18, deadline,
        fills: result.fills.map((f) => ({ orderHash: f.orderHash, sellFilled: f.sellFilled, buyFilled: f.buyFilled })),
      },
      this.cfg.deployment.chainId, this.cfg.deployment.settlement,
    );
    const sig = await this.opt.signer.signTypedData(typed);
    const payload = { marketId: m.id, batchId, priceX18: result.priceX18, deadline, fills };
    await this.db.query(
      "INSERT INTO batches(market_id, batch_id, status, payload, matcher_sig, deadline) VALUES ($1,$2,'signed',$3,$4,$5)",
      [m.id, batchId.toString(), jsonBig(payload), sig, deadline.toString()],
    );
    this.pending = {
      marketId: m.id, batchId, priceX18: result.priceX18,
      fills: result.fills.map((f) => ({ handle: f.handle, sellFilled: f.sellFilled, buyFilled: f.buyFilled, fee: (f.buyFilled * BigInt(this.feeBps)) / 10_000n })),
    };
    L.info("batch signed", { batchId, fills: fills.length });
  }

  async tick() {
    await this.ingest();
    if (await this.checkPending()) return;
    await this.sync();
    await this.auction();
  }

  async run(signal?: AbortSignal) {
    await this.load();
    while (!signal?.aborted) {
      const t0 = Date.now();
      try {
        await this.tick();
      } catch (err) {
        L.error("tick failed", { err: err instanceof BaseError ? err.shortMessage : String(err) });
      }
      await sleep(Math.max(50, this.opt.batchMs - (Date.now() - t0)));
    }
  }
}

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isComplete = (e: { sold: bigint; bought: bigint; order: Order }) =>
  e.sold >= e.order.sellAmount || (e.order.maxBuyAmount !== 0n && e.bought >= e.order.maxBuyAmount);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function emptyOrder(): Order {
  return {
    maker: ZERO_ADDRESS, sellToken: ZERO_ADDRESS, buyToken: ZERO_ADDRESS, sellAmount: 1n, minBuyAmount: 0n, maxBuyAmount: 0n, minFillSell: 0n,
    maxFillPerBatch: 0n, minFillInterval: 0, validAfter: 0n, expiry: 0n, epoch: 0n, counterparty: ZERO_ADDRESS, salt: `0x${"0".repeat(64)}`,
  };
}

