import { describe, expect, it } from "vitest";
import { getChain, getChains, parseAddress, isTxHash, resolveChain, CHAINS, requireChain, UnsupportedChainError } from "./index";

describe("chain registry", () => {
  it("has unique ids and slugs", () => {
    const ids = new Set(CHAINS.map((c) => c.id));
    const slugs = new Set(CHAINS.map((c) => c.slug));
    expect(ids.size).toBe(CHAINS.length);
    expect(slugs.size).toBe(CHAINS.length);
  });
  it("includes all initial target networks", () => {
    for (const id of [56, 1, 8453, 42161, 10, 137, 43114, 4663]) expect(getChain(id, {})).toBeDefined();
  });
  it("resolves by slug, numeric string and id", () => {
    expect(getChain("bsc", {})?.id).toBe(56);
    expect(getChain("8453", {})?.slug).toBe("base");
    expect(getChain("ROBINHOOD", {})?.id).toBe(4663);
    expect(getChain("nope", {})).toBeUndefined();
    expect(() => requireChain("nope", {})).toThrow(UnsupportedChainError);
  });
  it("labels Robinhood testnet as testnet", () => {
    const t = getChain("robinhood-testnet", {})!;
    expect(t.testnet).toBe(true);
    expect(t.id).toBe(46630);
  });
  it("does not ship unverified Robinhood DEX addresses", () => {
    expect(getChain("robinhood", {})!.dexes).toHaveLength(0);
    expect(getChain("robinhood", {})!.features.dex).toBe(false);
  });
  it("registers Kinetiq's Elysium, not the Vulcan Forged chain", () => {
    const e = getChain("elysium", {})!;
    expect(e.id).toBe(99901);
    expect(e.nativeCurrency.symbol).toBe("HYPE");
    expect(getChain(1338, {})).toBeUndefined();
    expect(getChain("elysium-testnet", {})!.testnet).toBe(true);
    expect(getChain(999, {})!.slug).toBe("hyperevm");
  });
  it("ships no Elysium mainnet RPC until one is configured", () => {
    expect(getChain("elysium", {})!.rpcUrls).toHaveLength(0);
    expect(getChain("elysium", { RPC_URL_ELYSIUM: "https://p.example/rpc" })!.rpcUrls).toEqual(["https://p.example/rpc"]);
  });
  it("applies env overrides", () => {
    const base = CHAINS.find((c) => c.slug === "robinhood")!;
    const c = resolveChain(base, {
      RPC_URL_ROBINHOOD: "https://private.example/rpc",
      WRAPPED_NATIVE_ROBINHOOD: "0x4200000000000000000000000000000000000006",
      DEXES_ROBINHOOD: JSON.stringify([{ id: "x", name: "X", kind: "uniswap-v2", factory: "0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f" }]),
    });
    expect(c.rpcUrls[0]).toBe("https://private.example/rpc");
    expect(c.wrappedNative).toBe("0x4200000000000000000000000000000000000006");
    expect(c.features.dex).toBe(true);
    expect(base.dexes).toHaveLength(0);
  });
  it("every DEX factory and wrapped native is a valid address", () => {
    for (const c of getChains({})) {
      for (const d of c.dexes) expect(parseAddress(d.factory)).not.toBeNull();
      if (c.wrappedNative) expect(parseAddress(c.wrappedNative)).not.toBeNull();
    }
  });
});

describe("address validation", () => {
  it("accepts checksummed and lowercase", () => {
    expect(parseAddress("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2")).toBe("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
    expect(parseAddress("0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2")).toBe("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
  });
  it("rejects bad checksum, length and junk", () => {
    expect(parseAddress("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756cc2")).toBeNull();
    expect(parseAddress("0x1234")).toBeNull();
    expect(parseAddress("hello")).toBeNull();
  });
  it("detects tx hashes", () => {
    expect(isTxHash("0x" + "a".repeat(64))).toBe(true);
    expect(isTxHash("0x" + "a".repeat(40))).toBe(false);
  });
});
