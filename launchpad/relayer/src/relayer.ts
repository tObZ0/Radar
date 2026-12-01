import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  isAddress,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { elysiumChain, launchpadAbi, type Authorization, type LaunchConfig, type SpendProof } from "@nocturne/sdk";
import type { RelayerConfig } from "./config.js";
import { DuplicateJobError, type Job, type JobStore } from "./store.js";

export class RelayError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Wire format: every integer is a decimal string. */
export interface LaunchRequest {
  config: {
    name: string;
    symbol: string;
    totalSupply: string;
    devAllocationBps: number;
    bondAmount: string;
    lockDuration: string;
    payout: string;
  };
  authorization: {
    identity: string;
    identityNonce: string;
    pool: string;
    relayer: string;
    relayerFee: string;
    deadline: string;
  };
  proof: { merkleTreeRoot: string; nullifier: string; points: string[] };
  signature: string;
}

export interface EarlyExitRequest {
  launchId: string;
  relayerFee: string;
  deadline: string;
  signature: string;
}

const UINT = /^[0-9]{1,78}$/;
function big(v: unknown, field: string): bigint {
  if (typeof v !== "string" || !UINT.test(v)) throw new RelayError(400, `invalid ${field}`);
  return BigInt(v);
}
function addr(v: unknown, field: string): Address {
  if (typeof v !== "string" || !isAddress(v)) throw new RelayError(400, `invalid ${field}`);
  return v as Address;
}
function hex(v: unknown, field: string): Hex {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]*$/.test(v)) throw new RelayError(400, `invalid ${field}`);
  return v as Hex;
}

export function parseLaunchRequest(body: unknown): { c: LaunchConfig; a: Authorization; p: SpendProof; sig: Hex } {
  const b = body as LaunchRequest;
  if (!b?.config || !b.authorization || !b.proof) throw new RelayError(400, "malformed request");
  const { config: c, authorization: a, proof: p } = b;
  if (typeof c.name !== "string" || typeof c.symbol !== "string") throw new RelayError(400, "invalid name/symbol");
  if (!Number.isInteger(c.devAllocationBps)) throw new RelayError(400, "invalid devAllocationBps");
  if (!Array.isArray(p.points) || p.points.length !== 8) throw new RelayError(400, "invalid proof points");
  return {
    c: {
      name: c.name,
      symbol: c.symbol,
      totalSupply: big(c.totalSupply, "totalSupply"),
      devAllocationBps: c.devAllocationBps,
      bondAmount: big(c.bondAmount, "bondAmount"),
      lockDuration: big(c.lockDuration, "lockDuration"),
      payout: addr(c.payout, "payout"),
    },
    a: {
      identity: addr(a.identity, "identity"),
      identityNonce: big(a.identityNonce, "identityNonce"),
      pool: addr(a.pool, "pool"),
      relayer: addr(a.relayer, "relayer"),
      relayerFee: big(a.relayerFee, "relayerFee"),
      deadline: big(a.deadline, "deadline"),
    },
    p: {
      merkleTreeRoot: big(p.merkleTreeRoot, "merkleTreeRoot"),
      nullifier: big(p.nullifier, "nullifier"),
      points: p.points.map((x, i) => big(x, `points[${i}]`)) as unknown as SpendProof["points"],
    },
    sig: hex(b.signature, "signature"),
  };
}

/** Rough upper bound used only for quoting before the proof exists; submission re-checks with a real simulation. */
const LAUNCH_GAS_QUOTE = 3_600_000n;
const EARLY_EXIT_GAS_QUOTE = 400_000n;

export class Relayer {
  readonly account: PrivateKeyAccount;
  readonly publicClient: PublicClient;
  readonly wallet: WalletClient;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly cfg: RelayerConfig,
    readonly store: JobStore,
  ) {
    this.account = privateKeyToAccount(cfg.privateKey);
    const chain = elysiumChain({ rpcUrl: cfg.rpcUrl });
    this.publicClient = createPublicClient({ chain, transport: http(cfg.rpcUrl) }) as PublicClient;
    this.wallet = createWalletClient({ chain, transport: http(cfg.rpcUrl), account: this.account });
  }

  async info() {
    const [chainId, balance] = await Promise.all([
      this.publicClient.getChainId(),
      this.publicClient.getBalance({ address: this.account.address }),
    ]);
    return {
      relayer: this.account.address,
      chainId,
      chainIdMatches: chainId === this.cfg.deployment.chainId,
      launchpad: this.cfg.deployment.launchpad,
      pools: this.cfg.deployment.pools,
      balance: balance.toString(),
      feeMarginBps: this.cfg.feeMarginBps.toString(),
      minFee: this.cfg.minFeeWei.toString(),
    };
  }

  async quote(kind: "launch" | "early-exit") {
    const gasPrice = await this.publicClient.getGasPrice();
    const gas = kind === "launch" ? LAUNCH_GAS_QUOTE : EARLY_EXIT_GAS_QUOTE;
    const fee = this.requiredFee(gas, gasPrice);
    return { fee: fee.toString(), gasPrice: gasPrice.toString(), gas: gas.toString() };
  }

  private requiredFee(gas: bigint, gasPrice: bigint) {
    const f = (gas * gasPrice * (10_000n + this.cfg.feeMarginBps)) / 10_000n;
    return f > this.cfg.minFeeWei ? f : this.cfg.minFeeWei;
  }

  /** Serialises submissions so the relayer's own nonce never races. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async submitLaunch(body: unknown): Promise<Job> {
    const { c, a, p, sig } = parseLaunchRequest(body);
    const d = this.cfg.deployment;
    if (a.relayer.toLowerCase() !== this.account.address.toLowerCase()) {
      throw new RelayError(400, "authorization is bound to a different relayer");
    }
    if (!d.pools.map((x) => x.toLowerCase()).includes(a.pool.toLowerCase())) throw new RelayError(400, "unknown pool");
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (a.deadline < now + 30n) throw new RelayError(400, "deadline too close or expired");

    // Simulation runs the real contract: proof, nullifier, nonce, signature and bounds are all checked
    // on-chain before the relayer spends any gas.
    // abitype cannot infer fixed-size uint256[8] tuples from our SpendProof type; the shape is validated above.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const args = [c, a, p, sig] as any;
    const gas = await this.simulate(() =>
      this.publicClient.estimateContractGas({
        address: d.launchpad,
        abi: launchpadAbi,
        functionName: "launch",
        args,
        account: this.account,
      }),
    );
    const gasPrice = await this.publicClient.getGasPrice();
    const needed = this.requiredFee(gas, gasPrice);
    if (a.relayerFee < needed) throw new RelayError(402, `relayer fee too low: need at least ${needed} wei`);

    const job = await this.createJob("launch", `nullifier:${p.nullifier}`);
    void this.serial(async () => {
      try {
        const hash = await this.wallet.writeContract({
          address: d.launchpad,
          abi: launchpadAbi,
          functionName: "launch",
          args,
          account: this.account,
          chain: this.wallet.chain,
          gas: (gas * 12n) / 10n,
        });
        await this.store.update(job.id, { status: "submitted", txHash: hash });
        await this.track(job.id, hash);
      } catch (e) {
        await this.store.update(job.id, { status: "failed", error: shortError(e) });
      }
    });
    return job;
  }

  async submitEarlyExit(body: unknown): Promise<Job> {
    const b = body as EarlyExitRequest;
    const launchId = big(b?.launchId, "launchId");
    const fee = big(b?.relayerFee, "relayerFee");
    const deadline = big(b?.deadline, "deadline");
    const sig = hex(b?.signature, "signature");
    const args = [launchId, this.account.address, fee, deadline, sig] as const;
    const gas = await this.simulate(() =>
      this.publicClient.estimateContractGas({
        address: this.cfg.deployment.launchpad,
        abi: launchpadAbi,
        functionName: "earlyExit",
        args,
        account: this.account,
      }),
    );
    const needed = this.requiredFee(gas, await this.publicClient.getGasPrice());
    if (fee < needed) throw new RelayError(402, `relayer fee too low: need at least ${needed} wei`);
    const job = await this.createJob("early-exit", `exit:${launchId}`);
    void this.serial(() => this.send(job, "earlyExit", args, gas));
    return job;
  }

  /** Release is permissionless and pays the developer's committed payout address; relayed free of charge. */
  async submitRelease(body: unknown): Promise<Job> {
    const launchId = big((body as { launchId?: unknown })?.launchId, "launchId");
    const args = [launchId] as const;
    const gas = await this.simulate(() =>
      this.publicClient.estimateContractGas({
        address: this.cfg.deployment.launchpad,
        abi: launchpadAbi,
        functionName: "release",
        args,
        account: this.account,
      }),
    );
    const job = await this.createJob("release", `release:${launchId}`);
    void this.serial(() => this.send(job, "release", args, gas));
    return job;
  }

  private async send(job: Job, fn: "earlyExit" | "release", args: readonly unknown[], gas: bigint) {
    try {
      const hash = await this.wallet.writeContract({
        address: this.cfg.deployment.launchpad,
        abi: launchpadAbi,
        functionName: fn,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        args: args as any,
        account: this.account,
        chain: this.wallet.chain,
        gas: (gas * 12n) / 10n,
      });
      await this.store.update(job.id, { status: "submitted", txHash: hash });
      await this.track(job.id, hash);
    } catch (e) {
      await this.store.update(job.id, { status: "failed", error: shortError(e) });
    }
  }

  private async createJob(kind: Job["kind"], key: string) {
    try {
      return await this.store.create(kind, key);
    } catch (e) {
      if (e instanceof DuplicateJobError) throw new RelayError(409, "this authorization was already relayed");
      throw e;
    }
  }

  private async simulate(fn: () => Promise<bigint>): Promise<bigint> {
    try {
      return await fn();
    } catch (e) {
      throw new RelayError(422, `simulation reverted: ${shortError(e)}`);
    }
  }

  private async track(jobId: string, hash: Hex) {
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success") {
      await this.store.update(jobId, { status: "failed", error: "transaction reverted" });
      return;
    }
    let launchId: string | null = null;
    for (const log of receipt.logs) {
      try {
        const ev = decodeEventLog({ abi: launchpadAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "LaunchCreated") launchId = (ev.args as { launchId: bigint }).launchId.toString();
      } catch {
        /* not a launchpad event */
      }
    }
    await this.store.update(jobId, { status: "confirmed", launchId });
  }
}

export function shortError(e: unknown): string {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert?.data?.errorName) return revert.data.errorName;
    return e.shortMessage;
  }
  return e instanceof Error ? e.message.slice(0, 200) : "unknown error";
}
