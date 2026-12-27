// Creates the platform's ML-DSA-65 permit key. Run: npm run permit:keygen
import { randomBytes } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
const seed = randomBytes(32);
const { publicKey } = ml_dsa65.keygen(seed);
console.log(`Add this line to .env.local. Keep it secret: anyone who has it can sign permits.\n\nPERMIT_SIGNING_SEED=0x${seed.toString("hex")}\n`);
console.log(`Public key (1,952 bytes) starts with 0x${Buffer.from(publicKey).toString("hex").slice(0, 32)}. The deploy script registers it on-chain.`);
