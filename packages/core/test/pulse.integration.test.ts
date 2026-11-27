import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseUnits, type Address } from "viem";
import { startEvm, account, type LocalEvm } from "./evm";
import { fetchChainPulse } from "../src/pulse";

let evm: LocalEvm;
let token: Address;

beforeAll(async () => {
  evm = await startEvm();
  token = await evm.deploy("SimpleToken", ["Pulse Test", "PULSE", 18, parseUnits("1000000", 18)]);
  for (let i = 0; i < 3; i++) await evm.write(token, "SimpleToken", "transfer", ["0x00000000000000000000000000000000000000b0", parseUnits("1", 18)]);
});
afterAll(async () => evm?.close());

describe("fetchChainPulse (real EVM)", () => {
  it("samples the head and resolves deployed contract addresses from receipts", async () => {
    const p = await fetchChainPulse(evm.chain, evm.client, { blocks: 10 });
    expect(BigInt(p.window.toBlock)).toBe(await evm.client.getBlockNumber());
    expect(p.txCount).toBe(4);
    expect(p.deployments).toHaveLength(1);
    expect(p.deployments[0]!.contract).toBe(token.toLowerCase());
    expect(p.deployments[0]!.deployer).toBe(account.address.toLowerCase());
    expect(p.topContracts[0]).toMatchObject({ address: token.toLowerCase(), txCount: 3 });
    expect(p.topMethods[0]).toMatchObject({ selector: "0xa9059cbb", txCount: 3 });
    expect(p.topSenders[0]).toMatchObject({ address: account.address.toLowerCase(), txCount: 4 });
    expect(p.baseFeeWei).not.toBeNull();
  });
  it("clamps the sample to the chain's height", async () => {
    const p = await fetchChainPulse(evm.chain, evm.client, { blocks: 200 });
    expect(p.window.fromBlock).toBe("0");
  });
});
