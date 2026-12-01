import { concat, size, slice, type Hex } from "viem";
import { assertValidPrivateKey, parseMetaAddress, type ViewingKeys } from "@shade/stealth";

/*
 * Watch-only export: lets a second device or an accountant FIND payments (and read encrypted
 * history) without being able to SPEND them.  Format: "shadeview1:" + viewingPrivateKey(32) +
 * spendingPublicKey(33), hex.
 */
const PREFIX = "shadeview1:";

export function encodeViewingKey(keys: ViewingKeys): string {
  return PREFIX + concat([keys.viewingPrivateKey, keys.spendingPublicKey]).slice(2);
}

export function decodeViewingKey(text: string): ViewingKeys {
  const t = text.trim();
  if (!t.startsWith(PREFIX)) throw new Error("Not a SHADE viewing key");
  const hex = `0x${t.slice(PREFIX.length)}` as Hex;
  if (!/^0x[0-9a-fA-F]+$/.test(hex) || size(hex) !== 65) throw new Error("Viewing key is corrupted");
  const viewingPrivateKey = slice(hex, 0, 32);
  assertValidPrivateKey(viewingPrivateKey, "viewing key");
  const { spendingPublicKey } = parseMetaAddress(slice(hex, 32)); // validates the point
  return { viewingPrivateKey, spendingPublicKey };
}
