/**
 * Protocol indexer adapters. Scribe decodes Runes and Ordinals activity from raw blocks itself;
 * these adapters add what only a full index from genesis knows: total minted supply, holder
 * counts and balances, inscription numbers and current locations.
 *
 * - OrdIndexer: a self-hosted `ord server` (JSON API, `Accept: application/json`). No key.
 * - HiroIndexer: Hiro Ordinals + Runes APIs (API key via `x-api-key`).
 * - UnisatIndexer: UniSat Open API (Bearer key).
 */
import { getJson, ProviderError } from "./http";
import type { InscriptionIndexInfo, ProtocolIndexer, RuneHolder, RuneIndexInfo } from "./types";

const enc = encodeURIComponent;

export class OrdIndexer implements ProtocolIndexer {
  readonly name = "ord";
  constructor(private baseUrl: string) {}
  private get<T>(p: string) {
    return getJson<T>(`${this.baseUrl.replace(/\/$/, "")}${p}`, { provider: this.name, headers: { accept: "application/json" } });
  }
  async runeInfo(idOrName: string): Promise<RuneIndexInfo> {
    const r = await this.get<{ entry: { spaced_rune: string; mints: number; premine: string | number; burned: string | number; terms?: { amount?: string | number } | null }; id: string; mintable: boolean }>(`/rune/${enc(idOrName)}`);
    const amount = r.entry.terms?.amount != null ? BigInt(r.entry.terms.amount) : 0n;
    const supply = BigInt(r.entry.premine) + BigInt(r.entry.mints) * amount;
    return { runeId: r.id, spacedName: r.entry.spaced_rune, mints: String(r.entry.mints), supply: supply.toString(), burned: String(r.entry.burned), holders: null, mintable: r.mintable, source: this.name };
  }
  async runeHolders(): Promise<RuneHolder[]> {
    throw new ProviderError(this.name, "ord does not expose a holder list");
  }
  async inscription(idOrNumber: string): Promise<InscriptionIndexInfo> {
    const i = await this.get<{ id: string; number: number; address: string | null; sat: number | null; value: number | null }>(`/inscription/${enc(idOrNumber)}`);
    return { id: i.id, number: i.number, address: i.address, sat: i.sat === null ? null : String(i.sat), outputValue: i.value, source: this.name };
  }
  async addressRunes(address: string) {
    const a = await this.get<{ runes_balances?: [string, string, string][] }>(`/address/${enc(address)}`);
    return (a.runes_balances ?? []).map(([spacedName, amount]) => ({ runeId: "", spacedName, amount, divisibility: 0 }));
  }
}

export class HiroIndexer implements ProtocolIndexer {
  readonly name = "hiro";
  constructor(
    private apiKey: string,
    private baseUrl = "https://api.hiro.so",
  ) {}
  private get<T>(p: string) {
    return getJson<T>(`${this.baseUrl}${p}`, { provider: this.name, headers: { "x-api-key": this.apiKey } });
  }
  async runeInfo(idOrName: string): Promise<RuneIndexInfo> {
    const r = await this.get<{
      id: string;
      spaced_name: string;
      divisibility: number;
      supply: { current: string; minted: string; mint_count: number; burned: string; total_mints: string | null; premine: string; mintable: boolean; holders?: number };
    }>(`/runes/v1/etchings/${enc(idOrName.replace(/•/g, ""))}`);
    const scale = (v: string) => scaleDecimal(v, r.divisibility);
    return {
      runeId: r.id,
      spacedName: r.spaced_name,
      mints: String(r.supply.mint_count),
      supply: scale(r.supply.current),
      burned: scale(r.supply.burned),
      holders: r.supply.holders ?? null,
      mintable: r.supply.mintable,
      source: this.name,
    };
  }
  async runeHolders(idOrName: string, limit = 20): Promise<RuneHolder[]> {
    const r = await this.get<{ results: { address: string; balance: string }[] }>(`/runes/v1/etchings/${enc(idOrName.replace(/•/g, ""))}/holders?limit=${limit}`);
    return r.results.map((h) => ({ address: h.address, amount: h.balance }));
  }
  async inscription(idOrNumber: string): Promise<InscriptionIndexInfo> {
    const i = await this.get<{ id: string; number: number; address: string | null; sat_ordinal: string | null; value: string | null }>(`/ordinals/v1/inscriptions/${enc(idOrNumber)}`);
    return { id: i.id, number: i.number, address: i.address, sat: i.sat_ordinal, outputValue: i.value === null ? null : Number(i.value), source: this.name };
  }
  async addressRunes(address: string) {
    const r = await this.get<{ results: { rune: { id: string; spaced_name: string; divisibility?: number }; balance: string }[] }>(`/runes/v1/addresses/${enc(address)}/balances?limit=60`);
    return r.results.map((b) => ({ runeId: b.rune.id, spacedName: b.rune.spaced_name, amount: b.balance, divisibility: b.rune.divisibility ?? 0 }));
  }
}

/** Hiro reports decimal strings ("12.5"); normalize to integer base units. */
function scaleDecimal(v: string, div: number): string {
  const [i, f = ""] = v.split(".");
  return BigInt((i ?? "0") + f.padEnd(div, "0").slice(0, div)).toString();
}

export class UnisatIndexer implements ProtocolIndexer {
  readonly name = "unisat";
  constructor(
    private apiKey: string,
    private baseUrl = "https://open-api.unisat.io",
  ) {}
  private async get<T>(p: string): Promise<T> {
    const r = await getJson<{ code: number; msg: string; data: T }>(`${this.baseUrl}${p}`, { provider: this.name, headers: { authorization: `Bearer ${this.apiKey}` } });
    if (r.code !== 0) throw new ProviderError(this.name, r.msg);
    return r.data;
  }
  async runeInfo(idOrName: string): Promise<RuneIndexInfo> {
    const r = await this.get<{ runeid: string; spacedRune: string; mints: string; supply: string; burned: string; holders: number; mintable: boolean }>(`/v1/indexer/runes/${enc(idOrName)}/info`);
    return { runeId: r.runeid, spacedName: r.spacedRune, mints: r.mints, supply: r.supply, burned: r.burned, holders: r.holders, mintable: r.mintable, source: this.name };
  }
  async runeHolders(idOrName: string, limit = 20): Promise<RuneHolder[]> {
    const r = await this.get<{ detail: { address: string; amount: string }[] }>(`/v1/indexer/runes/${enc(idOrName)}/holders?start=0&limit=${limit}`);
    return r.detail.map((h) => ({ address: h.address, amount: h.amount }));
  }
  async inscription(id: string): Promise<InscriptionIndexInfo> {
    const i = await this.get<{ inscriptionId: string; inscriptionNumber: number; address: string; outSatoshi: number; offset: number }>(`/v1/indexer/inscription/info/${enc(id)}`);
    return { id: i.inscriptionId, number: i.inscriptionNumber, address: i.address, sat: null, outputValue: i.outSatoshi, source: this.name };
  }
  async addressRunes(address: string) {
    const r = await this.get<{ detail: { runeid: string; spacedRune: string; amount: string; divisibility: number }[] }>(`/v1/indexer/address/${enc(address)}/runes/balance-list?start=0&limit=60`);
    return r.detail.map((b) => ({ runeId: b.runeid, spacedName: b.spacedRune, amount: b.amount, divisibility: b.divisibility }));
  }
}
