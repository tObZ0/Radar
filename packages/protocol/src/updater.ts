/**
 * Runes balance engine. A faithful port of ord's `RuneUpdater::index_runes`
 * (src/index/updater/rune_updater.rs) over an abstract state store, so the
 * same logic runs against PostgreSQL in the worker and in-memory in tests.
 *
 * The engine is pure: it reads state through `IndexContext` and returns the
 * block's effects. Persisting them is the caller's job.
 */
import { type Network, scriptOwner } from "./address";
import { equalBytes } from "./bytes";
import {
  COMMIT_CONFIRMATIONS,
  type RuneId,
  firstRuneHeight,
  isReserved,
  minimumRuneAtHeight,
  nameToRune,
  reservedRune,
  runeCommitment,
  runeIdToString,
  runeToName,
} from "./rune";
import { type Artifact, type Terms, decipher } from "./runestone";
import { isOpReturn, isP2tr, instructions, witnessTapscript } from "./script";
import { type Block, type Transaction, isCoinbaseInput } from "./tx";
import { U128_MAX } from "./varint";

export interface RuneEntry {
  id: string;
  block: bigint;
  tx: number;
  number: number;
  rune: bigint;
  name: string;
  spacers: number;
  symbol: string | null;
  divisibility: number;
  premine: bigint;
  terms: Terms | null;
  turbo: boolean;
  mints: bigint;
  burned: bigint;
  etchingTxid: string;
  timestamp: number;
  /** Etched by a cenotaph: exists, but unmintable with zero supply. */
  cenotaph: boolean;
}

export interface OutpointBalance {
  owner: string;
  balances: Map<string, bigint>;
}

export interface Prevout {
  scriptPubKey: Uint8Array;
  /** Confirmed height of the transaction that created the output, null if unconfirmed/unknown. */
  height: number | null;
  /** Address that funded the commit transaction (its first input), when the source reports it. */
  fundingAddress?: string | null;
}

export interface IndexContext {
  /** Rune balances held by outpoints created in earlier blocks. Missing keys hold no runes. */
  loadOutpoints(outpoints: string[]): Promise<Map<string, OutpointBalance>>;
  loadRunes(ids: string[]): Promise<Map<string, RuneEntry>>;
  /** Which of these rune values have already been etched. */
  existingRunes(runes: bigint[]): Promise<Set<bigint>>;
  getPrevout(txid: string, vout: number): Promise<Prevout | null>;
  /** Number of runes etched so far (the next rune's `number`). */
  runeCount: number;
}

export interface TxRuneEffect {
  minted: bigint;
  premine: bigint;
  burned: bigint;
  /** Net balance change per owner (address or script:hex). */
  deltas: Map<string, bigint>;
}

export interface TxEffect {
  txid: string;
  txIndex: number;
  artifact: { type: "runestone" | "cenotaph"; flaws: string[]; mint: string | null; etching: string | null; pointer: number | null; edicts: number } | null;
  runes: Map<string, TxRuneEffect>;
  /** The runestone's mint was valid and counted. */
  mintValid: boolean;
}

export interface EtchingInfo {
  runeId: string;
  commitTxid: string | null;
  commitFunder: string | null;
}

export interface CreatedOutput {
  txid: string;
  vout: number;
  outpoint: string;
  owner: string;
  runeId: string;
  amount: bigint;
}

export interface SpentOutput {
  outpoint: string;
  owner: string;
  runeId: string;
  amount: bigint;
  spentTxid: string;
}

export interface BlockEffects {
  height: number;
  hash: string;
  prevHash: string;
  time: number;
  runestones: number;
  cenotaphs: number;
  etched: RuneEntry[];
  etchings: EtchingInfo[];
  /** Entries whose mints/burned changed in this block (post-block values). */
  updated: Map<string, RuneEntry>;
  mints: Map<string, bigint>;
  burned: Map<string, bigint>;
  created: CreatedOutput[];
  spent: SpentOutput[];
  txs: TxEffect[];
}

/** The hard-coded genesis rune ord inserts when the index is created. */
export function genesisRune(network: Network): RuneEntry | null {
  if (network !== "mainnet") return null;
  return {
    id: "1:0",
    block: 1n,
    tx: 0,
    number: 0,
    rune: nameToRune("UNCOMMONGOODS"),
    name: "UNCOMMONGOODS",
    spacers: 128,
    symbol: "⧉",
    divisibility: 0,
    premine: 0n,
    terms: { amount: 1n, cap: U128_MAX, heightStart: 840_000n, heightEnd: 1_050_000n, offsetStart: null, offsetEnd: null },
    turbo: true,
    mints: 0n,
    burned: 0n,
    etchingTxid: "0".repeat(64),
    timestamp: 0,
    cenotaph: false,
  };
}

function mintStart(e: RuneEntry): bigint | null {
  const t = e.terms;
  if (!t) return null;
  const relative = t.offsetStart !== null ? sat64(e.block + t.offsetStart) : null;
  const absolute = t.heightStart;
  if (relative !== null && absolute !== null) return relative > absolute ? relative : absolute;
  return relative ?? absolute;
}

function mintEnd(e: RuneEntry): bigint | null {
  const t = e.terms;
  if (!t) return null;
  const relative = t.offsetEnd !== null ? sat64(e.block + t.offsetEnd) : null;
  const absolute = t.heightEnd;
  if (relative !== null && absolute !== null) return relative < absolute ? relative : absolute;
  return relative ?? absolute;
}

const U64_MAX = (1n << 64n) - 1n;
const sat64 = (v: bigint) => (v > U64_MAX ? U64_MAX : v);

/** Amount a mint at `height` would yield, or the reason it is invalid. */
export function mintable(e: RuneEntry, height: bigint): { ok: true; amount: bigint } | { ok: false; reason: "unmintable" | "start" | "end" | "cap" } {
  if (!e.terms) return { ok: false, reason: "unmintable" };
  const start = mintStart(e);
  if (start !== null && height < start) return { ok: false, reason: "start" };
  const end = mintEnd(e);
  if (end !== null && height >= end) return { ok: false, reason: "end" };
  const cap = e.terms.cap ?? 0n;
  if (e.mints >= cap) return { ok: false, reason: "cap" };
  return { ok: true, amount: e.terms.amount ?? 0n };
}

export function mintWindow(e: RuneEntry): { start: bigint | null; end: bigint | null } {
  return { start: mintStart(e), end: mintEnd(e) };
}

export function maxSupply(e: RuneEntry): bigint {
  return e.premine + (e.terms?.cap ?? 0n) * (e.terms?.amount ?? 0n);
}

export function mintedSupply(e: RuneEntry): bigint {
  return e.premine + e.mints * (e.terms?.amount ?? 0n);
}

function hasRunestoneCandidate(tx: Transaction): boolean {
  for (const o of tx.outputs) if (o.scriptPubKey[0] === 0x6a && o.scriptPubKey[1] === 0x5d) return true;
  return false;
}

const addTo = (m: Map<string, bigint>, k: string, v: bigint) => m.set(k, (m.get(k) ?? 0n) + v);

/**
 * Applies the Runes protocol to one block. `height` must be ≥ the network's
 * first rune height. Transactions are processed in block order so outputs
 * created earlier in the block can be spent later in it.
 */
export async function processBlock(block: Block, height: number, ctx: IndexContext, network: Network = "mainnet"): Promise<BlockEffects> {
  if (height < firstRuneHeight(network)) throw new Error(`height ${height} precedes the first rune height`);
  const H = BigInt(height);
  const minimum = minimumRuneAtHeight(network, height);

  // ── prefetch: input balances, mint targets, etched names
  const inputs: string[] = [];
  const createdInBlock = new Set<string>();
  const mintIds = new Set<string>();
  const etchNames: bigint[] = [];
  const artifacts = new Map<number, Artifact>();
  block.transactions.forEach((tx, i) => {
    for (const inp of tx.inputs) if (!isCoinbaseInput(inp)) inputs.push(`${inp.prevTxid}:${inp.prevVout}`);
    for (let v = 0; v < tx.outputs.length; v++) createdInBlock.add(`${tx.txid}:${v}`);
    if (!hasRunestoneCandidate(tx)) return;
    const a = decipher(tx);
    if (!a) return;
    artifacts.set(i, a);
    if (a.mint) mintIds.add(runeIdToString(a.mint));
    const name = a.type === "runestone" ? a.etching?.rune : a.etching;
    if (name !== null && name !== undefined) etchNames.push(name);
  });
  const external = inputs.filter((o) => !createdInBlock.has(o));
  const outpoints = await ctx.loadOutpoints(external);
  const entries = await ctx.loadRunes([...mintIds]);
  const takenNames = await ctx.existingRunes(etchNames);

  const fx: BlockEffects = {
    height,
    hash: block.header.hash,
    prevHash: block.header.prevHash,
    time: block.header.time,
    runestones: 0,
    cenotaphs: 0,
    etched: [],
    etchings: [],
    updated: new Map(),
    mints: new Map(),
    burned: new Map(),
    created: [],
    spent: [],
    txs: [],
  };
  let runeCount = ctx.runeCount;

  for (let txIndex = 0; txIndex < block.transactions.length; txIndex++) {
    const tx = block.transactions[txIndex]!;
    const artifact = artifacts.get(txIndex) ?? null;

    // unallocated: balances of all inputs
    const unallocated = new Map<string, bigint>();
    const perRune = new Map<string, TxRuneEffect>();
    const eff = (id: string) => {
      let e = perRune.get(id);
      if (!e) perRune.set(id, (e = { minted: 0n, premine: 0n, burned: 0n, deltas: new Map() }));
      return e;
    };
    for (const inp of tx.inputs) {
      if (isCoinbaseInput(inp)) continue;
      const key = `${inp.prevTxid}:${inp.prevVout}`;
      const held = outpoints.get(key);
      if (!held) continue;
      outpoints.delete(key);
      for (const [id, amt] of held.balances) {
        addTo(unallocated, id, amt);
        addTo(eff(id).deltas, held.owner, -amt);
        fx.spent.push({ outpoint: key, owner: held.owner, runeId: id, amount: amt, spentTxid: tx.txid });
      }
    }

    if (!artifact && unallocated.size === 0) continue;

    const allocated: Map<string, bigint>[] = tx.outputs.map(() => new Map());
    let etched: { id: string; rune: bigint } | null = null;
    let mintValid = false;

    if (artifact) {
      if (artifact.type === "runestone") fx.runestones++;
      else fx.cenotaphs++;

      if (artifact.mint) {
        const id = runeIdToString(artifact.mint);
        const entry = entries.get(id);
        if (entry) {
          const m = mintable(entry, H);
          if (m.ok) {
            entry.mints += 1n;
            mintValid = true;
            fx.updated.set(id, entry);
            addTo(fx.mints, id, 1n);
            addTo(unallocated, id, m.amount);
            eff(id).minted += m.amount;
          }
        }
      }

      // etched()
      let name: bigint | null | undefined;
      let proceed = true;
      if (artifact.type === "runestone") {
        if (!artifact.etching) proceed = false;
        else name = artifact.etching.rune;
      } else {
        if (artifact.etching === null) proceed = false;
        else name = artifact.etching;
      }
      if (proceed) {
        let commit: { txid: string; funder: string | null } | null = null;
        if (name !== null && name !== undefined) {
          if (name < minimum || isReserved(name) || takenNames.has(name)) proceed = false;
          else {
            commit = await commitment(tx, name, height, ctx);
            if (!commit) proceed = false;
          }
        } else {
          name = reservedRune(H, txIndex);
        }
        if (proceed) {
          etched = { id: `${height}:${txIndex}`, rune: name! };
          fx.etchings.push({ runeId: etched.id, commitTxid: commit?.txid ?? null, commitFunder: commit?.funder ?? null });
        }
      }

      if (artifact.type === "runestone") {
        if (etched) {
          const premine = artifact.etching!.premine ?? 0n;
          addTo(unallocated, etched.id, premine);
          if (premine > 0n) eff(etched.id).premine += premine;
        }
        for (const edict of artifact.edicts) {
          let id: string;
          if (edict.id.block === 0n && edict.id.tx === 0) {
            if (!etched) continue;
            id = etched.id;
          } else id = runeIdToString(edict.id);
          const balance = unallocated.get(id);
          if (balance === undefined) continue;
          let bal = balance;
          const allocate = (amount: bigint, output: number) => {
            if (amount > 0n) {
              bal -= amount;
              addTo(allocated[output]!, id, amount);
            }
          };
          if (edict.output === tx.outputs.length) {
            const dest: number[] = [];
            tx.outputs.forEach((o, i) => !isOpReturn(o.scriptPubKey) && dest.push(i));
            if (dest.length > 0) {
              if (edict.amount === 0n) {
                const n = BigInt(dest.length);
                const each = bal / n;
                const remainder = Number(bal % n);
                dest.forEach((o, i) => allocate(i < remainder ? each + 1n : each, o));
              } else {
                for (const o of dest) allocate(edict.amount < bal ? edict.amount : bal, o);
              }
            }
          } else {
            allocate(edict.amount === 0n ? bal : edict.amount < bal ? edict.amount : bal, edict.output);
          }
          unallocated.set(id, bal);
        }
      }

      if (etched) {
        const e = artifact.type === "runestone" ? artifact.etching! : null;
        const entry: RuneEntry = {
          id: etched.id,
          block: H,
          tx: txIndex,
          number: runeCount++,
          rune: etched.rune,
          name: runeToName(etched.rune),
          spacers: e?.spacers ?? 0,
          symbol: e?.symbol ?? null,
          divisibility: e?.divisibility ?? 0,
          premine: e?.premine ?? 0n,
          terms: e?.terms ?? null,
          turbo: e?.turbo ?? false,
          mints: 0n,
          burned: 0n,
          etchingTxid: tx.txid,
          timestamp: block.header.time,
          cenotaph: artifact.type === "cenotaph",
        };
        fx.etched.push(entry);
        entries.set(entry.id, entry);
        takenNames.add(entry.rune);
      }
    }

    const burned = new Map<string, bigint>();
    if (artifact?.type === "cenotaph") {
      for (const [id, bal] of unallocated) addTo(burned, id, bal);
    } else {
      const pointer = artifact?.type === "runestone" ? artifact.pointer : null;
      let vout: number | null = pointer;
      if (vout === null) {
        const i = tx.outputs.findIndex((o) => !isOpReturn(o.scriptPubKey));
        vout = i === -1 ? null : i;
      }
      for (const [id, bal] of unallocated) {
        if (bal <= 0n) continue;
        if (vout !== null) addTo(allocated[vout]!, id, bal);
        else addTo(burned, id, bal);
      }
    }

    allocated.forEach((balances, vout) => {
      if (balances.size === 0) return;
      const out = tx.outputs[vout]!;
      if (isOpReturn(out.scriptPubKey)) {
        for (const [id, amt] of balances) addTo(burned, id, amt);
        return;
      }
      const owner = scriptOwner(out.scriptPubKey, network);
      const key = `${tx.txid}:${vout}`;
      const held: OutpointBalance = { owner, balances: new Map() };
      for (const [id, amt] of balances) {
        held.balances.set(id, amt);
        fx.created.push({ txid: tx.txid, vout, outpoint: key, owner, runeId: id, amount: amt });
        addTo(eff(id).deltas, owner, amt);
      }
      outpoints.set(key, held);
    });

    for (const [id, amt] of burned) {
      if (amt <= 0n) continue;
      eff(id).burned += amt;
      addTo(fx.burned, id, amt);
      const entry = entries.get(id) ?? (await loadOne(ctx, entries, id));
      if (entry) {
        entry.burned += amt;
        fx.updated.set(id, entry);
      }
    }

    // drop zero net deltas (e.g. self-transfers) but keep the rune entry for the tx
    for (const e of perRune.values()) for (const [k, v] of e.deltas) if (v === 0n) e.deltas.delete(k);

    fx.txs.push({
      txid: tx.txid,
      txIndex,
      artifact: artifact
        ? {
            type: artifact.type,
            flaws: artifact.type === "cenotaph" ? artifact.flaws : [],
            mint: artifact.mint ? runeIdToString(artifact.mint) : null,
            etching: etched?.id ?? null,
            pointer: artifact.type === "runestone" ? artifact.pointer : null,
            edicts: artifact.type === "runestone" ? artifact.edicts.length : 0,
          }
        : null,
      runes: perRune,
      mintValid,
    });
  }

  // Updated entries for runes etched in this block are already in `etched`.
  for (const e of fx.etched) fx.updated.delete(e.id);
  return fx;
}

async function loadOne(ctx: IndexContext, cache: Map<string, RuneEntry>, id: string): Promise<RuneEntry | undefined> {
  const m = await ctx.loadRunes([id]);
  const e = m.get(id);
  if (e) cache.set(id, e);
  return e;
}

/** ord `tx_commits_to_rune`: a taproot input whose tapscript pushes the commitment, ≥6 confirmations old. */
async function commitment(tx: Transaction, rune: bigint, height: number, ctx: IndexContext): Promise<{ txid: string; funder: string | null } | null> {
  const target = runeCommitment(rune);
  for (const input of tx.inputs) {
    const tapscript = witnessTapscript(input.witness);
    if (!tapscript) continue;
    for (const ins of instructions(tapscript)) {
      if (ins.kind === "error") break;
      if (ins.kind !== "push") continue;
      if (!equalBytes(ins.data, target)) continue;
      const prev = await ctx.getPrevout(input.prevTxid, input.prevVout);
      if (!prev) throw new Error(`commit prevout ${input.prevTxid}:${input.prevVout} not found`);
      if (!isP2tr(prev.scriptPubKey)) continue;
      if (prev.height === null) continue;
      const confirmations = height - prev.height + 1;
      if (confirmations >= COMMIT_CONFIRMATIONS) return { txid: input.prevTxid, funder: prev.fundingAddress ?? null };
    }
  }
  return null;
}
