/**
 * Generates matcher key material. Prints the PUBLIC values to register on-chain and writes nothing to disk.
 * Store MATCHER_SEED / MATCHER_SIGNER_KEY in your secret manager (or, in S2, generate them inside the enclave).
 */
import { deriveKeyPair, randomBytes, toHex } from "@darkpool/crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const seed = randomBytes(32);
const hpke = await deriveKeyPair(seed);
const signerKey = generatePrivateKey();
console.log(JSON.stringify({
  secret: { MATCHER_SEED: toHex(seed), MATCHER_SIGNER_KEY: signerKey },
  public: { MATCHER_SIGNER: privateKeyToAccount(signerKey).address, MATCHER_ENC_KEY: toHex(hpke.publicKey) },
}, null, 2));
