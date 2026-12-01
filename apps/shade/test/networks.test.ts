import { describe, expect, it } from "vitest";
import { CANONICAL_ANNOUNCER_ADDRESS, CANONICAL_REGISTRY_ADDRESS } from "@shade/stealth";
import { parsePublicEnv } from "@/config/env";
import { buildNetworks, defaultNetwork } from "@/config/networks";

const build = (raw: Record<string, string>) => buildNetworks(parsePublicEnv(raw));

describe("buildNetworks", () => {
  it("defaults to Elysium mainnet with viem's endpoints and the verified contracts", () => {
    const [main, ...rest] = build({});
    expect(rest).toHaveLength(0);
    expect(main!.chain.id).toBe(99901);
    expect(main!.chain.nativeCurrency.symbol).toBe("HYPE");
    expect(main!.chain.rpcUrls.default.http[0]).toBe("https://rpc.elysium.kinetiq.xyz");
    expect(main!.explorerUrl).toBe("https://elysium.kinetiq.xyz");
    expect(main!.announcer).toEqual({ address: CANONICAL_ANNOUNCER_ADDRESS, startBlock: 781319n, source: "verified" });
    expect(main!.registry).toEqual({ address: CANONICAL_REGISTRY_ADDRESS, startBlock: 781450n, source: "verified" });
  });

  it("applies RPC, explorer and contract overrides from env", () => {
    const [main] = build({
      NEXT_PUBLIC_ELYSIUM_RPC_URL: "https://my-node.example.org",
      NEXT_PUBLIC_ELYSIUM_EXPLORER_URL: "https://scan.example.org",
      NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS: "0x1111111111111111111111111111111111111111",
      NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK: "42",
    });
    expect(main!.chain.rpcUrls.default.http).toEqual(["https://my-node.example.org"]);
    expect(main!.explorerUrl).toBe("https://scan.example.org");
    expect(main!.announcer).toEqual({ address: "0x1111111111111111111111111111111111111111", startBlock: 42n, source: "env" });
    expect(main!.registry?.source).toBe("verified");
  });

  it("never invents testnet contract addresses", () => {
    const nets = build({ NEXT_PUBLIC_ENABLE_TESTNET: "true" });
    const test = nets.find((n) => n.key === "elysium-testnet")!;
    expect(test.chain.id).toBe(99801);
    expect(test.testnet).toBe(true);
    expect(test.announcer).toBeUndefined();
    expect(test.registry).toBeUndefined();
  });

  it("adds a local development chain only when configured", () => {
    const nets = build({
      NEXT_PUBLIC_LOCAL_RPC_URL: "http://127.0.0.1:8545",
      NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS: "0x2222222222222222222222222222222222222222",
    });
    const local = nets.find((n) => n.key === "local")!;
    expect(local.chain.id).toBe(31337);
    expect(local.announcer?.address).toBe("0x2222222222222222222222222222222222222222");
    expect(local.registry).toBeUndefined();
  });

  it("rejects duplicate chain ids", () => {
    expect(() => build({ NEXT_PUBLIC_LOCAL_RPC_URL: "http://127.0.0.1:8545", NEXT_PUBLIC_LOCAL_CHAIN_ID: "99901" })).toThrow(/duplicate chain id/);
  });

  it("selects the default network and validates it", () => {
    const env = parsePublicEnv({ NEXT_PUBLIC_ENABLE_TESTNET: "1", NEXT_PUBLIC_DEFAULT_CHAIN_ID: "99801" });
    expect(defaultNetwork(buildNetworks(env), env).chain.id).toBe(99801);
    const bad = parsePublicEnv({ NEXT_PUBLIC_DEFAULT_CHAIN_ID: "99801" });
    expect(() => defaultNetwork(buildNetworks(bad), bad)).toThrow(/not an enabled network/);
  });
});
