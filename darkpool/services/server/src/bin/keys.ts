import { deriveKeyPair, fromHex } from "@darkpool/crypto";
import { privateKeyToAccount } from "viem/accounts";
import { env } from "../config";

/** MATCHER_SEED (32 bytes) derives the HPKE key pair; MATCHER_SIGNER_KEY signs batches. Both stay in the matcher process. */
export async function matcherKeys() {
  const seed = fromHex(env.hex32("MATCHER_SEED"));
  const hpke = await deriveKeyPair(seed);
  const signer = privateKeyToAccount(env.hex32("MATCHER_SIGNER_KEY"));
  return { seed, hpke, signer };
}
