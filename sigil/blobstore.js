// State for an altar running on serverless (Vercel): many short-lived
// instances may handle requests at once, so nothing can rely on one process's
// memory.
//
//   BlobLedger: create-only keys. "Claim use #i of this token" is a write that
//     fails if the key exists, so two instances can never both spend the same
//     L402 call or the same mana. This is what keeps money correct.
//   BlobStore: the altar snapshot (spells, counters, echoes) as one JSON blob,
//     written with If-Match. On a conflict it rebases this instance's changes
//     onto the newer snapshot (counters add, new spells and echoes union), so
//     concurrent writers do not lose each other's updates.
//
// Both take the @vercel/blob API ({ put, get, head }) so tests can pass a fake.
import { encode, decode } from './store.js';

const PRIVATE = { access: 'private', addRandomSuffix: false, contentType: 'application/json' };

async function readText(blobApi, pathname, opts = {}) {
  const r = await blobApi.get(pathname, { access: 'private', useCache: false, ...opts });
  if (!r) return null;
  if (r.statusCode === 304) return { notModified: true, etag: r.blob.etag };
  return { text: await new Response(r.stream).text(), etag: r.blob.etag };
}

// Create-only write. true = created, false = it already existed.
async function create(blobApi, pathname, body) {
  try {
    await blobApi.put(pathname, body, { ...PRIVATE, allowOverwrite: false });
    return true;
  } catch (e) {
    // Whatever wording the API uses, "already there" is confirmed by a head().
    const exists = await blobApi.head(pathname).then(() => true, () => false);
    if (exists) return false;
    throw e;
  }
}

export class BlobLedger {
  constructor(blobApi, prefix = 'sigil/ledger') { Object.assign(this, { blob: blobApi, prefix }); }

  /** Claim the first free slot below `limit` (starting at `from`). Returns its index, or -1 if all are taken. */
  async claim(key, limit, from = 0) {
    for (let i = Math.max(0, from); i < limit; i++) {
      if (await create(this.blob, `${this.prefix}/${key}/${i}`, '1')) return i;
    }
    return -1;
  }

  /** Write `value` under `key` once; returns whatever value the key holds afterwards. */
  async once(key, value) {
    const path = `${this.prefix}/${key}`;
    if (await create(this.blob, path, JSON.stringify(value))) return value;
    const r = await readText(this.blob, path);
    return r?.text ? JSON.parse(r.text) : null;
  }
}

// Counters that only ever grow; a rebase adds this instance's increase.
const COUNTERS = ['calls', 'freeCalls'];
const REVENUE = ['etcher', 'hoard', 'altar'];

export function rebase(base, local, remote) {
  const out = structuredClone(remote);
  const bSpells = new Map((base?.spells ?? []).map((s) => [s.name, s]));
  const rSpells = new Map(out.spells.map((s) => [s.name, s]));
  for (const s of local.spells) {
    const r = rSpells.get(s.name);
    const b = bSpells.get(s.name);
    if (!r) { out.spells.push(structuredClone(s)); continue; }
    for (const k of COUNTERS) r[k] += s[k] - (b?.[k] ?? 0);
    for (const k of REVENUE) r.revenue[k] += s.revenue[k] - (b?.revenue[k] ?? 0);
    if (typeof s.minted === 'bigint') r.minted += s.minted - (b?.minted ?? 0n);
  }
  const seen = new Set((base?.echoes ?? []).map((e) => `${e.at}|${e.rune}|${e.via}`));
  const mine = local.echoes.filter((e) => !seen.has(`${e.at}|${e.rune}|${e.via}`));
  out.echoes = [...mine, ...out.echoes].sort((a, b) => b.at - a.at).slice(0, 40);
  // Token and mana spends live in the ledger on serverless; keep whichever saw more.
  for (const k of ['tokens', 'mana', 'balances']) {
    const m = new Map(out[k] ?? []);
    for (const [key, v] of local[k] ?? []) if (!m.has(key)) m.set(key, v);
    out[k] = [...m.entries()];
  }
  return out;
}

export class BlobStore {
  constructor(blobApi, pathname = 'sigil/state.json') {
    Object.assign(this, { blob: blobApi, path: pathname, etag: null, base: null, onRebase: null });
  }

  /** Latest snapshot, or null if there is none. Cheap when unchanged (If-None-Match). */
  async load() {
    const r = await readText(this.blob, this.path, this.etag ? { ifNoneMatch: this.etag } : {});
    if (!r) return null;
    if (r.notModified) return undefined; // caller keeps what it has
    this.etag = r.etag;
    this.base = decode(r.text);
    return decode(r.text);
  }

  async save(obj) {
    let snapshot = obj;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const res = this.etag
          ? await this.blob.put(this.path, encode(snapshot), { ...PRIVATE, allowOverwrite: true, ifMatch: this.etag })
          : await this.blob.put(this.path, encode(snapshot), { ...PRIVATE, allowOverwrite: false });
        this.etag = res.etag;
        this.base = decode(encode(snapshot));
        if (snapshot !== obj) this.onRebase?.(snapshot);
        return;
      } catch (e) {
        // Someone else wrote first: rebase our changes onto theirs and retry.
        const r = await readText(this.blob, this.path);
        if (!r || (r.etag === this.etag && this.etag)) throw e;
        const remote = decode(r.text);
        snapshot = rebase(this.base, decode(encode(snapshot)), remote);
        this.base = remote;
        this.etag = r.etag;
      }
    }
    throw Object.assign(new Error('state is busy; try again'), { status: 503, code: 'busy' });
  }
}

/** The macaroon root key: env first, else one random key created once in the private store. */
export async function blobRootKey(blobApi, env = process.env, pathname = 'sigil/secret/root.key') {
  if (env.SIGIL_ROOT_KEY) return env.SIGIL_ROOT_KEY;
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  if (await create(blobApi, pathname, fresh)) return fresh;
  const r = await readText(blobApi, pathname);
  if (!r?.text || !/^[0-9a-f]{64}$/.test(r.text.trim())) throw new Error('root key blob is unreadable');
  return r.text.trim();
}
