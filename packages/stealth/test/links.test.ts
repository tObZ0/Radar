import { describe, expect, it } from "vitest";
import { getAddress } from "viem";
import { decodeReceipt, encodeReceipt, formatMetaAddressURI, keysFromPrivateKeys, metaAddressOf, parsePaymentInput, randomPrivateKey } from "../src";

const meta = metaAddressOf(keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey()));
const uri = formatMetaAddressURI(meta);

describe("parsePaymentInput", () => {
  it("accepts pay links, URIs, bare meta-addresses and plain addresses", () => {
    expect(parsePaymentInput(`https://shade.example/pay#to=${uri}`)).toEqual({ kind: "meta", meta, chain: "elysium" });
    expect(parsePaymentInput(`#to=${uri}`)).toEqual({ kind: "meta", meta, chain: "elysium" });
    expect(parsePaymentInput(uri)).toEqual({ kind: "meta", meta, chain: "elysium" });
    expect(parsePaymentInput(uri.slice("st:elysium:".length))).toEqual({ kind: "meta", meta });
    expect(parsePaymentInput("0x70997970c51812dc3a010c7d01b50e0d17dc79c8")).toEqual({ kind: "address", address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" });
    expect(parsePaymentInput("https://shade.example/pay#req=abc")).toEqual({ kind: "request", encoded: "abc" });
  });

  it("rejects everything else with a readable error", () => {
    expect(() => parsePaymentInput("")).toThrow(/Enter/);
    expect(() => parsePaymentInput("hello")).toThrow(/Not a recognised/);
    expect(() => parsePaymentInput("https://example.com/#foo=1")).toThrow(/does not contain/);
    expect(() => parsePaymentInput(`https://shade.example/pay#to=st:elysium:0x02${"ff".repeat(32)}`)).toThrow();
  });
});

describe("receipts", () => {
  const r = {
    chainId: 99901,
    stealthAddress: getAddress("0x0ac488a9947c08139881099613fe3f074fa491af"),
    ephemeralPublicKey: "0x0273835bffc8003a3b64da26d5ba48a40e687145de14190d049f72459cb22debd0" as const,
  };
  it("round-trips with and without a transaction hash, including inside a URL", () => {
    expect(decodeReceipt(encodeReceipt(r))).toEqual(r);
    const withTx = { ...r, txHash: `0x${"ab".repeat(32)}` as const };
    expect(decodeReceipt(`https://shade.example/app/collect#receipt=${encodeURIComponent(encodeReceipt(withTx))}`)).toEqual(withTx);
  });
  it("rejects malformed receipts", () => {
    expect(() => decodeReceipt("shade-receipt:0:0x1:0x2")).toThrow();
    expect(() => decodeReceipt(encodeReceipt(r).replace("0273", "0473"))).not.toThrow(); // 33 bytes still; point validated at use
    expect(() => decodeReceipt(encodeReceipt(r) + ":0x1234")).toThrow(/transaction hash/);
    expect(() => decodeReceipt("receipt")).toThrow(/Not a SHADE receipt/);
  });
});
