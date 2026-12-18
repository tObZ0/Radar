import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { parseTx, parseBlock, merkleRoot, bitsToDifficulty } from "../src/bitcoin/tx";
import { hexToBytes } from "../src/bitcoin/bytes";
import { scriptToAddress, segwitAddress, decodeSegwit, isBitcoinAddress } from "../src/bitcoin/address";
import { decipher, decodeIntegers, encodeVarint } from "../src/runes/runestone";
import { runeNameFromNumber, runeNumberFromName, applySpacers, minimumNameLength } from "../src/runes/name";
import { parseEnvelopes } from "../src/ordinals/envelope";
import { analyzeBlock } from "../src/intel/block-analysis";

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8").trim();

describe("transactions", () => {
  it("computes the txid of a segwit transaction", () => {
    const tx = parseTx(fx("dog-etching.hex"));
    expect(tx.txid).toBe("e79134080a83fe3e0e06ed6990c5a9b63b362313341745707a2bff7d788a1375");
    expect(tx.outputs[0]!.address).toMatch(/^bc1p[02-9ac-hj-np-z]{58}$/);
  });
  it("computes the txid of inscription 0's reveal", () => {
    expect(parseTx(fx("inscription0.hex")).txid).toBe("6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799");
  });
  it("derives standard addresses", () => {
    // BIP-173 test vector: P2WPKH
    const prog = hexToBytes("751e76e8199196d454941c45d1b3a323f1433bd6");
    expect(segwitAddress("bc", 0, prog)).toBe("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4");
    expect(decodeSegwit("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")?.version).toBe(0);
    // P2PKH of hash160 of the genesis coinbase pubkey
    expect(scriptToAddress(hexToBytes("76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac")).address).toBe("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    expect(isBitcoinAddress("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBe(true);
    expect(isBitcoinAddress("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5")).toBe(false);
  });
  it("merkle root of a single tx is its txid", () => {
    expect(merkleRoot(["aa".repeat(32)])).toBe("aa".repeat(32));
  });
  it("difficulty from bits", () => {
    expect(bitsToDifficulty(0x1d00ffff)).toBe(1);
  });
});

describe("runes", () => {
  it("LEB128 round trip and malformed varints", () => {
    for (const n of [0n, 1n, 127n, 128n, 300n, (1n << 128n) - 1n]) expect(decodeIntegers(Uint8Array.from(encodeVarint(n)))).toEqual([n]);
    expect(decodeIntegers(Uint8Array.of(0x80))).toBeNull(); // truncated
  });
  it("rune names", () => {
    expect(runeNameFromNumber(0n)).toBe("A");
    expect(runeNameFromNumber(25n)).toBe("Z");
    expect(runeNameFromNumber(26n)).toBe("AA");
    expect(runeNumberFromName("AA")).toBe(26n);
    expect(runeNumberFromName("UNCOMMON•GOODS")).toBe(runeNumberFromName("UNCOMMONGOODS"));
    expect(applySpacers("ABC", 0b11)).toBe("A•B•C");
    expect(minimumNameLength(840_000)).toBe(13);
    expect(minimumNameLength(840_000 + 17_500 * 4)).toBe(9);
  });
  it("decodes the DOG•GO•TO•THE•MOON etching (840000:3)", () => {
    const tx = parseTx(fx("dog-etching.hex"));
    const art = decipher(tx);
    expect(art?.kind).toBe("runestone");
    if (art?.kind !== "runestone") throw new Error();
    const e = art.etching!;
    expect(applySpacers(runeNameFromNumber(e.rune!), e.spacers)).toBe("DOG•GO•TO•THE•MOON");
    expect(e.symbol).toBe("🐕");
    expect(e.divisibility).toBe(5);
    expect(e.premine).toBe(100_000_000_000n * 100_000n);
    expect(e.terms).toBeNull();
  });
});

describe("inscriptions", () => {
  it("parses inscription 0", () => {
    const envs = parseEnvelopes(parseTx(fx("inscription0.hex")));
    expect(envs).toHaveLength(1);
    expect(envs[0]!.id).toBe("6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799i0");
    expect(envs[0]!.contentType).toBe("image/png");
    expect(envs[0]!.body!.subarray(1, 4).toString()).toBe([0x50, 0x4e, 0x47].toString()); // PNG magic
  });
  it("parses delegate, pointer and rune commitment fields in the DOG reveal", () => {
    const envs = parseEnvelopes(parseTx(fx("dog-etching.hex")));
    expect(envs).toHaveLength(1);
    expect(envs[0]!.delegate).toBe("618ffb4e23e19566c7567841187a1c424dfd775e4f8cb633a7a3d4836784835fi0");
    expect(envs[0]!.pointer).toBe(0n);
    expect(envs[0]!.runeCommitment).toBe("87d0100e5cdff79d");
    expect(envs[0]!.body).toBeNull();
  });
});

const blockFile = process.env.BLOCK_840000_FILE;
describe.skipIf(!blockFile || !existsSync(blockFile ?? ""))("block 840000 (local file)", () => {
  it("parses, verifies merkle root, finds the DOG etching", () => {
    const block = parseBlock(new Uint8Array(readFileSync(blockFile!)));
    expect(block.header.hash).toBe("0000000000000000000320283a032748cef8227873ff4872689bf23f1cda83a5");
    const intel = analyzeBlock(block, 840_000);
    const dog = intel.etchings.find((e) => e.runeId === "840000:3");
    expect(dog?.spacedName).toBe("DOG•GO•TO•THE•MOON");
    expect(dog?.commitmentInput).toBe(0);
    expect(intel.etchings.length).toBeGreaterThan(50);
  });
});
