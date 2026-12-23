/**
 * Creates the payout desk's encryption key pair for shielded-address registration.
 *   - Public key: put it on-chain with registry.setEncryptionKey(<publicKeyHex>). Holders' browsers encrypt to it.
 *   - Private key: keep it only in the desk's environment as DESK_PRIVATE_KEYS="<version>:<base64>".
 * This key only decrypts registered Zcash addresses. It cannot move ETH or ZEC.
 */
import { generateDeskKeyPair } from "@stockpot/abi/shielded";

const { publicKeyHex, privateKeyPkcs8Base64 } = await generateDeskKeyPair();
console.log(`DESK_ENCRYPTION_KEY=${publicKeyHex}`);
console.log(`# keep secret; the version is the registry's keyVersion after setEncryptionKey (1 for the first key)`);
console.log(`DESK_PRIVATE_KEYS=1:${privateKeyPkcs8Base64}`);
