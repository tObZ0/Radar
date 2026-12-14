import { describe, expect, it } from "vitest";
import {
  STEPS,
  U128_MAX,
  addressToScript,
  bytesToHex,
  decipher,
  decodeVarint,
  encodeVarint,
  formatAmount,
  hexToBytes,
  minimumRuneAtHeight,
  nameToRune,
  normalizeAddress,
  parseAmount,
  parseRuneId,
  parseSpacedName,
  runeCommitment,
  runeToName,
  scriptToAddress,
  spacedName,
  VarintError,
  type Transaction,
} from "../src";

describe("varint", () => {
  it("round-trips across the u128 range", () => {
    for (const n of [0n, 1n, 127n, 128n, 255n, 16384n, 2n ** 64n, U128_MAX]) {
      const enc = encodeVarint(n);
      expect(decodeVarint(enc)).toEqual([n, enc.length]);
    }
    expect(bytesToHex(encodeVarint(U128_MAX))).toBe("ffffffffffffffffffffffffffffffffffff03");
  });
  it("rejects unterminated, overlong and overflowing encodings like ord", () => {
    expect(() => decodeVarint(Uint8Array.from([0x80]))).toThrow(VarintError);
    expect(() => decodeVarint(new Uint8Array(19).fill(0x80))).toThrowError(/unterminated|overlong/);
    expect(() => decodeVarint(Uint8Array.from([...new Array(19).fill(0x80), 0]))).toThrowError(/overlong/);
    // 19th byte may only carry the top 2 bits of a u128
    expect(() => decodeVarint(Uint8Array.from([...new Array(18).fill(0xff), 0x04]))).toThrowError(/overflow/);
  });
});

describe("rune names", () => {
  it("encodes per ord's base-26 bijective scheme", () => {
    expect(runeToName(0n)).toBe("A");
    expect(runeToName(25n)).toBe("Z");
    expect(runeToName(26n)).toBe("AA");
    expect(runeToName(27n)).toBe("AB");
    expect(runeToName(U128_MAX)).toBe("BCGDENLQRQWDSLRUGSNLBTMFIJAV");
    for (const n of [0n, 1n, 26n, 701n, 702n, 123456789n, STEPS[12]!, U128_MAX - 1n]) expect(nameToRune(runeToName(n))).toBe(n);
    expect(runeToName(STEPS[12]!)).toBe("AAAAAAAAAAAAA");
  });
  it("handles spacers", () => {
    const p = parseSpacedName("DOG•GO•TO•THE•MOON");
    expect(p.name).toBe("DOGGOTOTHEMOON");
    expect(spacedName(p.name, p.spacers)).toBe("DOG•GO•TO•THE•MOON");
    expect(parseSpacedName("dog.go").name).toBe("DOGGO");
    expect(() => parseSpacedName("DOG•")).toThrow();
    expect(() => parseSpacedName("•DOG")).toThrow();
    expect(() => parseSpacedName("DO••G")).toThrow();
    expect(() => parseSpacedName("D0G")).toThrow();
  });
  it("unlocks shorter names over the first halving period", () => {
    expect(minimumRuneAtHeight("mainnet", 0)).toBe(STEPS[12]);
    expect(minimumRuneAtHeight("mainnet", 839_998)).toBe(STEPS[12]);
    // ord's rune.rs test table
    expect(runeToName(minimumRuneAtHeight("mainnet", 839_999))).toBe("AAAAAAAAAAAAA");
    expect(runeToName(minimumRuneAtHeight("mainnet", 840_000))).toBe("ZZYZXBRKWXVA");
    expect(runeToName(minimumRuneAtHeight("mainnet", 857_499))).toBe("AAAAAAAAAAAA");
    expect(runeToName(minimumRuneAtHeight("mainnet", 857_500))).toBe("ZZYZXBRKWXV");
    expect(runeToName(minimumRuneAtHeight("mainnet", 1_049_999))).toBe("A");
    expect(minimumRuneAtHeight("mainnet", 1_050_000)).toBe(0n);
    let prev = U128_MAX;
    for (let h = 840_000; h < 1_050_000; h += 997) {
      const m = minimumRuneAtHeight("mainnet", h);
      expect(m <= prev).toBe(true);
      prev = m;
    }
  });
  it("commitment is little-endian with trailing zeros trimmed", () => {
    expect(bytesToHex(runeCommitment(0n))).toBe("");
    expect(bytesToHex(runeCommitment(0x0102n))).toBe("0201");
    expect(bytesToHex(runeCommitment(0x010000n))).toBe("000001");
  });
  it("parses rune ids and amounts with divisibility", () => {
    expect(parseRuneId("840000:3")).toEqual({ block: 840000n, tx: 3 });
    expect(parseRuneId("0:1")).toBeNull();
    expect(parseRuneId("abc")).toBeNull();
    expect(formatAmount(10000000000000000n, 5)).toBe("100000000000");
    expect(formatAmount(123n, 5)).toBe("0.00123");
    expect(formatAmount(-1500n, 3)).toBe("-1.5");
    expect(parseAmount("1.5", 3)).toBe(1500n);
    expect(() => parseAmount("1.5555", 3)).toThrow();
  });
});

describe("addresses", () => {
  const vectors: [string, string][] = [
    ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", "0014751e76e8199196d454941c45d1b3a323f1433bd6"],
    ["bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0", "512079be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"],
    ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac"],
    ["3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy", "a914b472a266d0bd89c13706a4132ccfb16f7c3b9fcb87"],
  ];
  it("encodes and decodes BIP173/BIP350/base58 vectors", () => {
    for (const [addr, spk] of vectors) {
      expect(scriptToAddress(hexToBytes(spk))).toBe(addr);
      expect(bytesToHex(addressToScript(addr)!.script)).toBe(spk);
    }
    expect(addressToScript(vectors[1]![0])!.type).toBe("p2tr");
  });
  it("rejects bad checksums, wrong networks and mixed case", () => {
    expect(addressToScript("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5")).toBeNull();
    expect(addressToScript("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb")).toBeNull();
    expect(addressToScript("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx")).toBeNull();
    expect(addressToScript("bc1qW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBeNull();
    // v1 address encoded with bech32 (not bech32m) is invalid
    expect(addressToScript("bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7k7grplx")).toBeNull();
    expect(normalizeAddress("BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4")).toBe(vectors[0]![0]);
    expect(addressToScript("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "testnet")).not.toBeNull();
  });
});

// ───────────────────────────── runestone decoding

function pushData(d: Uint8Array): number[] {
  if (d.length <= 75) return [d.length, ...d];
  if (d.length <= 255) return [0x4c, d.length, ...d];
  return [0x4d, d.length & 0xff, d.length >> 8, ...d];
}

function stone(integers: bigint[], opts: { outputs?: number; extraOps?: number[] } = {}): Transaction {
  const payload = integers.flatMap((n) => [...encodeVarint(n)]);
  const script = Uint8Array.from([0x6a, 0x5d, ...(payload.length ? pushData(Uint8Array.from(payload)) : []), ...(opts.extraOps ?? [])]);
  const outputs: { value: bigint; scriptPubKey: Uint8Array }[] = [{ value: 0n, scriptPubKey: script }];
  for (let i = 1; i < (opts.outputs ?? 2); i++) outputs.push({ value: 546n, scriptPubKey: hexToBytes("0014751e76e8199196d454941c45d1b3a323f1433bd6") });
  return { txid: "00".repeat(32), version: 2, inputs: [], outputs, locktime: 0 };
}

describe("runestone decipher", () => {
  it("ignores transactions without OP_RETURN OP_13", () => {
    const tx = stone([]);
    tx.outputs[0]!.scriptPubKey = Uint8Array.from([0x6a, 0x01, 0x00]);
    expect(decipher(tx)).toBeNull();
  });
  it("decodes an empty runestone", () => {
    expect(decipher(stone([]))).toEqual({ type: "runestone", edicts: [], etching: null, mint: null, pointer: null });
  });
  it("decodes an etching with terms", () => {
    const rune = nameToRune("AAAAAAAAAAAAAB");
    const a = decipher(stone([2n, 0b011n, 4n, rune, 1n, 2n, 3n, 0b1n, 5n, 0x2a9n, 6n, 1000n, 10n, 50n, 8n, 7n, 14n, 900000n]));
    expect(a?.type).toBe("runestone");
    if (a?.type !== "runestone") return;
    expect(a.etching).toEqual({
      divisibility: 2,
      premine: 1000n,
      rune,
      spacers: 1,
      symbol: "ʩ",
      terms: { amount: 50n, cap: 7n, heightStart: null, heightEnd: 900000n, offsetStart: null, offsetEnd: null },
      turbo: false,
    });
  });
  it("delta-decodes edicts", () => {
    const a = decipher(stone([0n, 840000n, 3n, 100n, 1n, 0n, 2n, 5n, 0n, 1n, 1n, 7n, 1n], { outputs: 2 }));
    expect(a?.type).toBe("runestone");
    if (a?.type !== "runestone") return;
    expect(a.edicts).toEqual([
      { id: { block: 840000n, tx: 3 }, amount: 100n, output: 1 },
      { id: { block: 840000n, tx: 5 }, amount: 5n, output: 0 },
      { id: { block: 840001n, tx: 1 }, amount: 7n, output: 1 },
    ]);
  });
  it("produces cenotaphs for every flaw class", () => {
    const flaw = (tx: Transaction) => {
      const a = decipher(tx);
      return a?.type === "cenotaph" ? a.flaws : null;
    };
    expect(flaw(stone([], { extraOps: [0x51] }))).toEqual(["opcode"]);
    expect(flaw(stone([], { extraOps: [0x05, 0x01] }))).toEqual(["invalid_script"]);
    const tx = stone([]);
    tx.outputs[0]!.scriptPubKey = Uint8Array.from([0x6a, 0x5d, 0x01, 0x80]);
    expect(flaw(tx)).toEqual(["varint"]);
    expect(flaw(stone([0n, 1n, 1n, 1n, 9n], { outputs: 2 }))).toEqual(["edict_output"]);
    expect(flaw(stone([0n, 0n, 1n, 1n, 0n]))).toEqual(["edict_rune_id"]);
    expect(flaw(stone([0n, 1n, 1n, 1n]))).toEqual(["trailing_integers"]);
    expect(flaw(stone([2n]))).toEqual(["truncated_field"]);
    expect(flaw(stone([126n, 0n]))).toEqual(["unrecognized_even_tag"]);
    expect(flaw(stone([2n, 1n << 127n]))).toEqual(["unrecognized_flag"]);
    expect(flaw(stone([2n, 0b11n, 6n, U128_MAX, 10n, 2n, 8n, 1n]))).toEqual(["supply_overflow"]);
    // Pointer must reference an existing output; otherwise the even tag stays unrecognized.
    expect(flaw(stone([22n, 5n], { outputs: 2 }))).toEqual(["unrecognized_even_tag"]);
    // Invalid mint id (block 0, tx 1)
    expect(flaw(stone([20n, 0n, 20n, 1n]))).toEqual(["unrecognized_even_tag"]);
  });
  it("keeps the named rune and mint of a cenotaph", () => {
    const a = decipher(stone([2n, 1n, 4n, 99n, 20n, 840000n, 20n, 3n, 126n, 0n]));
    expect(a).toEqual({ type: "cenotaph", flaws: ["unrecognized_even_tag"], etching: 99n, mint: { block: 840000n, tx: 3 } });
  });
  it("ignores unknown odd tags and out-of-range divisibility", () => {
    const a = decipher(stone([2n, 1n, 1n, 39n, 127n, 5n, 9n, 1n]));
    expect(a?.type).toBe("runestone");
    if (a?.type === "runestone") expect(a.etching?.divisibility).toBeNull();
  });
});
