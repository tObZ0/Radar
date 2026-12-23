import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  defineChain,
  http,
  parseAbiItem,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { launchpadAbi, registryAbi, vaultAbi } from "@stockpot/abi";
import { checkShieldedAddress, hexToBytes, importDeskPrivateKey, openShieldedAddress, type ZcashNetwork } from "@stockpot/abi/shielded";
import { rankHolders, type TransferLog } from "./ranking.js";
import { allocationLeaf, merkleRoot, paymentLeaf, splitPot, totalWeight, weightLeaves, weiToZat } from "./allocation.js";
import { Ledger, type LedgerEntry } from "./ledger.js";
import { CoinGeckoPrice, FixedPrice, type PriceSource } from "./price.js";
import { hasShieldedReceiver, ZcashRpc, type ShieldedPayment, type ZcashWallet } from "./zcash.js";

const DEAD = "0x000000000000000000000000000000000000dEaD";
const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const PAYMENT_MEMO = "Stockpot holder reward, paid privately in ZEC";
const PAYMENTS_PER_TX = 50;

export interface KeeperConfig {
  rpcUrl: string;
  chainId: number;
  launchpad: Address;
  vault: Address;
  /** ShieldedAddressRegistry; without it the keeper settles rounds but pays nothing. */
  registry?: Address;
  privateKey: `0x${string}`;
  minPotWei: bigint;
  logChunk: bigint;
  confirmations: bigint;
  /** How long a wallet must have held to be paid in a round. */
  windowSeconds: number;
  /** Desk decryption keys by registry key version (PKCS#8, base64). */
  deskKeys: Map<number, string>;
  zcash?: { url: string; user?: string; password?: string; from: string };
  zcashNetwork: ZcashNetwork;
  price: { source: "fixed"; zecPerEth: number } | { source: "coingecko" };
  /** Holders owed less than this are paid once their rewards add up (avoids dust and fees). */
  minPayoutZat: bigint;
  ledgerPath?: string;
}

export function configFromEnv(env = process.env): KeeperConfig {
  const req = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`missing env ${k}`);
    return v;
  };
  const deskKeys = new Map<number, string>();
  for (const part of (env.DESK_PRIVATE_KEYS ?? "").split(",").filter(Boolean)) {
    const [version, key] = part.split(":");
    if (!version || !key) throw new Error("DESK_PRIVATE_KEYS must be version:base64pkcs8[,version:base64pkcs8]");
    deskKeys.set(Number(version), key);
  }
  return {
    rpcUrl: req("RPC_URL"),
    chainId: Number(req("CHAIN_ID")),
    launchpad: req("LAUNCHPAD") as Address,
    vault: req("VAULT") as Address,
    registry: env.REGISTRY ? (env.REGISTRY as Address) : undefined,
    privateKey: req("KEEPER_PRIVATE_KEY") as `0x${string}`,
    minPotWei: BigInt(env.MIN_POT_WEI ?? "1000000000000000"),
    logChunk: BigInt(env.LOG_CHUNK ?? "50000"),
    confirmations: BigInt(env.CONFIRMATIONS ?? "1"),
    windowSeconds: Number(env.WINDOW_SECONDS ?? "3600"),
    deskKeys,
    zcash: env.ZCASH_RPC_URL
      ? { url: env.ZCASH_RPC_URL, user: env.ZCASH_RPC_USER, password: env.ZCASH_RPC_PASSWORD, from: req("ZCASH_FROM") }
      : undefined,
    zcashNetwork: env.ZCASH_NETWORK === "test" ? "test" : "main",
    price: env.PRICE_SOURCE === "coingecko" ? { source: "coingecko" } : { source: "fixed", zecPerEth: Number(env.ZEC_PER_ETH ?? "0") },
    minPayoutZat: BigInt(env.MIN_PAYOUT_ZAT ?? "100000"),
    ledgerPath: env.LEDGER_PATH ?? "./ledger.json",
  };
}

type Log = (msg: string, extra?: Record<string, unknown>) => void;
const defaultLog: Log = (msg, extra) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...extra }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));

export interface RoundResult {
  pot: Address;
  status: "settled" | "skipped";
  reason?: string;
  round?: bigint;
  recipients?: number;
  txHash?: `0x${string}`;
}

export interface PayoutResult {
  paid: number;
  zat: bigint;
  txids: string[];
  waiting: { holder: Address; reason: string }[];
}

export interface KeeperDeps {
  wallet?: ZcashWallet;
  price?: PriceSource;
  ledger?: Ledger;
  randomSalt?: () => Hex;
}

const randomBytes32 = (): Hex => toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));

export class Keeper {
  readonly client: PublicClient;
  readonly ledger: Ledger;
  private readonly wallet;
  private readonly zcash?: ZcashWallet;
  private readonly price?: PriceSource;
  private readonly randomSalt: () => Hex;
  private readonly cache = new Map<Address, { logs: TransferLog[]; scannedTo: bigint; fromBlock: bigint }>();
  private deskKeys?: Map<number, CryptoKey>;

  constructor(
    readonly cfg: KeeperConfig,
    private readonly log: Log = defaultLog,
    deps: KeeperDeps = {},
  ) {
    const chain = defineChain({
      id: cfg.chainId,
      name: `chain-${cfg.chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [cfg.rpcUrl] } },
    });
    this.client = createPublicClient({ chain, transport: http(cfg.rpcUrl) }) as PublicClient;
    this.wallet = createWalletClient({ chain, transport: http(cfg.rpcUrl), account: privateKeyToAccount(cfg.privateKey) });
    this.ledger = deps.ledger ?? new Ledger(cfg.ledgerPath);
    this.randomSalt = deps.randomSalt ?? randomBytes32;
    this.zcash =
      deps.wallet ??
      (cfg.zcash
        ? new ZcashRpc(cfg.zcash.url, cfg.zcash.user ? { user: cfg.zcash.user, password: cfg.zcash.password ?? "" } : undefined)
        : undefined);
    this.price = deps.price ?? (cfg.price.source === "coingecko" ? new CoinGeckoPrice() : cfg.price.zecPerEth > 0 ? new FixedPrice(cfg.price.zecPerEth) : undefined);
  }

  async pots(): Promise<Address[]> {
    const count = await this.client.readContract({ address: this.cfg.launchpad, abi: launchpadAbi, functionName: "tokenCount" });
    const pots: Address[] = [];
    for (let offset = 0n; offset < count; offset += 200n) {
      const page = await this.client.readContract({
        address: this.cfg.launchpad,
        abi: launchpadAbi,
        functionName: "tokensPage",
        args: [offset, 200n],
      });
      pots.push(...page);
    }
    return pots;
  }

  /** One pass: settle every pot whose round is due, then pay what is owed in shielded ZEC. */
  async tick(): Promise<{ rounds: RoundResult[]; payout?: PayoutResult }> {
    const rounds: RoundResult[] = [];
    for (const pot of await this.pots()) {
      try {
        rounds.push(await this.runPot(pot));
      } catch (err) {
        const reason = err instanceof Error ? err.message.split("\n")[0] : String(err);
        this.log("round failed", { pot, reason });
        rounds.push({ pot, status: "skipped", reason });
      }
    }
    let payout: PayoutResult | undefined;
    if (this.payoutsEnabled()) {
      try {
        payout = await this.payOwed();
      } catch (err) {
        this.log("payout failed", { reason: err instanceof Error ? err.message.split("\n")[0] : String(err) });
      }
    }
    return { rounds, payout };
  }

  payoutsEnabled(): boolean {
    return Boolean(this.cfg.registry && this.zcash && this.price && this.cfg.zcash?.from && this.cfg.deskKeys.size > 0);
  }

  /** Ranks the pot's holders, commits to their weights and settles the pot's ETH to the ZEC payout desk. */
  async runPot(pot: Address): Promise<RoundResult> {
    const { vault } = this.cfg;
    const [balance, nextAt, roundCount, block] = await Promise.all([
      this.client.readContract({ address: vault, abi: vaultAbi, functionName: "potBalance", args: [pot] }),
      this.client.readContract({ address: vault, abi: vaultAbi, functionName: "nextRoundAt", args: [pot] }),
      this.client.readContract({ address: vault, abi: vaultAbi, functionName: "roundCount", args: [pot] }),
      this.client.getBlock(),
    ]);
    if (balance < this.cfg.minPotWei) return { pot, status: "skipped", reason: "pot below minimum" };
    if (nextAt > block.timestamp) return { pot, status: "skipped", reason: "round not due" };

    const windowEnd = block.number - this.cfg.confirmations;
    const windowStart = await this.windowStart(block.timestamp, block.number);
    const transfers = await this.transfers(pot, windowEnd);
    const exclude = await this.exclusions(pot);
    const ranked = rankHolders(transfers, { windowStart, windowEnd, exclude });
    if (ranked.length === 0) return { pot, status: "skipped", reason: "no eligible holders" };

    const round = roundCount + 1n;
    const leaves = weightLeaves(ranked, this.randomSalt);
    const total = totalWeight(leaves);
    const root = merkleRoot(leaves.map((l) => allocationLeaf(pot, round, total, l)));

    const { request } = await this.client.simulateContract({
      account: this.wallet.account,
      address: vault,
      abi: vaultAbi,
      functionName: "executeRound",
      args: [pot, root, leaves.length],
    });
    const txHash = await this.wallet.writeContract(request);
    const receipt = await this.client.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") throw new Error(`round reverted: ${txHash}`);

    let settled: { round: bigint; eth: bigint } | undefined;
    for (const l of receipt.logs) {
      if (l.address.toLowerCase() !== vault.toLowerCase()) continue;
      try {
        const ev = decodeEventLog({ abi: vaultAbi, data: l.data, topics: l.topics });
        if (ev.eventName === "RoundSettled") settled = { round: ev.args.round, eth: ev.args.eth };
      } catch {
        // other events
      }
    }
    if (!settled || settled.round !== round) throw new Error(`round settled without the expected event: ${txHash}`);

    const parts = splitPot(leaves, settled.eth);
    this.ledger.add(
      leaves.map((l, i) => ({
        pot,
        round: round.toString(),
        holder: l.holder,
        weight: l.weight.toString(),
        totalWeight: total.toString(),
        ethWei: parts[i]!.toString(),
        salt: l.salt,
        status: "owed",
      })),
    );
    this.log("round settled to ZEC desk", { pot, round, txHash, recipients: leaves.length, eth: settled.eth, windowStart, windowEnd });
    return { pot, status: "settled", round, recipients: leaves.length, txHash };
  }

  /**
   * Pays every owed allocation whose holder has registered a shielded address, as fully shielded ZEC payments,
   * then posts one receipt per round on-chain (ZEC total + a commitment to the payments, never per-holder data).
   * Holders without a shielded address stay owed and are paid in the first batch after they register.
   */
  async payOwed(): Promise<PayoutResult> {
    const result: PayoutResult = { paid: 0, zat: 0n, txids: [], waiting: [] };
    const owed = this.ledger.owed();
    if (owed.length === 0) return result;
    const zatPerEth = await this.price!.zatPerEth();

    const byHolder = new Map<string, LedgerEntry[]>();
    for (const e of owed) {
      const k = e.holder.toLowerCase();
      byHolder.set(k, [...(byHolder.get(k) ?? []), e]);
    }

    const ready: { address: string; entries: LedgerEntry[]; zat: bigint; holder: Address }[] = [];
    for (const entries of byHolder.values()) {
      const holder = entries[0]!.holder;
      const zat = entries.reduce((s, e) => s + weiToZat(BigInt(e.ethWei), zatPerEth), 0n);
      const address = await this.shieldedAddressOf(holder).catch((err: Error) => ({ error: err.message }));
      if (typeof address !== "string") {
        result.waiting.push({ holder, reason: address.error });
        continue;
      }
      if (zat < this.cfg.minPayoutZat) {
        result.waiting.push({ holder, reason: "below minimum payout, carried to the next batch" });
        continue;
      }
      ready.push({ address, entries, zat, holder });
    }

    for (let i = 0; i < ready.length; i += PAYMENTS_PER_TX) {
      const chunk = ready.slice(i, i + PAYMENTS_PER_TX);
      // mark first: an interrupted send is never paid twice (entries left in "sending" need a manual check)
      for (const r of chunk) for (const e of r.entries) e.status = "sending";
      this.ledger.save();

      const payments: ShieldedPayment[] = chunk.map((r) => ({ address: r.address, zat: r.zat, memo: PAYMENT_MEMO }));
      let txid: string;
      try {
        txid = await this.zcash!.sendShielded(this.cfg.zcash!.from, payments);
      } catch (err) {
        for (const r of chunk) for (const e of r.entries) e.status = "owed";
        this.ledger.save();
        throw err;
      }
      const paidAt = new Date().toISOString();
      for (const r of chunk) {
        for (const e of r.entries) {
          e.status = "paid";
          e.zat = weiToZat(BigInt(e.ethWei), zatPerEth).toString();
          e.txid = txid;
          e.paidAt = paidAt;
          e.receiptSalt = this.randomSalt();
        }
      }
      this.ledger.save();
      result.txids.push(txid);
      result.paid += chunk.length;
      result.zat += chunk.reduce((s, r) => s + r.zat, 0n);
      this.log("shielded ZEC payment sent", { txid, payments: chunk.length, zatPerEth });
      await this.postReceipts(chunk.flatMap((r) => r.entries));
    }
    return result;
  }

  private async postReceipts(entries: LedgerEntry[]) {
    const byRound = new Map<string, LedgerEntry[]>();
    for (const e of entries) {
      const k = `${e.pot}:${e.round}`;
      byRound.set(k, [...(byRound.get(k) ?? []), e]);
    }
    for (const group of byRound.values()) {
      const { pot, round } = group[0]!;
      const zat = group.reduce((s, e) => s + BigInt(e.zat!), 0n);
      const root = merkleRoot(group.map((e) => paymentLeaf(e.holder, BigInt(e.zat!), e.txid!, e.receiptSalt!)));
      const { request } = await this.client.simulateContract({
        account: this.wallet.account,
        address: this.cfg.vault,
        abi: vaultAbi,
        functionName: "confirmZecPayout",
        args: [pot, BigInt(round), zat, group.length, root],
      });
      const hash = await this.wallet.writeContract(request);
      await this.client.waitForTransactionReceipt({ hash });
      this.log("ZEC receipt posted", { pot, round, zat, payments: group.length, hash });
    }
  }

  /** Reads the holder's sealed address from the registry and opens it with the desk key. */
  async shieldedAddressOf(holder: Address): Promise<string> {
    const entry = await this.client.readContract({ address: this.cfg.registry!, abi: registryAbi, functionName: "entryOf", args: [holder] });
    if (entry.updatedAt === 0n) throw new Error("no shielded address registered yet");
    const keys = await this.loadDeskKeys();
    const key = keys.get(entry.keyVersion);
    if (!key) throw new Error(`no desk key for version ${entry.keyVersion}`);
    const address = await openShieldedAddress(hexToBytes(entry.sealedAddress), key, holder);
    const check = checkShieldedAddress(address, this.cfg.zcashNetwork);
    if (!check.ok) throw new Error(`registered address is not payable: ${check.reason}`);
    if (check.kind === "unified" && !hasShieldedReceiver(await this.zcash!.unifiedReceivers(check.address))) {
      throw new Error("unified address has no shielded receiver");
    }
    return check.address;
  }

  private async loadDeskKeys(): Promise<Map<number, CryptoKey>> {
    if (!this.deskKeys) {
      this.deskKeys = new Map();
      for (const [v, pkcs8] of this.cfg.deskKeys) this.deskKeys.set(v, await importDeskPrivateKey(pkcs8));
    }
    return this.deskKeys;
  }

  /**
   * The ranking window is the last `windowSeconds` (default one hour): a wallet must have held through the whole
   * window to count. A rolling window means a round can always run, and a wallet that buys minutes before the
   * round is not paid until it has held for a full window.
   */
  private async windowStart(nowTs: bigint, latest: bigint): Promise<bigint> {
    return this.blockAtOrAfter(nowTs - BigInt(this.cfg.windowSeconds), latest);
  }

  private async launchBlock(pot: Address): Promise<bigint> {
    const cached = this.cache.get(pot);
    if (cached) return cached.fromBlock;
    const launch = await this.client.readContract({ address: this.cfg.launchpad, abi: launchpadAbi, functionName: "launchOf", args: [pot] });
    const from = await this.blockAtOrAfter(launch.createdAt, await this.client.getBlockNumber());
    this.cache.set(pot, { logs: [], scannedTo: from - 1n, fromBlock: from });
    return from;
  }

  /** First block whose timestamp is >= ts (binary search over block timestamps). */
  private async blockAtOrAfter(ts: bigint, latest: bigint): Promise<bigint> {
    let lo = 0n;
    let hi = latest;
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      const b = await this.client.getBlock({ blockNumber: mid });
      if (b.timestamp < ts) lo = mid + 1n;
      else hi = mid;
    }
    return lo;
  }

  private async transfers(pot: Address, toBlock: bigint): Promise<TransferLog[]> {
    await this.launchBlock(pot);
    const entry = this.cache.get(pot)!;
    if (toBlock > entry.scannedTo) {
      const logs = await this.getLogsChunked({ address: pot, event: transferEvent, fromBlock: entry.scannedTo + 1n, toBlock });
      for (const l of logs) {
        entry.logs.push({
          from: l.args.from as Address,
          to: l.args.to as Address,
          value: l.args.value as bigint,
          blockNumber: l.blockNumber!,
          logIndex: l.logIndex!,
        });
      }
      entry.scannedTo = toBlock;
    }
    return entry.logs;
  }

  private async exclusions(pot: Address): Promise<string[]> {
    const { launchpad, vault } = this.cfg;
    const [launch, graduator] = await Promise.all([
      this.client.readContract({ address: launchpad, abi: launchpadAbi, functionName: "launchOf", args: [pot] }),
      this.client.readContract({ address: launchpad, abi: launchpadAbi, functionName: "graduator" }),
    ]);
    const list = [launchpad, vault, graduator, pot, DEAD, launch.vesting];
    if (launch.migrated) {
      const grads = await this.getLogsChunked({
        address: launchpad,
        event: parseAbiItem("event Graduated(address indexed token, address pool, uint256 eth, uint256 tokens)"),
        args: { token: pot },
        fromBlock: this.cache.get(pot)?.fromBlock ?? 0n,
      });
      for (const g of grads) list.push(g.args.pool as Address);
    }
    return list;
  }

  private async getLogsChunked<T extends Parameters<PublicClient["getLogs"]>[0]>(params: T & { fromBlock: bigint; toBlock?: bigint }) {
    const end = params.toBlock ?? (await this.client.getBlockNumber());
    const all = [];
    for (let from = params.fromBlock; from <= end; from += this.cfg.logChunk) {
      const to = from + this.cfg.logChunk - 1n > end ? end : from + this.cfg.logChunk - 1n;
      all.push(...(await this.client.getLogs({ ...params, fromBlock: from, toBlock: to } as never)));
    }
    return all as Awaited<ReturnType<PublicClient["getLogs"]>> as never as Array<{
      args: Record<string, unknown>;
      blockNumber: bigint | null;
      logIndex: number | null;
    }>;
  }
}
