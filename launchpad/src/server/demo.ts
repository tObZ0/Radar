import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { getAddress, keccak256, parseEther, toBytes, toHex, type Address, type Hex } from "viem";
import { BPS, curveBuy, curveSell, FAIR_SHARES, fairBuy, fairSell, poolBuy, poolOut, poolSell, saleSupply, splitFee, SUPPLY, TOKENS_PER_SHARE, WAD, type Kind } from "@/lib/math";
import { hashTerms, KIND_BY_INDEX, KIND_INDEX, permitDigest, signDigest, verifyDigest, type LaunchTerms } from "@/lib/permit";
import type { TermsJson } from "@/lib/types";
import { getConfig, isDemo, permitDomain, permitKeys, PLATFORM_TAX_BPS, quoteByAddress } from "./config";
import { getDb, getToken, kvGet, kvSet, type DB, type TokenRow, type Trx } from "./db";
import { UserError } from "./http";
import { insertTrade, marketState, moveBalance, num, pendingDividends, PRECISION, saveToken } from "./ledger";
import { EXAMPLES } from "./examples";

// Demo mode: a simulated ledger that follows the contracts' rules and maths. Nothing here touches
// a chain, and every value it produces is example data.

function sqrt(n: bigint) { if (n < 2n) return n; let x = 1n << BigInt((n.toString(2).length + 1) >> 1); for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; } }
const demoTx = () => `demo-${randomBytes(8).toString("hex")}`;
const START: Record<string, string> = { OKB: "1000", NVDAx: "250", TSLAx: "150", SPYx: "80" };

export async function demoBalance(trx: Trx, account: string, symbol: string): Promise<bigint> {
  const r = await trx.selectFrom("demo_balances").select("balance").where("account", "=", account.toLowerCase()).where("symbol", "=", symbol).executeTakeFirst();
  return r ? BigInt(r.balance) : parseEther(START[symbol] ?? "0");
}
async function adjust(trx: Trx, account: string, symbol: string, delta: bigint) {
  const next = (await demoBalance(trx, account, symbol)) + delta;
  if (next < 0n) throw new UserError(`Not enough demo ${symbol} for this trade.`);
  const balance = next.toString();
  await trx.insertInto("demo_balances").values({ account: account.toLowerCase(), symbol, balance }).onConflict((c) => c.columns(["account", "symbol"]).doUpdateSet({ balance })).execute();
}

export const termsFromJson = (t: TermsJson): LaunchTerms => ({ ...t, target: BigInt(t.target) });

/** Same checks as LaunchFactory.createLaunch: valid signature over exactly these terms, unexpired, unused. */
export async function demoLaunch(trx: Trx, input: { terms: TermsJson; permitId: Hex; signature: Hex; account: string }, o: { at?: number; example?: boolean } = {}): Promise<TokenRow> {
  const at = o.at ?? Date.now();
  const terms = termsFromJson(input.terms);
  if (terms.creator.toLowerCase() !== input.account.toLowerCase()) throw new UserError("Only the creator named in the permit can use it.", 403);
  const permit = await trx.selectFrom("permits").selectAll().where("id", "=", input.permitId).executeTakeFirst();
  if (!permit) throw new UserError("Unknown permit.");
  if (permit.expires_at * 1000 < at) throw new UserError("This permit has expired. Request a new one.");
  const digest = permitDigest(permitDomain(), hashTerms(terms), input.permitId, BigInt(permit.expires_at));
  if (!verifyDigest(digest, input.signature, (await permitKeys()).publicKey)) throw new UserError("Permit verification failed: the terms do not match what was signed.");
  const used = await trx.updateTable("permits").set({ status: "used" }).where("id", "=", input.permitId).where("status", "=", "issued").executeTakeFirst();
  if (used.numUpdatedRows === 0n) throw new UserError("This permit has already been used.");

  const meta = JSON.parse((await trx.selectFrom("metadata").select("json").where("hash", "=", terms.metadataHash).executeTakeFirst())?.json ?? "{}") as { description?: string; image?: string; website?: string };
  const q = quoteByAddress(terms.quote)!;
  const kind = KIND_BY_INDEX[terms.kind];
  const row: TokenRow = {
    address: permit.token.toLowerCase(), market: fake(permit.token, "market"), pair: fake(permit.token, "pair"), distributor: kind === "taxed" ? fake(permit.token, "dist") : null,
    creator: terms.creator.toLowerCase(), kind, name: terms.name, symbol: terms.symbol, description: meta.description ?? "", image: meta.image || null, website: meta.website || null, metadata_hash: terms.metadataHash,
    quote_symbol: q.symbol, quote_address: q.address.toLowerCase(), usd_ref: q.usdRate ?? 1, buy_tax_bps: terms.buyTaxBps, sell_tax_bps: terms.sellTaxBps, platform_tax_bps: PLATFORM_TAX_BPS,
    max_shares: terms.maxSharesPerWallet, target: terms.target.toString(), raised: "0", sold: "0", progress_bps: 0, graduated: 0, graduated_at: null, liquidity_burned: null,
    pool_quote: "0", pool_token: "0", tax_pending: "0", acc_per_share: "0", dividends_paid: "0", price_num: 0, mcap_num: 0, creator_fees_owed: "0", creator_fees_total: "0",
    permit_id: input.permitId, tx_hash: demoTx(), created_at: at, is_example: o.example ? 1 : 0,
  };
  await trx.insertInto("tokens").values(row).execute();
  return saveToken(trx, row, {}, at);
}
const fake = (token: string, tag: string) => keccak256(toBytes(`${token.toLowerCase()}:${tag}`)).slice(0, 42);

export interface TradeRequest { token: string; account: string; side: "buy" | "sell"; amount: bigint; minOut?: bigint }
/** `amount` is quote for curve and pool buys, tokens for sells, and whole shares for Fair Launch sales. */
export async function demoTrade(trx: Trx, r: TradeRequest, at = Date.now()) {
  const t = await getToken(trx, r.token, true);
  if (!t) throw new UserError("Token not found.", 404);
  if (r.amount <= 0n) throw new UserError("Enter an amount above zero.");
  return t.graduated ? poolTrade(trx, t, r, at) : saleTrade(trx, t, r, at);
}

async function saleTrade(trx: Trx, t: TokenRow, r: TradeRequest, at: number) {
  const s = marketState(t);
  const buy = r.side === "buy";
  const have = BigInt((await trx.selectFrom("holders").select("balance").where("token", "=", t.address).where("account", "=", r.account.toLowerCase()).executeTakeFirst())?.balance ?? 0);
  if (t.kind === "fair") {
    if (buy && r.amount * TOKENS_PER_SHARE > saleSupply("fair") - s.sold) throw new UserError("Not enough shares left.");
    if (buy && t.max_shares && have / TOKENS_PER_SHARE + r.amount > BigInt(t.max_shares)) throw new UserError(`This launch allows ${t.max_shares} shares per wallet.`);
  }
  if (!buy && have < (t.kind === "fair" ? r.amount * TOKENS_PER_SHARE : r.amount)) throw new UserError(`You do not hold that much ${t.symbol}.`);
  const q = t.kind === "fair" ? (buy ? fairBuy(s, r.amount) : fairSell(s, r.amount)) : buy ? curveBuy(s, r.amount) : curveSell(s, r.amount);
  if (q.tokenAmount === 0n || q.quoteAmount === 0n) throw new UserError("That amount is too small to trade.");
  if (r.minOut !== undefined && (buy ? q.tokenAmount : q.quoteAmount) < r.minOut) throw new UserError("The price moved past your slippage limit.");

  await adjust(trx, r.account, t.quote_symbol, buy ? -q.quoteAmount : q.quoteAmount);
  await moveBalance(trx, t, r.account, buy ? q.tokenAmount : -q.tokenAmount);
  const { creatorFee, platformFee } = splitFee(q.fee);
  const done = q.sold === saleSupply(t.kind);
  const patch: Partial<TokenRow> = {
    raised: q.raised.toString(), sold: q.sold.toString(), creator_fees_owed: (BigInt(t.creator_fees_owed) + creatorFee).toString(), creator_fees_total: (BigInt(t.creator_fees_total) + creatorFee).toString(),
  };
  if (done) Object.assign(patch, { graduated: 1, graduated_at: at, pool_quote: q.raised.toString(), pool_token: (SUPPLY - q.sold).toString(), liquidity_burned: sqrt(q.raised * (SUPPLY - q.sold)).toString() });
  const saved = await saveToken(trx, t, patch, at);
  const txHash = demoTx();
  await insertTrade(trx, { id: txHash, token: t.address, trader: r.account, side: r.side, phase: "sale", quoteAmount: q.quoteAmount, tokenAmount: q.tokenAmount, creatorFee, platformFee, price: saved.price_num, txHash, at });
  return { txHash, quoteAmount: q.quoteAmount, tokenAmount: q.tokenAmount, graduated: done };
}

async function poolTrade(trx: Trx, t0: TokenRow, r: TradeRequest, at: number) {
  let t = t0;
  const txHash = demoTx();
  let quoteAmount: bigint, tokenAmount: bigint;
  if (r.side === "buy") {
    const q = poolBuy(BigInt(t.pool_quote), BigInt(t.pool_token), r.amount, t.buy_tax_bps);
    if (q.tokenAmount === 0n) throw new UserError("That amount is too small to trade.");
    if (r.minOut !== undefined && q.tokenAmount < r.minOut) throw new UserError("The price moved past your slippage limit.");
    [quoteAmount, tokenAmount] = [r.amount, q.tokenAmount];
    await adjust(trx, r.account, t.quote_symbol, -r.amount);
    await moveBalance(trx, t, r.account, q.tokenAmount);
    t = await saveToken(trx, t, { pool_quote: q.poolQuote.toString(), pool_token: q.poolToken.toString(), tax_pending: (BigInt(t.tax_pending) + q.tax).toString() }, at);
  } else {
    const have = BigInt((await trx.selectFrom("holders").select("balance").where("token", "=", t.address).where("account", "=", r.account.toLowerCase()).executeTakeFirst())?.balance ?? 0);
    if (have < r.amount) throw new UserError(`You do not hold that much ${t.symbol}.`);
    if (t.kind === "taxed") t = await convertTax(trx, t, at);
    const q = poolSell(BigInt(t.pool_quote), BigInt(t.pool_token), r.amount, t.sell_tax_bps);
    if (q.quoteAmount === 0n) throw new UserError("That amount is too small to trade.");
    if (r.minOut !== undefined && q.quoteAmount < r.minOut) throw new UserError("The price moved past your slippage limit.");
    [quoteAmount, tokenAmount] = [q.quoteAmount, r.amount];
    await moveBalance(trx, t, r.account, -r.amount);
    await adjust(trx, r.account, t.quote_symbol, q.quoteAmount);
    t = await saveToken(trx, t, { pool_quote: q.poolQuote.toString(), pool_token: q.poolToken.toString(), tax_pending: (BigInt(t.tax_pending) + q.tax).toString() }, at);
  }
  await insertTrade(trx, { id: txHash, token: t.address, trader: r.account, side: r.side, phase: "pool", quoteAmount, tokenAmount, price: t.price_num, txHash, at });
  return { txHash, quoteAmount, tokenAmount, graduated: true };
}

/** Mirrors DividendDistributor.process(): sells up to 0.5% of the pool's tokens and credits holders. */
async function convertTax(trx: Trx, t: TokenRow, at: number): Promise<TokenRow> {
  const pending = BigInt(t.tax_pending), poolToken = BigInt(t.pool_token), poolQuote = BigInt(t.pool_quote);
  const cap = (poolToken * 50n) / BPS;
  const amount = pending < cap ? pending : cap;
  const out = poolOut(amount, poolToken, poolQuote);
  if (amount < WAD || out === 0n) return t;
  const platform = (out * BigInt(t.platform_tax_bps)) / BPS;
  const toHolders = out - platform;
  const shares = SUPPLY - poolToken - pending;
  if (shares <= 0n) return t;
  const id = demoTx();
  await trx.insertInto("dividends").values({ id, token: t.address, kind: "distributed", account: null, amount: toHolders.toString(), platform_amount: platform.toString(), tx_hash: id, created_at: at }).execute();
  return saveToken(trx, t, {
    tax_pending: (pending - amount).toString(), pool_token: (poolToken + amount).toString(), pool_quote: (poolQuote - out).toString(),
    acc_per_share: (BigInt(t.acc_per_share) + (toHolders * PRECISION) / shares).toString(), dividends_paid: (BigInt(t.dividends_paid) + toHolders).toString(),
  }, at);
}

export async function demoClaimDividends(trx: Trx, token: string, account: string, at = Date.now()) {
  const t = await getToken(trx, token, true);
  const h = t && (await trx.selectFrom("holders").selectAll().where("token", "=", t.address).where("account", "=", account.toLowerCase()).executeTakeFirst());
  const amount = t && h ? pendingDividends(t, h) : 0n;
  if (!t || amount === 0n) throw new UserError("There is nothing to claim yet.");
  await trx.updateTable("holders").set({ credit: "0", checkpoint: t.acc_per_share }).where("token", "=", t.address).where("account", "=", account.toLowerCase()).execute();
  await adjust(trx, account, t.quote_symbol, amount);
  const id = demoTx();
  await trx.insertInto("dividends").values({ id, token: t.address, kind: "claimed", account: account.toLowerCase(), amount: amount.toString(), platform_amount: "0", tx_hash: id, created_at: at }).execute();
  return { amount, txHash: id };
}
export async function demoClaimFees(trx: Trx, token: string, account: string) {
  const t = await getToken(trx, token, true);
  if (!t || t.creator !== account.toLowerCase()) throw new UserError("Only the creator can claim these fees.", 403);
  const amount = BigInt(t.creator_fees_owed);
  if (amount === 0n) throw new UserError("There are no fees to claim yet.");
  await trx.updateTable("tokens").set({ creator_fees_owed: "0" }).where("address", "=", t.address).execute();
  await adjust(trx, account, t.quote_symbol, amount);
  return { amount, txHash: demoTx() };
}

// ---------------------------------------------------------------------------------------------
// Example data. Built by running the same launch and trade functions with past timestamps.

const exampleAccount = (n: number) => getAddress(keccak256(toBytes(`example-account-${n}`)).slice(0, 42)) as Address;
function rng(seed: number) { let x = seed >>> 0; return () => { x = (x + 0x6d2b79f5) >>> 0; let z = Math.imul(x ^ (x >>> 15), 1 | x); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; }
const wei = (n: number) => parseEther(n.toFixed(9));

async function exampleTrade(trx: Trx, t: TokenRow, rand: () => number, at: number, sizeScale = 1) {
  const account = exampleAccount(1 + Math.floor(rand() * 40));
  // Example accounts are topped up so their activity never stalls.
  await trx.insertInto("demo_balances").values({ account: account.toLowerCase(), symbol: t.quote_symbol, balance: parseEther("1000000").toString() }).onConflict((c) => c.columns(["account", "symbol"]).doNothing()).execute();
  const have = BigInt((await trx.selectFrom("holders").select("balance").where("token", "=", t.address).where("account", "=", account.toLowerCase()).executeTakeFirst())?.balance ?? 0);
  const sell = have > 0n && rand() < 0.3;
  const target = num(t.target);
  let amount: bigint;
  if (!t.graduated && t.kind === "fair") {
    const left = (saleSupply("fair") - BigInt(t.sold)) / TOKENS_PER_SHARE;
    amount = sell ? have / TOKENS_PER_SHARE / 2n : BigInt(1 + Math.floor(rand() * 18 * sizeScale));
    // Example activity never sells a launch out on its own.
    if (!sell && amount >= left) return;
    if (!sell && t.max_shares && have / TOKENS_PER_SHARE + amount > BigInt(t.max_shares)) return;
  } else {
    amount = sell ? (have * BigInt(20 + Math.floor(rand() * 60))) / 100n : wei(target * (0.002 + rand() * 0.018) * sizeScale);
    if (!sell && !t.graduated && curveBuy(marketState(t), amount).sold === saleSupply(t.kind)) return;
  }
  if (amount <= 0n) return;
  await demoTrade(trx, { token: t.address, account, side: sell ? "sell" : "buy", amount }, at);
}

async function seed(db: DB) {
  const keys = await permitKeys();
  const now = Date.now();
  // One transaction: a failed seed leaves nothing behind.
  await db.transaction().execute(async (trx) => {
    for (const [i, ex] of EXAMPLES.entries()) {
      const rand = rng(1000 + i);
      const creator = exampleAccount(100 + (i % 5));
      const q = getConfig().quotes.find((x) => x.symbol === ex.quote)!;
      const metaJson = JSON.stringify({ name: ex.name, symbol: ex.symbol, description: ex.description, image: "", website: "" });
      const metadataHash = keccak256(toBytes(metaJson));
      await trx.insertInto("metadata").values({ hash: metadataHash, json: metaJson }).onConflict((c) => c.column("hash").doNothing()).execute();
      const terms: LaunchTerms = {
        creator, kind: KIND_INDEX[ex.kind as Kind], name: ex.name, symbol: ex.symbol, metadataHash, quote: q.address, target: BigInt(q.target), buyTaxBps: (ex.buyTax ?? 0) * 100,
        sellTaxBps: (ex.sellTax ?? 0) * 100, maxSharesPerWallet: ex.maxShares ?? 0, salt: toHex(i + 1, { size: 32 }),
      };
      const createdAt = now - ex.ageHours * 3_600_000;
      const permitId = keccak256(toBytes(`example-permit-${i}`));
      const expiresAt = Math.floor(createdAt / 1000) + 900;
      const digest = permitDigest(permitDomain(), hashTerms(terms), permitId, BigInt(expiresAt));
      const signature = signDigest(digest, keys.secretKey);
      const token = `${keccak256(toBytes(`example-token-${i}`)).slice(0, 38)}d565`;
      const termsJson = { ...terms, target: terms.target.toString() };
      await trx.insertInto("permits").values({ id: permitId, creator: creator.toLowerCase(), digest, terms: JSON.stringify(termsJson), signature, expires_at: expiresAt, status: "issued", token, created_at: createdAt }).execute();
      await demoLaunch(trx, { terms: termsJson, permitId, signature, account: creator }, { at: createdAt, example: true });

      // Walk forward in time until the example reaches its intended stage.
      const goal = ex.progress * 100;
      const steps = 46;
      for (let s = 0; s < steps; s++) {
        const at = createdAt + ((now - createdAt) * (s + 0.3 + rand() * 0.6)) / steps;
        const t = (await getToken(trx, token))!;
        const pace = goal >= 10_000 ? 0.6 * steps : steps;
        const wanted = Math.min(goal, ((s + 1) / pace) * goal);
        if (!t.graduated && t.progress_bps < wanted) {
          const account = exampleAccount(1 + Math.floor(rand() * 40));
          await trx.insertInto("demo_balances").values({ account: account.toLowerCase(), symbol: q.symbol, balance: parseEther("1000000").toString() }).onConflict((c) => c.columns(["account", "symbol"]).doNothing()).execute();
          const last = goal >= 10_000 && s + 1 >= pace;
          if (t.kind === "fair") {
            let n = last ? (saleSupply("fair") - BigInt(t.sold)) / TOKENS_PER_SHARE : (BigInt(Math.round(wanted - t.progress_bps)) * FAIR_SHARES) / BPS;
            const left = (saleSupply("fair") - BigInt(t.sold)) / TOKENS_PER_SHARE;
            const have = BigInt((await trx.selectFrom("holders").select("balance").where("token", "=", token).where("account", "=", account.toLowerCase()).executeTakeFirst())?.balance ?? 0) / TOKENS_PER_SHARE;
            if (n > left) n = left;
            if (t.max_shares && have + n > BigInt(t.max_shares)) n = BigInt(t.max_shares) - have;
            if (n > 0n) await demoTrade(trx, { token, account, side: "buy", amount: n }, at);
          } else {
            const st = marketState(t);
            const wantTokens = last ? saleSupply(t.kind) : (saleSupply(t.kind) * BigInt(Math.round(wanted))) / BPS;
            // Quote needed to move the curve from `sold` to `wantTokens`, plus the 1% fee.
            const y = (3_200_000_000n * WAD) / 3n - st.sold, d = wantTokens - st.sold;
            const x = st.target / 3n + st.raised;
            const amount = (((x * d) / (y - d) + 1n) * 10_200n) / BPS;
            await demoTrade(trx, { token, account, side: "buy", amount }, at);
          }
        } else await exampleTrade(trx, t, rand, at);
      }
      for (const [k, body] of (ex.updates ?? []).entries()) {
        await trx.insertInto("updates").values({ id: randomUUID(), token, author: creator.toLowerCase(), body, created_at: createdAt + ((k + 1) * (now - createdAt)) / ((ex.updates?.length ?? 0) + 1) }).execute();
      }
    }
  });
}

let seeding: Promise<void> | undefined;
/** Seeds example data once and adds light example activity over time. No-op outside demo mode. */
export async function ensureDemo() {
  if (!isDemo()) return;
  const db = await getDb();
  if ((await kvGet(db, "demo_seeded")) !== "1") {
    seeding ??= (async () => {
      // A seeder that was killed part-way leaves its lock behind.
      await db.deleteFrom("kv").where("key", "=", "demo_seed_lock").where("value", "<", String(Date.now() - 60_000)).execute();
      // One seeder only, across processes: the insert fails for everyone else.
      const got = await db.insertInto("kv").values({ key: "demo_seed_lock", value: String(Date.now()) }).onConflict((c) => c.column("key").doNothing()).executeTakeFirst();
      if ((got.numInsertedOrUpdatedRows ?? 0n) === 0n) {
        for (let i = 0; i < 100 && (await kvGet(db, "demo_seeded")) !== "1"; i++) await new Promise((r) => setTimeout(r, 200));
        return;
      }
      try { await seed(db); await kvSet(db, "demo_seeded", "1"); await kvSet(db, "demo_tick", String(Date.now())); }
      catch (e) { await db.deleteFrom("kv").where("key", "=", "demo_seed_lock").execute(); throw e; }
    })().finally(() => { seeding = undefined; });
    await seeding;
  }
  if (process.env.DEMO_ACTIVITY !== "off") await tick(db);
}

async function tick(db: DB) {
  const last = Number((await kvGet(db, "demo_tick")) ?? 0);
  const now = Date.now();
  if (now - last < 45_000) return;
  const claimed = await db.updateTable("kv").set({ value: String(now) }).where("key", "=", "demo_tick").where("value", "=", String(last)).executeTakeFirst();
  if (claimed.numUpdatedRows === 0n) return;
  const rand = rng(now);
  const tokens = await db.selectFrom("tokens").select("address").where("is_example", "=", 1).execute();
  if (!tokens.length) return;
  const count = Math.min(40, 1 + Math.floor((now - last) / 120_000));
  for (let i = 0; i < count; i++) {
    const { address } = tokens[Math.floor(rand() * tokens.length)];
    await db.transaction().execute(async (trx) => { const t = await getToken(trx, address, true); if (t) await exampleTrade(trx, t, rand, last + ((now - last) * (i + 1)) / count, 0.4); });
  }
}
