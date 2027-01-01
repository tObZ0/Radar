import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ALGORITHMS, ALGORITHM_IDS } from "@/lib/pqc/algorithms";
import { decodeFixed, fromBase64, fromHex, toBase64, toHex } from "@/lib/pqc/encoding";
import { engine } from "@/lib/pqc/engine";
import { parseQryptFile, privateKeyFile, publicKeyFile, readPrivateKey, signatureFile } from "@/lib/pqc/files";
import { MAX_MESSAGE_BYTES, preparePayload } from "@/lib/pqc/payload";

describe("encodings", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
  it("round-trips hex and Base64", () => {
    expect(fromHex(toHex(bytes))).toEqual(bytes);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
  it("accepts URL-safe and unpadded Base64, whitespace and an optional 0x", () => {
    expect(fromBase64(Buffer.from(bytes).toString("base64url"))).toEqual(bytes);
    expect(fromHex("00 01\n02")).toEqual(Uint8Array.of(0, 1, 2));
    expect(fromHex("0XFF")).toEqual(Uint8Array.of(255));
  });
  it.each(["0xabc", "0xzz", "xyz"])("rejects malformed hex %s", (s) => expect(() => fromHex(s)).toThrow(/not valid hex/));
  it.each(["a", "ab$d", "AB=C", "AB"])("rejects malformed Base64 %s", (s) => expect(() => fromBase64(s)).toThrow(/Base64/));
  it("detects the encoding of fixed-size values and explains failures", () => {
    const key = bytes.slice(0, 32);
    expect(decodeFixed(toHex(key), 32, "Key")).toEqual({ bytes: key, encoding: "hex" });
    expect(decodeFixed(toBase64(key), 32, "Key")).toEqual({ bytes: key, encoding: "base64" });
    const ambiguous = "abcdabcdabcdabcd"; // 8 bytes of hex or 12 bytes of Base64
    expect(decodeFixed(ambiguous, 8, "Key").encoding).toBe("hex");
    expect(decodeFixed(ambiguous, 12, "Key").encoding).toBe("base64");
    expect(() => decodeFixed("", 32, "Key")).toThrow("Key is empty");
    expect(() => decodeFixed("0x00", 32, "Key")).toThrow("expected 32 bytes, got 1");
    expect(() => decodeFixed("!!", 32, "Key")).toThrow("neither valid hex nor valid Base64");
  });
});

describe("message payloads", () => {
  it("hashes the UTF-8 bytes with SHA-256", () => {
    const p = preparePayload("ML-DSA-65", { text: "héllo 🔐", encoding: "utf8", mode: "sha256" });
    expect(Buffer.from(p.payload).toString("hex")).toBe(createHash("sha256").update("héllo 🔐").digest("hex"));
  });
  it("gives the same payload for the same bytes in different encodings", () => {
    const a = preparePayload("ML-DSA-65", { text: "hi", encoding: "utf8", mode: "raw" }).payload;
    expect(preparePayload("ML-DSA-65", { text: "0x6869", encoding: "hex", mode: "raw" }).payload).toEqual(a);
    expect(preparePayload("ML-DSA-65", { text: "aGk=", encoding: "base64", mode: "raw" }).payload).toEqual(a);
  });
  it("rejects empty and oversized messages", () => {
    expect(() => preparePayload("ML-DSA-65", { text: "", encoding: "utf8", mode: "sha256" })).toThrow(/Enter a message/);
    expect(() => preparePayload("ML-DSA-65", { text: "a".repeat(MAX_MESSAGE_BYTES + 1), encoding: "utf8", mode: "raw" })).toThrow(/limit/);
  });
  it("allows raw SLH-DSA payloads only at 32 bytes", () => {
    expect(() => preparePayload("SLH-DSA-SHA2-128s", { text: "short", encoding: "utf8", mode: "raw" })).toThrow(/exactly 32 bytes/);
    expect(preparePayload("SLH-DSA-SHA2-128s", { text: "a".repeat(32), encoding: "utf8", mode: "raw" }).payload.length).toBe(32);
  });
});

describe.each(ALGORITHM_IDS)("files: %s", (alg) => {
  const keys = engine.generate(alg);
  it("round-trips a private key file and the key still signs", () => {
    const text = JSON.stringify(privateKeyFile(alg, keys.publicKey, keys.secretKey));
    const read = readPrivateKey(text, alg);
    expect(read.secretKey).toEqual(keys.secretKey);
    expect(engine.publicKeyOf(alg, read.secretKey)).toEqual(read.declaredPublicKey);
  });
  it("imports a bare hex or Base64 private key", () => {
    expect(readPrivateKey(toHex(keys.secretKey), alg).secretKey).toEqual(keys.secretKey);
    expect(readPrivateKey(toBase64(keys.secretKey), alg).secretKey).toEqual(keys.secretKey);
  });
  it("round-trips public key and signature files", () => {
    expect(parseQryptFile(JSON.stringify(publicKeyFile(alg, keys.publicKey)))).toEqual(publicKeyFile(alg, keys.publicKey));
    const s = signatureFile({ algorithm: alg, payloadMode: "sha256", digest: new Uint8Array(32), publicKey: keys.publicKey, signature: new Uint8Array(ALGORITHMS[alg].signatureBytes) });
    expect(parseQryptFile(JSON.stringify(s))).toEqual(s);
  });
  it("never puts the private key in a public file", () => {
    expect(JSON.stringify(publicKeyFile(alg, keys.publicKey))).not.toContain("secretKey");
  });
  it("rejects wrong, damaged and mismatched files", () => {
    const pub = JSON.stringify(publicKeyFile(alg, keys.publicKey));
    expect(() => readPrivateKey(pub, alg)).toThrow(/does not contain a private key/);
    expect(() => parseQryptFile("{oops")).toThrow(/well-formed/);
    expect(() => parseQryptFile('{"format":"other"}')).toThrow(/format/);
    expect(() => parseQryptFile(pub.replace('"version":1', '"version":2'))).toThrow(/version 1/);
    expect(() => parseQryptFile(pub.replace(alg, "RSA"))).toThrow(/algorithm/);
    const other = ALGORITHM_IDS.find((a) => a !== alg)!;
    expect(() => readPrivateKey(JSON.stringify(privateKeyFile(alg, keys.publicKey, keys.secretKey)), other)).toThrow(/is selected/);
  });
});
