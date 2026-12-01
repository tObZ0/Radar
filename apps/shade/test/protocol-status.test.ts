import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublicClient, http, type Address } from "viem";
import { startEvm, localChain, type LocalEvm } from "@shade/stealth/testing";
import { parsePublicEnv } from "@/config/env";
import { buildNetworks, type ShadeNetwork } from "@/config/networks";
import { verifyProtocol } from "@/lib/protocol-status";

function localNetwork(announcer?: Address, registry?: Address): ShadeNetwork {
  const nets = buildNetworks(
    parsePublicEnv({
      NEXT_PUBLIC_LOCAL_RPC_URL: "http://local.invalid",
      NEXT_PUBLIC_LOCAL_CHAIN_ID: String(localChain.id),
      ...(announcer ? { NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS: announcer } : {}),
      ...(registry ? { NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS: registry } : {}),
    }),
  );
  return nets.find((n) => n.key === "local")!;
}

describe("verifyProtocol (local EVM)", () => {
  let evm: LocalEvm;
  let announcer: Address;
  let registry: Address;

  beforeAll(async () => {
    evm = await startEvm();
    ({ announcer, registry } = await evm.deployCanonical());
  });
  afterAll(async () => evm?.close());

  it("verifies canonical deployments and enables features", async () => {
    const s = await verifyProtocol(localNetwork(announcer, registry), evm.client);
    expect(s.rpcOk).toBe(true);
    expect(s.announcer).toEqual({ status: "verified" });
    expect(s.registry).toEqual({ status: "verified" });
    expect(s.canAnnounce).toBe(true);
    expect(s.canUseRegistry).toBe(true);
  });

  it("disables features when addresses are missing, empty or hold other code", async () => {
    const s1 = await verifyProtocol(localNetwork(), evm.client);
    expect(s1.announcer.status).toBe("unconfigured");
    expect(s1.canAnnounce).toBe(false);

    const s2 = await verifyProtocol(localNetwork("0x000000000000000000000000000000000000dEaD", announcer), evm.client);
    expect(s2.announcer.status).toBe("missing");
    expect(s2.registry.status).toBe("mismatch"); // announcer code at the registry slot
    expect(s2.canAnnounce).toBe(false);
    expect(s2.canUseRegistry).toBe(false);
  });

  it("refuses an RPC that reports a different chain id", async () => {
    const [mainnet] = buildNetworks(parsePublicEnv({}));
    const s = await verifyProtocol(mainnet!, evm.client); // local node is chain 31337, config says 99901
    expect(s.rpcOk).toBe(false);
    expect(s.rpcError).toMatch(/does not match/);
    expect(s.canAnnounce).toBe(false);
  });

  it("reports an unreachable RPC without throwing", async () => {
    const broken = { getChainId: () => Promise.reject(new Error("ECONNREFUSED")), getBlockNumber: () => Promise.reject(new Error("x")), getCode: () => Promise.reject(new Error("x")) };
    const s = await verifyProtocol(localNetwork(announcer, registry), broken);
    expect(s.rpcOk).toBe(false);
    expect(s.rpcError).toBe("ECONNREFUSED");
  });
});

describe.runIf(process.env.LIVE_RPC === "1")("verifyProtocol (live Elysium mainnet)", () => {
  it("verifies the canonical contracts on chain 99901", async () => {
    const [mainnet] = buildNetworks(parsePublicEnv({}));
    const client = createPublicClient({ chain: mainnet!.chain, transport: http() });
    const s = await verifyProtocol(mainnet!, client);
    expect(s.rpcOk).toBe(true);
    expect(s.canAnnounce).toBe(true);
    expect(s.canUseRegistry).toBe(true);
  }, 30_000);
});
