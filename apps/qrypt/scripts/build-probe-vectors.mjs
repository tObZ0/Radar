// Writes the public known-answer signatures used to check whether a network's precompiles work.
// The keys come from fixed, published seeds: they are test data and must never protect anything.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import * as ml from "xlayer-pqc/ml-dsa";
import * as slh from "xlayer-pqc/slh-dsa";

const payload = new Uint8Array(createHash("sha256").update("QRYPT precompile probe").digest());
const vector = (sdk, seedLen) => {
  const { publicKey, secretKey } = sdk.keygenFromSeed(new Uint8Array(seedLen).fill(0x51));
  return { publicKey: sdk.toHex(publicKey), payload: sdk.toHex(payload), signature: sdk.toHex(sdk.signDeterministic(secretKey, payload)) };
};
writeFileSync(
  new URL("../src/lib/xlayer/probe-vectors.json", import.meta.url),
  JSON.stringify({ "ML-DSA-65": vector(ml, ml.SEED_LEN), "SLH-DSA-SHA2-128s": vector(slh, slh.SEED_LEN) }, null, 2) + "\n",
);
