import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  defineChain,
  http,
  parseAbi,
  parseAbiItem,
  type Address,
  type PublicClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { launchpadAbi, vaultAbi } from "@stockpot/abi";
import { rankHolders, withSlippage, type TransferLog } from "./ranking.js";

const DEAD = "0x000000000000000000000000000000000000dEaD";
const ETH = "0x0000000000000000000000000000000000000000";
const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const quoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);

export interface KeeperConfig {
  rpcUrl: string;
  chainId: number;
  launchpad: Address;
  vault: Address;
  privateKey: `0x${string}`;
  minPotWei: bigint;
  slippageBps: number;
  quoterV2?: Address;
  weth?: Address;
  /** Only for local mocks: execute swaps with no slippage floor when no quoter is configured. */
  allowUnprotectedSwaps: boolean;
  logChunk: bigint;
  confirmations: bigint;
  /** How long a wallet must have held to be paid in a round. */
  windowSeconds: number;
}

export function configFromEnv(env = process.env): KeeperConfig {
  const req = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`missing env ${k}`);
    return v;
  };
  return {
    rpcUrl: req("RPC_URL"),
    chainId: Number(req("CHAIN_ID")),
    launchpad: req("LAUNCHPAD") as Address,
    vault: req("VAULT") as Address,
    privateKey: req("KEEPER_PRIVATE_KEY") as `0x${string}`,
    minPotWei: BigInt(env.MIN_POT_WEI ?? "1000000000000000"),
    slippageBps: Number(env.SLIPPAGE_BPS ?? "100"),
    quoterV2: env.QUOTER_V2 as Address | undefined,
    weth: env.WETH as Address | undefined,
    allowUnprotectedSwaps: env.ALLOW_UNPROTECTED_SWAPS === "true",
    logChunk: BigInt(env.LOG_CHUNK ?? "50000"),
    confirmations: BigInt(env.CONFIRMATIONS ?? "1"),
    windowSeconds: Number(env.WINDOW_SECONDS ?? "3600"),
  };
}

type Log = (msg: string, extra?: Record<string, unknown>) => void;
const defaultLog: Log = (msg, extra) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), msg, ...extra }, (_, v) => (typeof v === "bigint" ? v.toString() : v)));

export interface RoundResult {
  pot: Address;
  status: "executed" | "skipped";
  reason?: string;
  recipients?: number;
  txHash?: `0x${string}`;
}

export class Keeper {
  readonly client: PublicClient;
  private readonly wallet;
  private readonly cache = new Map<Address, { logs: TransferLog[]; scannedTo: bigint; fromBlock: bigint }>();

  constructor(
    readonly cfg: KeeperConfig,
    private readonly log: Log = defaultLog,
  ) {
    const chain = defineChain({
      id: cfg.chainId,
      name: `chain-${cfg.chainId}`,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [cfg.rpcUrl] } },
    });
    this.client = createPublicClient({ chain, transport: http(cfg.rpcUrl) }) as PublicClient;
    this.wallet = createWalletClient({ chain, transport: http(cfg.rpcUrl), account: privateKeyToAccount(cfg.privateKey) });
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

  /** Runs one pass over every pot whose round is due. */
  async tick(): Promise<RoundResult[]> {
    const results: RoundResult[] = [];
    for (const pot of await this.pots()) {
      try {
        results.push(await this.runPot(pot));
      } catch (err) {
        const reason = err instanceof Error ? err.message.split("\n")[0] : String(err);
        this.log("round failed", { pot, reason });
        results.push({ pot, status: "skipped", reason });
      }
    }
    return results;
  }

  async runPot(pot: Address): Promise<RoundResult> {
    const { vault } = this.cfg;
    const [balance, nextAt, block] = await Promise.all([
      this.client.readContract({ address: vault, abi: vaultAbi, functionName: "potBalance", args: [pot] }),
      this.client.readContract({ address: vault, abi: vaultAbi, functionName: "nextRoundAt", args: [pot] }),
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

    const minOuts = await this.minOuts(pot, balance);
    if (!minOuts) return { pot, status: "skipped", reason: "no quoter configured for a basket asset" };

    const { request } = await this.client.simulateContract({
      account: this.wallet.account,
      address: vault,
      abi: vaultAbi,
      functionName: "executeRound",
      args: [pot, ranked.map((h) => h.address), ranked.map((h) => h.loyalBalance), minOuts],
    });
    const txHash = await this.wallet.writeContract(request);
    const receipt = await this.client.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") throw new Error(`round reverted: ${txHash}`);
    this.log("round executed", { pot, txHash, recipients: ranked.length, ethSpent: balance, windowStart, windowEnd });
    return { pot, status: "executed", recipients: ranked.length, txHash };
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

  /** Slippage floors per basket asset, in portfolio order, mirroring the vault's ETH split. */
  private async minOuts(pot: Address, amount: bigint): Promise<bigint[] | null> {
    const { vault } = this.cfg;
    const [assets, weights] = await this.client.readContract({ address: vault, abi: vaultAbi, functionName: "portfolioOf", args: [pot] });
    const out: bigint[] = [];
    let spent = 0n;
    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i]!;
      const ethIn = i === assets.length - 1 ? amount - spent : (amount * BigInt(weights[i]!)) / 10_000n;
      spent += ethIn;
      if (asset === ETH || ethIn === 0n) {
        out.push(0n);
        continue;
      }
      if (this.cfg.quoterV2 && this.cfg.weth) {
        const cfg = await this.client.readContract({ address: vault, abi: vaultAbi, functionName: "assetConfig", args: [asset] });
        const [fee] = decodeAbiParameters([{ type: "uint24" }], cfg.adapterData);
        const { result } = await this.client.simulateContract({
          address: this.cfg.quoterV2,
          abi: quoterAbi,
          functionName: "quoteExactInputSingle",
          args: [{ tokenIn: this.cfg.weth, tokenOut: asset, amountIn: ethIn, fee, sqrtPriceLimitX96: 0n }],
        });
        out.push(withSlippage(result[0], this.cfg.slippageBps));
      } else if (this.cfg.allowUnprotectedSwaps) {
        out.push(0n);
      } else {
        return null;
      }
    }
    return out;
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
