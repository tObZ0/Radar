/**
 * Server-side key provisioning. Generates the matcher keys and a relayer wallet, writes the SECRETS straight
 * into env files (mode 600) and prints only PUBLIC values. Refuses to overwrite existing files.
 * Usage: node --import tsx src/bin/provision.ts <envDir>
 */
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deriveKeyPair, randomBytes, toHex } from "@darkpool/crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const dir = process.argv[2];
if (!dir) throw new Error("usage: provision.ts <envDir>");
const matcherFile = join(dir, "matcher.env");
const relayerFile = join(dir, "relayer.env");
if (existsSync(matcherFile) || existsSync(relayerFile)) {
  console.error("matcher.env or relayer.env already exists; not overwriting keys.");
  process.exit(1);
}
const seed = randomBytes(32);
const hpke = await deriveKeyPair(seed);
const matcherKey = generatePrivateKey();
const relayerKey = generatePrivateKey();
writeFileSync(matcherFile, [
  `MATCHER_SEED=${toHex(seed)}`, `MATCHER_SIGNER_KEY=${matcherKey}`,
  "MAX_ORDER_LIFETIME_SEC=2592000", "MAX_OPEN_PER_MAKER=50", "MIN_ORDER_BASE=10000000000000000", "MIN_ORDER_QUOTE=500000", "",
].join("\n"), { mode: 0o600 });
writeFileSync(relayerFile, `RELAYER_PRIVATE_KEY=${relayerKey}\n`, { mode: 0o600 });
console.log(JSON.stringify({
  MATCHER_SIGNER: privateKeyToAccount(matcherKey).address,
  MATCHER_ENC_KEY: toHex(hpke.publicKey),
  RELAYER_ADDRESS: privateKeyToAccount(relayerKey).address,
}, null, 2));
