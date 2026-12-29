import { createHash, timingSafeEqual } from "node:crypto";

/** Compares a password with a stored SHA-256. Always false when no hash is set. */
export function matchesHash(password: string | undefined, hash: string | undefined) {
  const want = Buffer.from(hash ?? "", "hex");
  const got = createHash("sha256").update(password ?? "").digest();
  return want.length === got.length && timingSafeEqual(want, got);
}
