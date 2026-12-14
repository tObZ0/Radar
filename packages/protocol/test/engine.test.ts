import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it, beforeAll } from "vitest";
import {
  encodeVarint,
  genesisRune,
  hexToBytes,
  maxSupply,
  mintedSupply,
  parseBlock,
  processBlock,
  spacedName,
  type Block,
  type BlockEffects,
  type Transaction,
} from "../src";
import { MemoryState, prevoutsFromFixture } from "./memory";

const fixture = (f: string) => gunzipSync(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));

describe("real mainnet block 840000 (first Runes block)", () => {
  const st = new MemoryState();
  let fx: BlockEffects;
  beforeAll(async () => {
    const block = parseBlock(new Uint8Array(fixture("block-840000.bin.gz")));
    expect(block.header.hash).toBe("0000000000000000000320283a032748cef8227873ff4872689bf23f1cda83a5");
    st.addRune(genesisRune("mainnet")!);
    st.prevouts = prevoutsFromFixture(JSON.parse(fixture("prevouts-840000.json.gz").toString()));
    fx = await processBlock(block, 840000, st);
    st.apply(fx);
  });

  it("parses every transaction and runestone", () => {
    expect(fx.runestones).toBe(2004);
    expect(fx.cenotaphs).toBe(0);
  });

  it("etches the canonical first runes with ord's ids", () => {
    const byId = new Map(fx.etched.map((e) => [e.id, e]));
    const expectRune = (id: string, name: string, symbol: string, div: number) => {
      const e = byId.get(id)!;
      expect(e, id).toBeDefined();
      expect(spacedName(e.name, e.spacers)).toBe(name);
      expect(e.symbol).toBe(symbol);
      expect(e.divisibility).toBe(div);
    };
    expectRune("840000:1", "Z•Z•Z•Z•Z•FEHU•Z•Z•Z•Z•Z", "ᚠ", 2);
    expectRune("840000:2", "DECENTRALIZED", "⚡", 2);
    expectRune("840000:3", "DOG•GO•TO•THE•MOON", "🐕", 5);
    expectRune("840000:22", "SATOSHI•NAKAMOTO", "丰", 8);
    expectRune("840000:28", "RSIC•GENESIS•RUNE", "⧈", 0);
    expectRune("840000:41", "PUPS•WORLD•PEACE", "P", 18);
    expectRune("840000:45", "MAGIC•INTERNET•MONEY", "🧙", 0);
    const dog = byId.get("840000:3")!;
    expect(dog.premine).toBe(100_000_000_000n * 10n ** 5n);
    expect(dog.terms).toBeNull();
    expect(dog.number).toBe(3);
    const fehu = byId.get("840000:1")!;
    expect(fehu.terms).toMatchObject({ amount: 100n, cap: 1111111n });
    // Named etchings without a valid ≥6-confirmation taproot commitment are rejected.
    expect(byId.has("840000:4")).toBe(false);
  });

  it("counts UNCOMMON•GOODS mints in the block", () => {
    expect(fx.mints.get("1:0")).toBe(1196n);
    expect(st.runes.get("1:0")!.mints).toBe(1196n);
    expect(st.circulating("1:0")).toBe(1196n);
  });

  it("conserves supply for every rune: Σ unspent = premine + mints×amount − burned", () => {
    for (const e of st.runes.values()) {
      expect(st.circulating(e.id), e.id).toBe(mintedSupply(e) - e.burned);
      expect(mintedSupply(e) <= maxSupply(e) || e.id === "1:0").toBe(true);
    }
  });

  it("assigns premine to the etcher's outputs and records deltas", () => {
    const etchTx = fx.txs.find((t) => t.artifact?.etching === "840000:3")!;
    const r = etchTx.runes.get("840000:3")!;
    expect(r.premine).toBe(10n ** 16n);
    let sum = 0n;
    for (const v of r.deltas.values()) sum += v;
    expect(sum).toBe(10n ** 16n);
  });
});

// ───────────────────────────── synthetic scenarios (regtest, unnamed etchings)

const P2WPKH = (n: number) => hexToBytes("0014" + n.toString(16).padStart(40, "0"));
const OPRET = Uint8Array.from([0x6a]);

function runestoneScript(ints: bigint[]): Uint8Array {
  const payload = ints.flatMap((n) => [...encodeVarint(n)]);
  return Uint8Array.from([0x6a, 0x5d, payload.length, ...payload]);
}

let txCounter = 0;
function tx(inputs: string[], outputs: Uint8Array[]): Transaction {
  const id = (++txCounter).toString(16).padStart(64, "0");
  return {
    txid: id,
    version: 2,
    inputs: inputs.map((o) => ({ prevTxid: o.split(":")[0]!, prevVout: +o.split(":")[1]!, scriptSig: new Uint8Array(), sequence: 0, witness: [] })),
    outputs: outputs.map((s) => ({ value: 546n, scriptPubKey: s })),
    locktime: 0,
  };
}
function block(txs: Transaction[], h: number): Block {
  const coinbase = tx([], [P2WPKH(999)]);
  coinbase.inputs = [{ prevTxid: "0".repeat(64), prevVout: 0xffffffff, scriptSig: new Uint8Array(), sequence: 0, witness: [] }];
  return { header: { hash: h.toString(16).padStart(64, "0"), version: 1, prevHash: "", merkleRoot: "", time: 1_700_000_000 + h, bits: 0, nonce: 0 }, transactions: [coinbase, ...txs] };
}
async function run(st: MemoryState, txs: Transaction[], h: number) {
  const fx = await processBlock(block(txs, h), h, st, "regtest");
  st.apply(fx);
  return fx;
}
const bal = (st: MemoryState, outpoint: string, id: string) => st.outpoints.get(outpoint)?.balances.get(id) ?? 0n;

describe("balance engine edge cases", () => {
  it("etch (unnamed → reserved), premine to default output, then transfer with edicts", async () => {
    const st = new MemoryState();
    // flags=etching|terms, divisibility 2, premine 1000, amount 10, cap 3
    const etch = tx([], [runestoneScript([2n, 3n, 1n, 2n, 6n, 1000n, 10n, 10n, 8n, 3n]), P2WPKH(1)]);
    const fx1 = await run(st, [etch], 10);
    const id = "10:1";
    expect(fx1.etched[0]!.id).toBe(id);
    expect(fx1.etched[0]!.name.length).toBe(27); // reserved names are 27 letters
    expect(bal(st, `${etch.txid}:1`, id)).toBe(1000n);

    // edict: 300 to output 1, rest goes to first non-OP_RETURN output (output 1 is first? no: output 0 is OP_RETURN)
    const send = tx([`${etch.txid}:1`], [runestoneScript([0n, 10n, 1n, 300n, 2n]), P2WPKH(2), P2WPKH(3)]);
    await run(st, [send], 11);
    expect(bal(st, `${send.txid}:2`, id)).toBe(300n);
    expect(bal(st, `${send.txid}:1`, id)).toBe(700n);
    expect(st.circulating(id)).toBe(1000n);
  });

  it("splits with output == len (amount 0 divides evenly, remainder to first)", async () => {
    const st = new MemoryState();
    const etch = tx([], [runestoneScript([2n, 1n, 6n, 10n]), P2WPKH(1)]);
    await run(st, [etch], 10);
    const id = "10:1";
    const split = tx([`${etch.txid}:1`], [P2WPKH(2), runestoneScript([0n, 10n, 1n, 0n, 4n]), P2WPKH(3), P2WPKH(4)]);
    await run(st, [split], 11);
    expect([bal(st, `${split.txid}:0`, id), bal(st, `${split.txid}:2`, id), bal(st, `${split.txid}:3`, id)]).toEqual([4n, 3n, 3n]);
    // non-zero amount to all outputs, capped by balance
    const st2 = new MemoryState();
    const e2 = tx([], [runestoneScript([2n, 1n, 6n, 10n]), P2WPKH(1)]);
    await run(st2, [e2], 10);
    const s2 = tx([`${e2.txid}:1`], [P2WPKH(2), runestoneScript([0n, 10n, 1n, 4n, 4n]), P2WPKH(3), P2WPKH(4)]);
    await run(st2, [s2], 11);
    expect([bal(st2, `${s2.txid}:0`, "10:1"), bal(st2, `${s2.txid}:2`, "10:1"), bal(st2, `${s2.txid}:3`, "10:1")]).toEqual([4n, 4n, 2n]);
  });

  it("pointer overrides the default output; pointer to OP_RETURN burns", async () => {
    const st = new MemoryState();
    const etch = tx([], [runestoneScript([2n, 1n, 6n, 50n, 22n, 2n]), P2WPKH(1), P2WPKH(2)]);
    await run(st, [etch], 10);
    expect(bal(st, `${etch.txid}:2`, "10:1")).toBe(50n);
    const burn = tx([`${etch.txid}:2`], [P2WPKH(3), runestoneScript([22n, 1n]), OPRET]);
    const fx = await run(st, [burn], 11);
    // pointer 1 is the runestone output itself (OP_RETURN) → burned
    expect(fx.burned.get("10:1")).toBe(50n);
    expect(st.runes.get("10:1")!.burned).toBe(50n);
    expect(st.circulating("10:1")).toBe(0n);
  });

  it("edicts to an OP_RETURN output burn; no non-OP_RETURN outputs burns the rest", async () => {
    const st = new MemoryState();
    const etch = tx([], [runestoneScript([2n, 1n, 6n, 100n]), P2WPKH(1)]);
    await run(st, [etch], 10);
    const t = tx([`${etch.txid}:1`], [runestoneScript([0n, 10n, 1n, 40n, 0n])]);
    const fx = await run(st, [t], 11);
    expect(fx.burned.get("10:1")).toBe(100n);
  });

  it("cenotaphs burn all input runes and still count (but burn) the mint", async () => {
    const st = new MemoryState();
    const etch = tx([], [runestoneScript([2n, 3n, 6n, 100n, 10n, 5n, 8n, 10n]), P2WPKH(1)]);
    await run(st, [etch], 10);
    const bad = tx([`${etch.txid}:1`], [runestoneScript([20n, 10n, 20n, 1n, 126n, 1n]), P2WPKH(2)]);
    const fx = await run(st, [bad], 11);
    expect(fx.cenotaphs).toBe(1);
    expect(fx.mints.get("10:1")).toBe(1n);
    expect(fx.burned.get("10:1")).toBe(105n);
    expect(st.circulating("10:1")).toBe(0n);
  });

  it("enforces mint cap, height and offset windows", async () => {
    const st = new MemoryState();
    // amount 7, cap 2, offsetEnd 3 (mintable in blocks [10, 13))
    const etch = tx([], [runestoneScript([2n, 3n, 10n, 7n, 8n, 2n, 18n, 3n]), P2WPKH(1)]);
    await run(st, [etch], 10);
    const mint = () => tx([], [runestoneScript([20n, 10n, 20n, 1n]), P2WPKH(5)]);
    const m1 = mint(), m2 = mint(), m3 = mint();
    const fx = await run(st, [m1, m2, m3], 11);
    expect(fx.mints.get("10:1")).toBe(2n);
    expect(bal(st, `${m1.txid}:1`, "10:1")).toBe(7n);
    expect(bal(st, `${m3.txid}:1`, "10:1")).toBe(0n);
    // offset end reached
    const st2 = new MemoryState();
    const e2 = tx([], [runestoneScript([2n, 3n, 10n, 7n, 8n, 9n, 18n, 3n]), P2WPKH(1)]);
    await run(st2, [e2], 10);
    const late = tx([], [runestoneScript([20n, 10n, 20n, 1n]), P2WPKH(5)]);
    const fx2 = await run(st2, [late], 13);
    expect(fx2.mints.size).toBe(0);
  });

  it("allows spending an output created earlier in the same block", async () => {
    const st = new MemoryState();
    const etch = tx([], [runestoneScript([2n, 1n, 6n, 9n]), P2WPKH(1)]);
    const spend = tx([`${etch.txid}:1`], [P2WPKH(7)]);
    const fx = await run(st, [etch, spend], 10);
    expect(bal(st, `${spend.txid}:0`, "10:1")).toBe(9n);
    expect(bal(st, `${etch.txid}:1`, "10:1")).toBe(0n);
    const t = fx.txs.find((x) => x.txid === spend.txid)!;
    expect([...t.runes.get("10:1")!.deltas.values()].sort()).toEqual([-9n, 9n].sort());
  });

  it("does not treat ordinary bitcoin transfers as rune transfers", async () => {
    const st = new MemoryState();
    const plain = tx(["ab".repeat(32) + ":0"], [P2WPKH(1), P2WPKH(2)]);
    const fx = await run(st, [plain], 10);
    expect(fx.txs.length).toBe(0);
    expect(fx.created.length).toBe(0);
  });
});
