import { describe, expect, it } from "vitest";
import { encodeMetaAddress, keysFromPrivateKeys, metaAddressOf, randomPrivateKey } from "@shade/stealth";
import { deriveStoreKey, fromJson, open, seal, toJson } from "@/lib/vault/crypto";
import { EncryptedStore, memoryBackend } from "@/lib/vault/store";
import { decodeViewingKey, encodeViewingKey } from "@/lib/vault/viewing-key";

const identity = () => {
  const keys = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
  return { keys, metaHex: encodeMetaAddress(metaAddressOf(keys)) };
};

describe("vault crypto", () => {
  it("round-trips values including bigints", async () => {
    const key = await deriveStoreKey(randomPrivateKey());
    const value = { amount: 10n ** 30n, list: [1n, 2n], nested: { block: 781319n, s: "x" } };
    expect(fromJson(toJson(value))).toEqual(value);
    const sealed = await seal(key, value, "aad");
    expect(sealed.ct).not.toContain("781319");
    expect(await open(key, sealed, "aad")).toEqual(value);
  });

  it("uses a fresh IV per encryption", async () => {
    const key = await deriveStoreKey(randomPrivateKey());
    const a = await seal(key, { x: 1 }, "aad");
    const b = await seal(key, { x: 1 }, "aad");
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("rejects the wrong key, the wrong associated data and tampering", async () => {
    const k1 = await deriveStoreKey(randomPrivateKey());
    const k2 = await deriveStoreKey(randomPrivateKey());
    const sealed = await seal(k1, { secret: true }, "slot-a");
    await expect(open(k2, sealed, "slot-a")).rejects.toThrow();
    await expect(open(k1, sealed, "slot-b")).rejects.toThrow();
    const ct = atob(sealed.ct);
    const flipped = btoa(String.fromCharCode(ct.charCodeAt(0) ^ 1) + ct.slice(1));
    await expect(open(k1, { ...sealed, ct: flipped }, "slot-a")).rejects.toThrow();
  });

  it("derives the same key for the same viewing key", async () => {
    const vk = randomPrivateKey();
    const sealed = await seal(await deriveStoreKey(vk), [1, 2, 3], "a");
    expect(await open(await deriveStoreKey(vk), sealed, "a")).toEqual([1, 2, 3]);
  });
});

describe("EncryptedStore", () => {
  it("stores per-identity collections and serialises concurrent updates", async () => {
    const backend = memoryBackend();
    const { keys, metaHex } = identity();
    const store = await EncryptedStore.open(backend, keys.viewingPrivateKey, metaHex);
    expect(await store.get("history", [] as number[])).toEqual([]);
    await Promise.all(Array.from({ length: 25 }, (_, i) => store.update("history", [] as number[], (h) => [...h, i])));
    expect((await store.get("history", [] as number[])).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    // nothing stored in plaintext
    for (const k of await backend.keys()) expect(JSON.stringify(await backend.get(k))).not.toMatch(/"history"|\[0,/);
  });

  it("isolates identities sharing a browser and refuses foreign backups", async () => {
    const backend = memoryBackend();
    const a = identity();
    const b = identity();
    const sa = await EncryptedStore.open(backend, a.keys.viewingPrivateKey, a.metaHex);
    const sb = await EncryptedStore.open(backend, b.keys.viewingPrivateKey, b.metaHex);
    await sa.set("invoices", ["a-invoice"]);
    expect(await sb.get("invoices", [])).toEqual([]);
    await expect(sb.importAll(await sa.exportAll())).rejects.toThrow(/different identity/);
  });

  it("exports and re-imports a backup into a fresh browser", async () => {
    const { keys, metaHex } = identity();
    const s1 = await EncryptedStore.open(memoryBackend(), keys.viewingPrivateKey, metaHex);
    await s1.set("requests", [{ id: 1, amount: 5n }]);
    const backup = await s1.exportAll();
    const s2 = await EncryptedStore.open(memoryBackend(), keys.viewingPrivateKey, metaHex);
    expect(await s2.importAll(backup)).toBe(1);
    expect(await s2.get("requests", [])).toEqual([{ id: 1, amount: 5n }]);
    await s2.wipe();
    expect(await s2.get("requests", [])).toEqual([]);
  });

  it("rejects a corrupted backup without writing anything", async () => {
    const { keys, metaHex } = identity();
    const s1 = await EncryptedStore.open(memoryBackend(), keys.viewingPrivateKey, metaHex);
    await s1.set("history", [1]);
    const backup = await s1.exportAll();
    const [k, v] = Object.entries(backup)[0]!;
    const target = memoryBackend();
    const s2 = await EncryptedStore.open(target, keys.viewingPrivateKey, metaHex);
    await expect(s2.importAll({ [k]: { ...v, ct: v.ct.slice(0, -4) + "AAAA" } })).rejects.toThrow();
    expect(await target.keys()).toEqual([]);
  });
});

describe("viewing key export", () => {
  it("round-trips and rejects garbage", () => {
    const { keys } = identity();
    const text = encodeViewingKey({ viewingPrivateKey: keys.viewingPrivateKey, spendingPublicKey: keys.spendingPublicKey });
    expect(text).toMatch(/^shadeview1:[0-9a-f]{130}$/);
    expect(decodeViewingKey(` ${text} `)).toEqual({ viewingPrivateKey: keys.viewingPrivateKey, spendingPublicKey: keys.spendingPublicKey });
    expect(() => decodeViewingKey("st:elysium:0x02")).toThrow(/Not a SHADE viewing key/);
    expect(() => decodeViewingKey("shadeview1:abcd")).toThrow(/corrupted/);
    expect(() => decodeViewingKey(`shadeview1:${"00".repeat(32)}${keys.spendingPublicKey.slice(2)}`)).toThrow(/viewing key/);
  });
});
