import { keccak256, type Hex } from "viem";
import { deriveStoreKey, open, seal, type Sealed } from "./crypto";

/** Minimal async key/value backend. IndexedDB in the browser, a Map in tests. */
export interface KvBackend {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function memoryBackend(): KvBackend {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => structuredClone(m.get(k)),
    set: async (k, v) => void m.set(k, structuredClone(v)),
    del: async (k) => void m.delete(k),
    keys: async () => [...m.keys()],
  };
}

export async function indexedDbBackend(): Promise<KvBackend> {
  const idb = await import("idb-keyval");
  const store = idb.createStore("shade", "vault");
  return {
    get: (k) => idb.get(k, store),
    set: (k, v) => idb.set(k, v, store),
    del: (k) => idb.del(k, store),
    keys: async () => (await idb.keys(store)).map(String),
  };
}

export type Collection = "history" | "invoices" | "requests" | "scan" | "contacts";

/**
 * Encrypted, identity-scoped document store. Each collection is one sealed JSON document,
 * namespaced by a hash of the meta-address (so several identities can share one browser) and
 * bound to that namespace through AES-GCM associated data (so blobs cannot be swapped).
 */
export class EncryptedStore {
  private constructor(
    private readonly backend: KvBackend,
    private readonly key: CryptoKey,
    readonly namespace: string,
  ) {}

  static async open(backend: KvBackend, viewingPrivateKey: Hex, metaAddress: Hex): Promise<EncryptedStore> {
    const namespace = keccak256(metaAddress).slice(2, 18);
    return new EncryptedStore(backend, await deriveStoreKey(viewingPrivateKey), namespace);
  }

  private k(c: Collection) {
    return `shade:v1:${this.namespace}:${c}`;
  }

  async get<T>(c: Collection, fallback: T): Promise<T> {
    const sealed = (await this.backend.get(this.k(c))) as Sealed | undefined;
    if (!sealed) return fallback;
    return open<T>(this.key, sealed, this.k(c));
  }

  async set<T>(c: Collection, value: T): Promise<void> {
    await this.backend.set(this.k(c), await seal(this.key, value, this.k(c)));
  }

  /** Read-modify-write, serialised per collection so concurrent updates never lose writes. */
  private locks = new Map<Collection, Promise<unknown>>();
  async update<T>(c: Collection, fallback: T, fn: (current: T) => T): Promise<T> {
    const prev = this.locks.get(c) ?? Promise.resolve();
    const next = prev.then(async () => {
      const value = fn(await this.get(c, fallback));
      await this.set(c, value);
      return value;
    });
    this.locks.set(c, next.catch(() => undefined));
    return next;
  }

  async exportAll(): Promise<Record<string, Sealed>> {
    const out: Record<string, Sealed> = {};
    for (const key of await this.backend.keys()) {
      if (key.startsWith(`shade:v1:${this.namespace}:`)) out[key] = (await this.backend.get(key)) as Sealed;
    }
    return out;
  }

  /** Import an encrypted backup. Every blob is test-decrypted first; nothing is written on failure. */
  async importAll(blobs: Record<string, Sealed>): Promise<number> {
    const prefix = `shade:v1:${this.namespace}:`;
    const entries = Object.entries(blobs).filter(([k]) => k.startsWith(prefix));
    if (entries.length === 0) throw new Error("This backup belongs to a different identity.");
    for (const [k, v] of entries) await open(this.key, v, k);
    for (const [k, v] of entries) await this.backend.set(k, v);
    return entries.length;
  }

  async wipe(): Promise<void> {
    for (const key of await this.backend.keys()) if (key.startsWith(`shade:v1:${this.namespace}:`)) await this.backend.del(key);
  }
}
