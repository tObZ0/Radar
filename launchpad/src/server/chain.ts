import "server-only";
import { createPublicClient, http, parseEventLogs, zeroAddress, type Abi, type Address, type Hex, type Log, type PublicClient } from "viem";
import { curveAbi, distributorAbi, factoryAbi, gateAbi, pairAbi, tokenAbi } from "@/lib/abi";
import { KIND_BY_INDEX, type LaunchTerms } from "@/lib/permit";
import { getConfig, isDemo, quoteByAddress, serverRpcUrl } from "./config";
import { getDb, getToken, kvGet, kvSet, type TokenRow, type Trx } from "./db";
import { insertTrade, moveBalance, saveToken } from "./ledger";

const DEAD = "0x000000000000000000000000000000000000dead";
let client: PublicClient | undefined;
export const chainClient = () => (client ??= createPublicClient({ transport: http(serverRpcUrl(), { timeout: 10_000, retryCount: 2, batch: true }) }) as PublicClient);
const read = <T>(address: string, abi: unknown, functionName: string, args: unknown[] = []) =>
  chainClient().readContract({ address: address as Address, abi: abi as Abi, functionName, args }) as Promise<T>;

const factCache = new Map<string, { at: number; v: { permitUsed: boolean; burnedPct: number | null } | null }>();
/** Facts for the safety checklist, read from the chain rather than from our index. */
export async function chainFacts(t: TokenRow) {
  const key = `${t.address}:${t.graduated}`; // graduation changes the facts at once
  const hit = factCache.get(key);
  if (hit && Date.now() - hit.at < 15_000) return hit.v;
  let v = null;
  try {
    const permitUsed = await read<boolean>(getConfig().gate, gateAbi, "used", [t.permit_id]);
    let burnedPct: number | null = null;
    if (t.graduated) {
      const [supply, dead, zero] = await Promise.all([read<bigint>(t.pair, pairAbi, "totalSupply"), read<bigint>(t.pair, pairAbi, "balanceOf", [DEAD]), read<bigint>(t.pair, pairAbi, "balanceOf", [zeroAddress])]);
      burnedPct = supply === 0n ? null : Number(((dead + zero) * 1_000_000n) / supply) / 10_000;
    }
    v = { permitUsed, burnedPct };
  } catch (e) { console.error("[chain] facts", (e as Error).message.split("\n")[0]); }
  if (factCache.size > 2000) factCache.clear();
  factCache.set(key, { at: Date.now(), v });
  return v;
}
export const chainClaimable = (t: TokenRow, account: Address) => t.distributor ? read<bigint>(t.distributor, distributorAbi, "claimable", [account]).catch(() => 0n) : Promise.resolve(0n);

// ---------------------------------------------------------------------------------------------
// Indexer. Resumable: the cursor moves in the same database transaction as the rows it covers.

export const syncStatus: { cursor: number; head: number; at: number; error: string | null } = { cursor: 0, head: 0, at: 0, error: null };
let running: Promise<void> | undefined;
let attempted = 0;

/** Brings the index up to date. Reads call this lazily; `npm run indexer` runs it on a loop. */
export function syncChain(o: { force?: boolean; budgetMs?: number } = {}): Promise<void> {
  if (isDemo()) return Promise.resolve();
  if (running) return running;
  if (!o.force && Date.now() - attempted < 4_000) return Promise.resolve();
  attempted = Date.now();
  running = doSync(o.budgetMs ?? 8_000)
    .then(() => { syncStatus.error = null; syncStatus.at = Date.now(); })
    .catch((e: Error) => { syncStatus.error = "The chain could not be reached. Showing the last synced data."; console.error("[indexer]", e.message.split("\n")[0]); })
    .finally(() => { running = undefined; });
  return running;
}

async function doSync(budgetMs: number) {
  const cfg = getConfig();
  const db = await getDb();
  const pub = chainClient();
  const stop = Date.now() + budgetMs;
  const id = await pub.getChainId();
  if (id !== cfg.chainId) throw new Error(`RPC is on chain ${id}, expected ${cfg.chainId}`);
  const confirmations = Number(process.env.CONFIRMATIONS || (cfg.chainId === 31337 ? 0 : 3));
  const range = Math.max(1, Number(process.env.INDEXER_BLOCK_RANGE || 100));
  const key = `cursor:${cfg.chainId}:${cfg.factory.toLowerCase()}`;
  const head = Number(await pub.getBlockNumber({ cacheTime: 0 })) - confirmations;
  let cursor = Number((await kvGet(db, key)) ?? cfg.startBlock - 1);
  syncStatus.head = head; syncStatus.cursor = cursor;
  while (cursor < head && Date.now() < stop) {
    const from = BigInt(cursor + 1), to = BigInt(Math.min(cursor + range, head));
    const launches = parseEventLogs({ abi: factoryAbi, eventName: "LaunchCreated", logs: await pub.getLogs({ address: cfg.factory, fromBlock: from, toBlock: to }) });
    const known = await db.selectFrom("tokens").select(["address", "market", "pair", "distributor"]).execute();
    const role = new Map<string, { token: string; kind: "token" | "market" | "pair" | "distributor" }>();
    const add = (token: string, market: string, pair: string, dist: string | null) => {
      const k = token.toLowerCase();
      role.set(k, { token: k, kind: "token" }); role.set(market.toLowerCase(), { token: k, kind: "market" }); role.set(pair.toLowerCase(), { token: k, kind: "pair" });
      if (dist && dist !== zeroAddress) role.set(dist.toLowerCase(), { token: k, kind: "distributor" });
    };
    for (const t of known) add(t.address, t.market, t.pair, t.distributor);
    for (const l of launches) add(l.args.token, l.args.market, l.args.pair, l.args.distributor);
    const addresses = [...role.keys()] as Address[];
    const logs: Log[] = [];
    for (let i = 0; i < addresses.length; i += 400) logs.push(...(await pub.getLogs({ address: addresses.slice(i, i + 400), fromBlock: from, toBlock: to })));
    logs.sort((a, b) => Number(a.blockNumber! - b.blockNumber!) || a.logIndex! - b.logIndex!);

    // Fetch everything remote before opening the database transaction.
    const times = new Map<bigint, number>();
    for (const l of [...launches, ...logs]) {
      if (times.has(l.blockNumber!)) continue;
      const inline = (l as { blockTimestamp?: bigint | Hex }).blockTimestamp;
      times.set(l.blockNumber!, Number(inline ?? (await pub.getBlock({ blockNumber: l.blockNumber! })).timestamp) * 1000);
    }
    const senders = new Map<Hex, Address>();
    for (const l of logs) if (role.get(l.address.toLowerCase())?.kind === "pair" && !senders.has(l.transactionHash!)) senders.set(l.transactionHash!, (await pub.getTransaction({ hash: l.transactionHash! })).from);
    const platformBps = new Map<string, number>();
    for (const l of launches) if (l.args.distributor !== zeroAddress) platformBps.set(l.args.token.toLowerCase(), Number(await read<number>(l.args.distributor, distributorAbi, "platformBps")));

    const moved = await db.transaction().execute(async (trx) => {
      const now = Number((await kvGet(trx, key)) ?? cfg.startBlock - 1);
      if (now !== cursor) return now; // another instance got here first
      for (const l of launches) await insertLaunch(trx, l.args as never, l.transactionHash, times.get(l.blockNumber)!, platformBps.get(l.args.token.toLowerCase()));
      for (const l of logs) { const r = role.get(l.address.toLowerCase())!; await applyLog(trx, r.token, r.kind, l, times.get(l.blockNumber!)!, senders.get(l.transactionHash!)); }
      await kvSet(trx, key, to.toString());
      return Number(to);
    });
    cursor = moved; syncStatus.cursor = cursor;
  }
}

async function insertLaunch(trx: Trx, a: { token: Address; creator: Address; permitId: Hex; market: Address; distributor: Address; pair: Address; terms: LaunchTerms }, txHash: Hex, at: number, platformBps?: number) {
  const { terms } = a;
  const meta = JSON.parse((await trx.selectFrom("metadata").select("json").where("hash", "=", terms.metadataHash).executeTakeFirst())?.json ?? "{}") as { description?: string; image?: string; website?: string };
  const q = quoteByAddress(terms.quote);
  const row: TokenRow = {
    address: a.token.toLowerCase(), market: a.market.toLowerCase(), pair: a.pair.toLowerCase(), distributor: a.distributor === zeroAddress ? null : a.distributor.toLowerCase(), creator: a.creator.toLowerCase(),
    kind: KIND_BY_INDEX[terms.kind], name: terms.name, symbol: terms.symbol, description: meta.description ?? "", image: meta.image || null, website: meta.website || null, metadata_hash: terms.metadataHash,
    quote_symbol: q?.symbol ?? "Unlisted", quote_address: terms.quote.toLowerCase(), usd_ref: q?.usdRate ?? 1, buy_tax_bps: terms.buyTaxBps, sell_tax_bps: terms.sellTaxBps, platform_tax_bps: platformBps ?? getConfig().platformTaxBps,
    max_shares: terms.maxSharesPerWallet, target: terms.target.toString(), raised: "0", sold: "0", progress_bps: 0, graduated: 0, graduated_at: null, liquidity_burned: null, pool_quote: "0", pool_token: "0",
    tax_pending: "0", acc_per_share: "0", dividends_paid: "0", price_num: 0, mcap_num: 0, creator_fees_owed: "0", creator_fees_total: "0", permit_id: a.permitId, tx_hash: txHash, created_at: at, is_example: 0,
  };
  await trx.insertInto("tokens").values(row).onConflict((c) => c.column("address").doNothing()).execute();
  await trx.updateTable("permits").set({ status: "used" }).where("id", "=", a.permitId).execute();
  await saveToken(trx, row, {}, at);
}

async function applyLog(trx: Trx, address: string, kind: "token" | "market" | "pair" | "distributor", log: Log, at: number, sender?: Address) {
  const abi = { token: tokenAbi, market: curveAbi, pair: pairAbi, distributor: distributorAbi }[kind];
  const [ev] = parseEventLogs({ abi: abi as Abi, logs: [log] }) as unknown as { eventName: string; args: Record<string, never> }[];
  const t = await getToken(trx, address);
  if (!ev || !t) return;
  const id = `${log.transactionHash}:${log.logIndex}`, txHash = log.transactionHash!;
  // Field names and types are fixed by the ABI chosen above.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = ev.args as Record<string, any>;
  if (kind === "token" && ev.eventName === "Transfer") {
    const skip = new Set([zeroAddress, DEAD, t.market, t.pair, t.distributor]);
    for (const [who, delta] of [[a.from, -a.value], [a.to, a.value]] as [string, bigint][]) if (!skip.has(who.toLowerCase())) await moveBalance(trx, t, who, delta);
  } else if (kind === "market" && ev.eventName === "Trade") {
    const saved = await saveToken(trx, t, {
      raised: String(a.raisedAfter), sold: String(a.soldAfter), creator_fees_owed: (BigInt(t.creator_fees_owed) + a.creatorFee).toString(), creator_fees_total: (BigInt(t.creator_fees_total) + a.creatorFee).toString(),
    }, at);
    await insertTrade(trx, { id, token: address, trader: a.trader, side: a.isBuy ? "buy" : "sell", phase: "sale", quoteAmount: a.quoteAmount, tokenAmount: a.tokenAmount, creatorFee: a.creatorFee, platformFee: a.platformFee, price: saved.price_num, txHash, block: Number(log.blockNumber), at });
  } else if (kind === "market" && ev.eventName === "Graduated") {
    await saveToken(trx, t, { graduated: 1, graduated_at: at, liquidity_burned: String(a.liquidityBurned) }, at);
  } else if (kind === "market" && ev.eventName === "CreatorFeesClaimed") {
    await trx.updateTable("tokens").set({ creator_fees_owed: (BigInt(t.creator_fees_owed) - a.amount).toString() }).where("address", "=", address).execute();
  } else if (kind === "pair" && ev.eventName === "Sync") {
    const first = t.address < t.quote_address;
    await saveToken(trx, t, { pool_token: String(first ? a.reserve0 : a.reserve1), pool_quote: String(first ? a.reserve1 : a.reserve0) }, at);
  } else if (kind === "pair" && ev.eventName === "Swap") {
    // The distributor converting collected tax is not a trade by a person.
    if (a.to.toLowerCase() === t.distributor) return;
    const first = t.address < t.quote_address;
    const [tokenIn, quoteIn, tokenOut, quoteOut] = first ? [a.amount0In, a.amount1In, a.amount0Out, a.amount1Out] : [a.amount1In, a.amount0In, a.amount1Out, a.amount0Out];
    const buy = tokenOut > 0n;
    await insertTrade(trx, { id, token: address, trader: sender ?? a.to, side: buy ? "buy" : "sell", phase: "pool", quoteAmount: buy ? quoteIn : quoteOut, tokenAmount: buy ? tokenOut : tokenIn, price: t.price_num, txHash, block: Number(log.blockNumber), at });
  } else if (kind === "distributor" && ev.eventName === "DividendsDistributed") {
    await trx.insertInto("dividends").values({ id, token: address, kind: "distributed", account: null, amount: String(a.toHolders), platform_amount: String(a.toPlatform), tx_hash: txHash, created_at: at }).onConflict((c) => c.column("id").doNothing()).execute();
    await trx.updateTable("tokens").set({ dividends_paid: (BigInt(t.dividends_paid) + a.toHolders).toString() }).where("address", "=", address).execute();
  } else if (kind === "distributor" && ev.eventName === "DividendClaimed") {
    await trx.insertInto("dividends").values({ id, token: address, kind: "claimed", account: a.account.toLowerCase(), amount: String(a.amount), platform_amount: "0", tx_hash: txHash, created_at: at }).onConflict((c) => c.column("id").doNothing()).execute();
  }
}
