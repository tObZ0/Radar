import type { IndexContext, OutpointBalance, Prevout, RuneEntry, BlockEffects } from "../src/updater";
import { hexToBytes } from "../src/bytes";

/** In-memory IndexContext used by tests: applies BlockEffects like the DB store does. */
export class MemoryState implements IndexContext {
  outpoints = new Map<string, OutpointBalance>();
  runes = new Map<string, RuneEntry>();
  names = new Set<bigint>();
  prevouts = new Map<string, Prevout>();
  runeCount = 0;

  addRune(e: RuneEntry) {
    this.runes.set(e.id, structuredClone(e));
    this.names.add(e.rune);
    this.runeCount++;
  }
  async loadOutpoints(keys: string[]) {
    const m = new Map<string, OutpointBalance>();
    for (const k of keys) {
      const v = this.outpoints.get(k);
      if (v) m.set(k, { owner: v.owner, balances: new Map(v.balances) });
    }
    return m;
  }
  async loadRunes(ids: string[]) {
    const m = new Map<string, RuneEntry>();
    for (const id of ids) {
      const e = this.runes.get(id);
      if (e) m.set(id, structuredClone(e));
    }
    return m;
  }
  async existingRunes(r: bigint[]) {
    return new Set(r.filter((x) => this.names.has(x)));
  }
  async getPrevout(txid: string, vout: number) {
    return this.prevouts.get(`${txid}:${vout}`) ?? null;
  }
  apply(fx: BlockEffects) {
    for (const s of fx.spent) this.outpoints.delete(s.outpoint);
    for (const c of fx.created) {
      let o = this.outpoints.get(c.outpoint);
      if (!o) this.outpoints.set(c.outpoint, (o = { owner: c.owner, balances: new Map() }));
      o.balances.set(c.runeId, c.amount);
    }
    // outputs created and spent within the same block
    for (const s of fx.spent) if (fx.created.some((c) => c.outpoint === s.outpoint)) this.outpoints.delete(s.outpoint);
    for (const e of fx.etched) this.addRune(e);
    for (const [id, e] of fx.updated) this.runes.set(id, structuredClone(e));
  }
  /** Σ unspent balances for a rune. */
  circulating(id: string) {
    let s = 0n;
    for (const o of this.outpoints.values()) s += o.balances.get(id) ?? 0n;
    return s;
  }
}

export function prevoutsFromFixture(json: Record<string, { spk: string; height: number | null; funder: string | null }>) {
  const m = new Map<string, Prevout>();
  for (const [k, v] of Object.entries(json)) m.set(k, { scriptPubKey: hexToBytes(v.spk), height: v.height, fundingAddress: v.funder });
  return m;
}
