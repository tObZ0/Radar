import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromBase58, fromBase64, toBase58, utf8 } from './bytes';
import type { Venue } from './record';

export const PROGRAMS = {
  token: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  token2022: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  metadata: 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s',
  pump: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
  meteoraDbc: 'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',
} as const;
const WSOL = 'So11111111111111111111111111111111111111112';
const NO_KEY = '11111111111111111111111111111111';

/** One JSON-RPC call. Throws if the node cannot answer. */
export type Rpc = <T>(method: string, params: unknown[]) => Promise<T>;

export function httpRpc(url: string, timeoutMs = 15_000): Rpc {
  return async <T>(method: string, params: unknown[]): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = (await res.json().catch(() => null)) as {
      result?: T;
      error?: { message?: string };
    } | null;
    if (body?.error) throw new Error(body.error.message ?? 'RPC error');
    if (!res.ok || !body || body.result === undefined) throw new Error(`RPC HTTP ${res.status}`);
    return body.result;
  };
}

export interface Extension {
  type: number;
  data: Uint8Array;
}

/** Trading state while the coin is still on its launch curve. */
export interface Curve {
  address: string;
  /** Migrated to a regular pool: the curve numbers no longer describe the market. */
  complete: boolean;
  quoteIsSol: boolean;
  /** Real SOL held by the curve. */
  liquiditySol?: number;
  priceSol?: number;
  /** Token account owner(s) to leave out of holder concentration. */
  vaultOwner: string;
  tokensHeld: bigint;
}

export interface ChainCoin {
  mint: string;
  supply: bigint;
  decimals: number;
  mintAuthority?: string;
  freezeAuthority?: string;
  isToken2022: boolean;
  extensions: Extension[];
  name?: string;
  ticker?: string;
  uri?: string;
  metadataProblem?: string;
  /** Who can still change the name, ticker or image. */
  updateAuthority?: string;
  creator?: string;
  creatorIsProgram?: boolean;
  venue?: Venue;
  creatorProblem?: string;
  curve?: Curve;
}

interface Account {
  owner: string;
  data: Uint8Array;
}
type RawAccount = { owner: string; data: [string, string] } | null;
const account = (a: RawAccount): Account | undefined =>
  a ? { owner: a.owner, data: fromBase64(a.data[0]) } : undefined;

export function findPda(seeds: Uint8Array[], program: string): string {
  const tail = [fromBase58(program), utf8('ProgramDerivedAddress')];
  for (let bump = 255; bump >= 0; bump--) {
    const h = sha256.create();
    for (const s of [...seeds, Uint8Array.of(bump), ...tail]) h.update(s);
    const hash = h.digest();
    if (!isOnCurve(hash)) return toBase58(hash);
  }
  throw new Error('no program address');
}

function isOnCurve(key: Uint8Array): boolean {
  try {
    ed25519.Point.fromBytes(key, true);
    return true;
  } catch {
    return false;
  }
}

class Reader {
  private readonly view: DataView;
  constructor(
    private readonly b: Uint8Array,
    public at = 0,
  ) {
    this.view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  bytes(n: number): Uint8Array {
    if (n < 0 || this.at + n > this.b.length) throw new Error('unexpected end of account data');
    return this.b.subarray(this.at, (this.at += n));
  }
  u8 = () => this.bytes(1)[0]!;
  u16 = () => (this.bytes(2), this.view.getUint16(this.at - 2, true));
  u32 = () => (this.bytes(4), this.view.getUint32(this.at - 4, true));
  u64 = () => (this.bytes(8), this.view.getBigUint64(this.at - 8, true));
  u128 = () => this.u64() + (this.u64() << 64n);
  key = () => toBase58(this.bytes(32));
  /** borsh string; Metaplex pads with NULs. */
  string = () => new TextDecoder().decode(this.bytes(this.u32())).replace(/\0+$/, '');
}

const optionalKey = (k: string) => (k === NO_KEY ? undefined : k);

export function parseMint(mint: string, a: Account): ChainCoin | undefined {
  const isToken2022 = a.owner === PROGRAMS.token2022;
  if (!isToken2022 && a.owner !== PROGRAMS.token) return undefined;
  // A mint is 82 bytes. With extensions it is padded to 165 and tagged 1.
  if (a.data.length !== 82 && !(isToken2022 && a.data.length > 166 && a.data[165] === 1))
    return undefined;
  const r = new Reader(a.data);
  const hasMintAuthority = r.u32() === 1;
  const mintAuthority = r.key();
  const supply = r.u64();
  const decimals = r.u8();
  if (r.u8() !== 1) return undefined;
  const hasFreeze = r.u32() === 1;
  const freezeAuthority = r.key();

  const extensions: Extension[] = [];
  if (a.data.length > 166) {
    r.at = 166;
    while (r.at + 4 <= a.data.length) {
      const type = r.u16();
      if (type === 0) break;
      extensions.push({ type, data: r.bytes(r.u16()) });
    }
  }
  return {
    mint,
    supply,
    decimals,
    isToken2022,
    extensions,
    ...(hasMintAuthority && { mintAuthority }),
    ...(hasFreeze && { freezeAuthority }),
  };
}

const EXT_METADATA_POINTER = 18;
const EXT_TOKEN_METADATA = 19;

function readMetadata(coin: ChainCoin, metaplex: Account | undefined): void {
  const pointer = coin.extensions.find((e) => e.type === EXT_METADATA_POINTER);
  const target = pointer && optionalKey(toBase58(pointer.data.subarray(32, 64)));
  if (target === coin.mint) {
    const ext = coin.extensions.find((e) => e.type === EXT_TOKEN_METADATA);
    if (!ext) return void (coin.metadataProblem = 'The token has no name or ticker on chain.');
    const r = new Reader(ext.data);
    coin.updateAuthority = optionalKey(r.key());
    r.key();
    coin.name = r.string();
    coin.ticker = r.string();
    coin.uri = r.string();
    return;
  }
  if (metaplex?.owner === PROGRAMS.metadata && metaplex.data[0] === 4) {
    const r = new Reader(metaplex.data, 1);
    const updateAuthority = r.key();
    if (r.key() === coin.mint) {
      coin.name = r.string();
      coin.ticker = r.string();
      coin.uri = r.string();
      r.u16();
      if (r.u8()) for (let n = r.u32(); n > 0; n--) r.bytes(34);
      r.u8();
      if (r.u8() === 1) coin.updateAuthority = optionalKey(updateAuthority);
      return;
    }
  }
  coin.metadataProblem = 'The token has no name or ticker on chain that Sealpad can read.';
}

const PUMP_CURVE = Uint8Array.of(23, 183, 248, 55, 96, 216, 172, 96);
const DBC_POOL = Uint8Array.of(213, 224, 5, 209, 98, 69, 119, 92);
const hasTag = (a: Account | undefined, owner: string, tag: Uint8Array): a is Account =>
  a?.owner === owner && tag.every((x, i) => a.data[i] === x);

const SOL = 1e9;

function readPump(coin: ChainCoin, address: string, a: Account): void {
  const r = new Reader(a.data, 8);
  const virtualToken = r.u64();
  const virtualQuote = r.u64();
  const realToken = r.u64();
  const realQuote = r.u64();
  r.u64();
  const complete = r.u8() === 1;
  const creator = r.key();
  let quote: string | undefined;
  if (a.data.length >= 115) {
    r.at = 83;
    quote = optionalKey(r.key());
  }
  coin.venue = 'pump.fun';
  setCreator(coin, creator);
  const quoteIsSol = !quote || quote === WSOL;
  coin.curve = {
    address,
    complete,
    quoteIsSol,
    vaultOwner: address,
    tokensHeld: realToken,
    ...(quoteIsSol &&
      !complete && {
        liquiditySol: Number(realQuote) / SOL,
        ...(virtualToken > 0n && {
          priceSol: (Number(virtualQuote) / Number(virtualToken)) * (10 ** coin.decimals / SOL),
        }),
      }),
  };
}

/**
 * Venues let a program account take the creator slot later (fee sharing, holder
 * rewards), which hides the original creator. Such an account still matches a
 * record that names it (a multisig, say), but a difference proves nothing.
 */
function setCreator(coin: ChainCoin, creator: string): void {
  coin.creator = creator;
  coin.creatorIsProgram = !isOnCurve(fromBase58(creator));
}

function readDbc(coin: ChainCoin, address: string, a: Account, config: Account | undefined): void {
  const r = new Reader(a.data, 104);
  const creator = r.key();
  r.at = 232;
  const baseReserve = r.u64();
  const quoteReserve = r.u64();
  r.at = 280;
  const sqrtPrice = Number(r.u128()) / 2 ** 64;
  r.at = 305;
  const complete = r.u8() === 1;
  const quoteIsSol = config?.owner === PROGRAMS.meteoraDbc && new Reader(config.data, 8).key() === WSOL;
  coin.venue = 'meteora';
  setCreator(coin, creator);
  coin.curve = {
    address,
    complete,
    quoteIsSol,
    vaultOwner: findPda([utf8('pool_authority')], PROGRAMS.meteoraDbc),
    tokensHeld: baseReserve,
    ...(quoteIsSol &&
      !complete && {
        liquiditySol: Number(quoteReserve) / SOL,
        priceSol: sqrtPrice * sqrtPrice * (10 ** coin.decimals / SOL),
      }),
  };
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

export type ChainRead = { kind: 'found'; coin: ChainCoin } | { kind: 'missing' };

/**
 * Read a coin. Throws only if the mint itself cannot be read; anything else that
 * fails is left undefined with a `...Problem`. `poolHint` only saves a lookup:
 * the pool it names must itself say it belongs to this mint.
 */
export async function readCoin(rpc: Rpc, mint: string, poolHint?: string): Promise<ChainRead> {
  const mintBytes = fromBase58(mint);
  const metadataPda = findPda(
    [utf8('metadata'), fromBase58(PROGRAMS.metadata), mintBytes],
    PROGRAMS.metadata,
  );
  const curvePda = findPda([utf8('bonding-curve'), mintBytes], PROGRAMS.pump);
  const keys = [mint, metadataPda, curvePda, ...(poolHint ? [poolHint] : [])];
  const { value } = await rpc<{ value: RawAccount[] }>('getMultipleAccounts', [
    keys,
    { encoding: 'base64', commitment: 'confirmed' },
  ]);
  const [mintAccount, metaplex, pumpCurve, hinted] = value.map(account);
  const coin = mintAccount && parseMint(mint, mintAccount);
  if (!coin) return { kind: 'missing' };

  try {
    readMetadata(coin, metaplex);
  } catch (e) {
    delete coin.name;
    delete coin.ticker;
    coin.metadataProblem = `The token metadata could not be read: ${reason(e)}.`;
  }

  try {
    if (hasTag(pumpCurve, PROGRAMS.pump, PUMP_CURVE)) readPump(coin, curvePda, pumpCurve);
    else {
      const pool = await findDbcPool(rpc, mint, poolHint, hinted);
      if (pool) {
        const configKey = toBase58(pool.account.data.subarray(72, 104));
        const config = await rpc<{ value: RawAccount }>('getAccountInfo', [
          configKey,
          { encoding: 'base64', commitment: 'confirmed' },
        ]);
        readDbc(coin, pool.address, pool.account, account(config.value));
      } else
        coin.creatorProblem = 'This coin has no pump.fun curve or Meteora launch pool, so no creator is recorded.';
    }
  } catch (e) {
    coin.creatorProblem = `The launch pool could not be read: ${reason(e)}.`;
  }
  return { kind: 'found', coin };
}

async function findDbcPool(
  rpc: Rpc,
  mint: string,
  hint: string | undefined,
  hinted: Account | undefined,
): Promise<{ address: string; account: Account } | undefined> {
  const belongs = (a: Account | undefined): a is Account =>
    hasTag(a, PROGRAMS.meteoraDbc, DBC_POOL) && toBase58(a.data.subarray(136, 168)) === mint;
  if (hint && belongs(hinted)) return { address: hint, account: hinted };
  const found = await rpc<{ pubkey: string; account: NonNullable<RawAccount> }[]>('getProgramAccounts', [
    PROGRAMS.meteoraDbc,
    {
      encoding: 'base64',
      commitment: 'confirmed',
      filters: [
        { memcmp: { offset: 0, bytes: toBase58(DBC_POOL) } },
        { memcmp: { offset: 136, bytes: mint } },
      ],
    },
  ]);
  const pool = found[0];
  const a = pool && account(pool.account);
  return pool && belongs(a) ? { address: pool.pubkey, account: a } : undefined;
}

export interface Holders {
  /** Share of supply held by the ten largest wallets, launch curve left out. */
  top10Share: number;
  largestShare: number;
}

export async function readHolders(rpc: Rpc, coin: ChainCoin): Promise<Holders> {
  const { value } = await rpc<{ value: { address: string; amount: string }[] }>(
    'getTokenLargestAccounts',
    [coin.mint, { commitment: 'confirmed' }],
  );
  if (coin.supply === 0n) throw new Error('The supply is zero.');
  const accounts = await rpc<{ value: RawAccount[] }>('getMultipleAccounts', [
    value.map((v) => v.address),
    { encoding: 'base64', commitment: 'confirmed' },
  ]);
  const byOwner = new Map<string, bigint>();
  value.forEach((v, i) => {
    const data = account(accounts.value[i] ?? null)?.data;
    const owner = data ? toBase58(data.subarray(32, 64)) : v.address;
    if (owner !== coin.curve?.vaultOwner)
      byOwner.set(owner, (byOwner.get(owner) ?? 0n) + BigInt(v.amount));
  });
  const shares = [...byOwner.values()]
    .map((a) => Number((a * 1_000_000n) / coin.supply) / 1_000_000)
    .sort((a, b) => b - a);
  return {
    top10Share: shares.slice(0, 10).reduce((a, b) => a + b, 0),
    largestShare: shares[0] ?? 0,
  };
}
