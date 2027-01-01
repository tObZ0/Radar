import { createBlock } from "@ethereumjs/block";
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { createEVM } from "@ethereumjs/evm";
import { createTxFromRLP } from "@ethereumjs/tx";
import { Account, createAddressFromString, hexToBytes } from "@ethereumjs/util";
import { createVM, runTx } from "@ethereumjs/vm";
import { bytesToHex, decodeErrorResult, keccak256, numberToHex, type Hex } from "viem";
import * as ml from "xlayer-pqc/ml-dsa";
import * as slh from "xlayer-pqc/slh-dsa";

/**
 * An in-process EVM with chain ID 1952 and both PQC precompiles at their real addresses,
 * emulated with the official SDK. It executes real signed transactions, so tests exercise
 * actual receipts and logs. It is NOT X Layer: live.test.ts checks the real network.
 */
export async function createLocalXLayer(opts: { precompiles?: boolean } = {}) {
  const common = new Common({ chain: { ...Mainnet, chainId: 1952 }, hardfork: Hardfork.Cancun });
  const emulate = (gas: (n: number) => bigint, run: (d: Uint8Array) => boolean) => (input: { data: Uint8Array; gasLimit: bigint }) => {
    const cost = gas(input.data.length);
    let valid = false;
    try {
      valid = run(input.data);
    } catch {
      valid = false; // like the real precompiles, malformed input yields 0 and never reverts
    }
    void input.gasLimit;
    return { executionGasUsed: cost, returnValue: ml.encodeOutput(valid) };
  };
  const evm = await createEVM({
    common,
    customPrecompiles:
      opts.precompiles === false
        ? []
        : [
            {
              address: createAddressFromString(ml.ML_DSA_PRECOMPILE_ADDRESS_HEX),
              function: emulate((n) => BigInt(ml.estimateGas(Math.max(0, n - ml.MIN_INPUT_LEN))), ml.verifyInput),
            },
            {
              address: createAddressFromString(slh.SLH_DSA_PRECOMPILE_ADDRESS_HEX),
              function: emulate(() => BigInt(slh.SLH_DSA_PRECOMPILE_GAS), slh.verifyInput),
            },
          ],
  });
  const vm = await createVM({ common, evm, stateManager: evm.stateManager });
  const receipts = new Map<string, Record<string, unknown>>();
  const transactions = new Map<string, Record<string, unknown>>();
  let height = 100n;
  const blockHash = (n: bigint) => keccak256(numberToHex(n, { size: 32 }));
  const header = (n: bigint) => ({ number: n, gasLimit: 30_000_000n, baseFeePerGas: 1n, timestamp: 1_800_000_000n + n });
  const addr = (a: string) => createAddressFromString(a);

  async function call(p: { from?: string; to?: string; data?: string; input?: string }) {
    await vm.stateManager.checkpoint();
    try {
      const r = await vm.evm.runCall({
        caller: addr(p.from ?? `0x${"0".repeat(39)}1`),
        to: p.to ? addr(p.to) : undefined,
        data: hexToBytes((p.data ?? p.input ?? "0x") as Hex),
        gasLimit: 30_000_000n,
        block: createBlock({ header: header(height) }, { common }),
      });
      return { ...r.execResult, out: bytesToHex(r.execResult.returnValue) };
    } finally {
      await vm.stateManager.revert();
    }
  }

  async function sendRaw(raw: Hex): Promise<Hex> {
    const tx = createTxFromRLP(hexToBytes(raw), { common });
    height += 1n;
    const block = createBlock({ header: header(height) }, { common });
    const r = await runTx(vm, { tx, block });
    const hash = bytesToHex(tx.hash());
    const ok = !r.execResult.exceptionError;
    const from = tx.getSenderAddress().toString();
    const logs = (r.execResult.logs ?? []).map(([address, topics, data], i) => ({
      address: bytesToHex(address),
      topics: topics.map((t) => bytesToHex(t)),
      data: bytesToHex(data),
      blockNumber: numberToHex(height),
      blockHash: blockHash(height),
      transactionHash: hash,
      transactionIndex: "0x0",
      logIndex: numberToHex(i),
      removed: false,
    }));
    const where = { blockNumber: numberToHex(height), blockHash: blockHash(height), transactionIndex: "0x0", from, to: tx.to?.toString() ?? null };
    receipts.set(hash, {
      ...where,
      transactionHash: hash,
      status: ok ? "0x1" : "0x0",
      contractAddress: r.createdAddress?.toString() ?? null,
      gasUsed: numberToHex(r.totalGasSpent),
      cumulativeGasUsed: numberToHex(r.totalGasSpent),
      effectiveGasPrice: "0x1",
      logs,
      logsBloom: `0x${"0".repeat(512)}`,
      type: "0x2",
    });
    transactions.set(hash, {
      ...where,
      hash,
      nonce: numberToHex(tx.nonce),
      value: "0x0",
      gas: numberToHex(tx.gasLimit),
      input: bytesToHex(tx.data),
      type: "0x2",
      chainId: "0x7a0",
      maxFeePerGas: "0x1",
      maxPriorityFeePerGas: "0x0",
      accessList: [],
    });
    return hash;
  }

  async function rpc(method: string, params: unknown[] = []): Promise<unknown> {
    switch (method) {
      case "eth_chainId":
        return "0x7a0";
      case "eth_blockNumber":
        return numberToHex(height);
      case "eth_call": {
        const r = await call(params[0] as never);
        if (r.exceptionError) throw { code: 3, message: "execution reverted", data: r.out };
        return r.out;
      }
      case "eth_estimateGas": {
        const r = await call(params[0] as never);
        if (r.exceptionError) throw { code: 3, message: "execution reverted", data: r.out };
        return "0x1e8480";
      }
      case "eth_getCode":
        return bytesToHex(await vm.stateManager.getCode(addr(params[0] as string)));
      case "eth_getBalance":
        return numberToHex((await vm.stateManager.getAccount(addr(params[0] as string)))?.balance ?? 0n);
      case "eth_getTransactionCount":
        return numberToHex((await vm.stateManager.getAccount(addr(params[0] as string)))?.nonce ?? 0n);
      case "eth_gasPrice":
      case "eth_maxPriorityFeePerGas":
        return "0x1";
      case "eth_getBlockByNumber": {
        const tag = params[0] as string;
        const n = tag.startsWith("0x") ? BigInt(tag) : height;
        return { number: numberToHex(n), hash: blockHash(n), baseFeePerGas: "0x1", timestamp: numberToHex(1_800_000_000n + n), gasLimit: "0x1c9c380", gasUsed: "0x0", transactions: [] };
      }
      case "eth_sendRawTransaction":
        return sendRaw(params[0] as Hex);
      case "eth_getTransactionReceipt":
        return receipts.get(params[0] as string) ?? null;
      case "eth_getTransactionByHash":
        return transactions.get(params[0] as string) ?? null;
      default:
        throw { code: -32601, message: `Method not supported by the test EVM: ${method}` };
    }
  }

  return {
    rpc,
    call,
    fund: (address: string) => vm.stateManager.putAccount(addr(address), new Account(0n, 10n ** 18n)),
    decodeError: (abi: readonly unknown[], data: Hex) => decodeErrorResult({ abi, data } as never) as { errorName: string; args?: readonly unknown[] },
  };
}
