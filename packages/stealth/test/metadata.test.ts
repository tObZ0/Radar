import { describe, expect, it } from "vitest";
import { numberToHex, size, type Hex } from "viem";
import live from "./fixtures/elysium-announcements.json";
import {
  NATIVE_TOKEN_ADDRESS,
  decodeMetadata,
  encodeMetadata,
  findOwnAnnouncements,
  invoiceTag,
  keysFromPrivateKeys,
  parseAnnouncementLog,
  randomPrivateKey,
} from "../src";
import { ref } from "./reference";

const TOKEN = "0x5555555555555555555555555555555555555555" as const;

describe("metadata codec", () => {
  it("native layout is byte-identical to the reference SDK", () => {
    const m = encodeMetadata({ viewTag: 0xb2, asset: { kind: "native" }, amount: 19_900_000_000_000_000n });
    expect(m).toBe(ref.buildMetadataForETH({ viewTag: "0xb2", amount: 19_900_000_000_000_000n }));
    expect(size(m)).toBe(57);
    expect(decodeMetadata(m)).toEqual({ viewTag: 0xb2, kind: "native", selector: "0xeeeeeeee", amount: 19_900_000_000_000_000n });
  });

  it("ERC-20 layout is byte-identical to the reference SDK", () => {
    const m = encodeMetadata({ viewTag: 7, asset: { kind: "erc20", token: TOKEN }, amount: 123n });
    expect(m).toBe(ref.buildMetadataForERC20({ viewTag: "0x07", tokenAddress: TOKEN, amount: 123n }));
    expect(decodeMetadata(m)).toMatchObject({ viewTag: 7, kind: "erc20", token: TOKEN, amount: 123n });
  });

  it("carries a SHADE invoice tag after the standard 57 bytes", () => {
    const tag = "0x0102030405060708" as Hex;
    const m = encodeMetadata({ viewTag: 1, asset: { kind: "native" }, amount: 5n, invoiceTag: tag });
    expect(size(m)).toBe(57 + 12);
    const d = decodeMetadata(m);
    expect(d.kind).toBe("native");
    expect(d.amount).toBe(5n);
    expect(d.invoiceTag).toBe(tag);
  });

  it("decodes foreign / short / unknown metadata without throwing", () => {
    expect(decodeMetadata("0x")).toEqual({ viewTag: -1, kind: "unknown" });
    expect(decodeMetadata("0xaa")).toEqual({ viewTag: 0xaa, kind: "unknown" });
    const nft = `0x01${"23b872dd"}${"55".repeat(20)}${numberToHex(9n, { size: 32 }).slice(2)}ffff` as Hex;
    expect(decodeMetadata(nft)).toMatchObject({ viewTag: 1, kind: "unknown", selector: "0x23b872dd", extension: "0xffff" });
  });

  it("rejects invalid inputs", () => {
    expect(() => encodeMetadata({ viewTag: 256, asset: { kind: "native" }, amount: 1n })).toThrow();
    expect(() => encodeMetadata({ viewTag: 1, asset: { kind: "native" }, amount: -1n })).toThrow();
    expect(() => encodeMetadata({ viewTag: 1, asset: { kind: "native" }, amount: 1n, invoiceTag: "0x01" })).toThrow();
  });

  it("invoice tags depend on both the shared secret and the invoice id", () => {
    const h1 = `0x${"11".repeat(32)}` as Hex;
    const h2 = `0x${"22".repeat(32)}` as Hex;
    const id1 = `0x${"aa".repeat(16)}` as Hex;
    const id2 = `0x${"bb".repeat(16)}` as Hex;
    const t = invoiceTag(h1, id1);
    expect(size(t)).toBe(8);
    expect(invoiceTag(h1, id1)).toBe(t);
    expect(invoiceTag(h2, id1)).not.toBe(t);
    expect(invoiceTag(h1, id2)).not.toBe(t);
  });
});

describe("live Elysium announcements", () => {
  const parsed = live.logs.map((l) =>
    parseAnnouncementLog({
      topics: l.topics as [Hex, ...Hex[]],
      data: l.data as Hex,
      blockNumber: BigInt(l.blockNumber),
      transactionHash: l.transactionHash as Hex,
      logIndex: Number(l.logIndex),
    }),
  );

  it("parse into scheme-1 native announcements with spec metadata", () => {
    expect(parsed).toHaveLength(2);
    for (const a of parsed) {
      expect(a).not.toBeNull();
      expect(a!.schemeId).toBe(1n);
      expect(size(a!.ephemeralPublicKey)).toBe(33);
      const d = decodeMetadata(a!.metadata);
      expect(d.kind).toBe("native");
      expect(d.amount).toBe(19_900_000_000_000_000n);
    }
    expect(decodeMetadata(parsed[0]!.metadata).viewTag).toBe(0xb2);
    expect(decodeMetadata(parsed[0]!.metadata).selector).toBe("0xeeeeeeee");
    expect(NATIVE_TOKEN_ADDRESS).toBeDefined();
  });

  it("do not belong to an unrelated identity", () => {
    const keys = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
    expect(findOwnAnnouncements(parsed.map((a) => a!), keys)).toEqual([]);
  });

  it("ignore logs that are not announcements", () => {
    expect(parseAnnouncementLog({ topics: [`0x${"00".repeat(32)}`], data: "0x", blockNumber: 1n, transactionHash: `0x${"00".repeat(32)}`, logIndex: 0 })).toBeNull();
  });
});
