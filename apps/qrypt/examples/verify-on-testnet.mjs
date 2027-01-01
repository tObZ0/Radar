import { createPublicClient, http } from "viem";
import { decodeOutput, encodeVerifyInput, ethCallRequest, generate, sign } from "xlayer-pqc/ml-dsa";

const client = createPublicClient({ transport: http("https://testrpc.xlayer.tech/terigon") });
if ((await client.getChainId()) !== 1952) throw new Error("This is not X Layer Testnet");

const { publicKey, secretKey } = generate();
const message = crypto.getRandomValues(new Uint8Array(32));
const signature = sign(secretKey, message);

// Packed bytes, not ABI encoding. ML-DSA takes key, signature, message.
// SLH-DSA takes key, message, signature.
const input = encodeVerifyInput(publicKey, signature, message);

const { data } = await client.call(ethCallRequest(input));
// An empty result means there is no precompile, not that the signature is bad.
if (!data) throw new Error("The precompile is not active on this network");
console.log("accepted by X Layer Testnet:", decodeOutput(data)); // true
