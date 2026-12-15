// Holder proofs on mainnet: rune balances from your own `ord` server, address
// control from BIP-322 signatures. Both free and self-hosted.
//   ord --index-runes --index-addresses server --http-port 8080
import { request } from './lightning.js';

const NAME = (s) => String(s).replace(/[•.]/g, '').toUpperCase();

// "12.5" at divisibility 2 -> 1250n. Rejects malformed or over-precise input.
export function decimalToUnits(text, divisibility) {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(text));
  if (!m) throw new Error(`bad decimal "${text}"`);
  const frac = m[2] ?? '';
  if (frac.length > divisibility) throw new Error(`"${text}" has more decimals than divisibility ${divisibility}`);
  return BigInt(m[1]) * 10n ** BigInt(divisibility) + BigInt(frac.padEnd(divisibility, '0') || '0');
}

export class OrdIndexer {
  constructor({ url, ttl = 15000 } = {}) {
    Object.assign(this, { url, ttl });
    this.runes = new Map();     // NAME -> entry (immutable once etched)
    this.addresses = new Map(); // address -> { at, info }
  }

  async rune(name) {
    const n = NAME(name);
    if (this.runes.has(n)) return this.runes.get(n);
    try {
      const r = await request(this.url, `/rune/${n}`);
      const entry = { ...r.entry, id: r.id }; // ord serializes RuneId as "block:tx"
      this.runes.set(n, entry);
      return entry;
    } catch (e) {
      if (e.status === 404) return null; // not etched on chain (yet); don't cache
      throw e;
    }
  }

  async addressInfo(address) {
    const hit = this.addresses.get(address);
    if (hit && Date.now() - hit.at < this.ttl) return hit.info;
    const info = await request(this.url, `/address/${encodeURIComponent(address)}`);
    if (!Array.isArray(info?.runes_balances)) {
      throw new Error('ord returned no rune balances: run it with --index-runes and --index-addresses');
    }
    this.addresses.set(address, { at: Date.now(), info });
    if (this.addresses.size > 5000) this.addresses.delete(this.addresses.keys().next().value);
    return info;
  }

  /** Balance of `name` held by `address`, in base units. */
  async balance(name, address) {
    const entry = await this.rune(name);
    if (!entry) return 0n;
    const info = await this.addressInfo(address);
    const row = info.runes_balances.find(([spaced]) => NAME(spaced) === NAME(name));
    return row ? decimalToUnits(row[1], entry.divisibility) : 0n;
  }
}

export async function bip322Verify(address, message, signature) {
  const { Verifier } = await import('bip322-js');
  try {
    return Verifier.verifySignature(address, message, signature) === true;
  } catch {
    return false; // malformed address or signature
  }
}

// The holder provider the Altar consumes: verify(address, signature, message).
export class OrdHolders {
  constructor({ indexer, verify }) {
    Object.assign(this, { indexer, name: 'ord' });
    this.verify = verify ?? ((address, signature, message) => bip322Verify(address, message, signature));
  }
  balance(spell, address) { return this.indexer.balance(spell.name, address); }
}

export function holdersFromEnv(env = process.env) {
  if (!env.ORD_URL) return null;
  return new OrdHolders({ indexer: new OrdIndexer({ url: env.ORD_URL }) });
}
