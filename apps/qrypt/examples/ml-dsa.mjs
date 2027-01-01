import { generate, sign, verify, toHex } from "xlayer-pqc/ml-dsa";

const { publicKey, secretKey } = generate();

// Sign the SHA-256 digest: 32 bytes, whatever the length of the message.
const digest = async (text) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

const message = await digest("Transfer 10 OKB to Alice");
const signature = sign(secretKey, message); // note the order: key first, then message
secretKey.fill(0); // wipe the key when you are done with it

console.log("signature", toHex(signature).slice(0, 20), signature.length, "bytes");
console.log("valid   ", verify(publicKey, message, signature)); // true
console.log("tampered", verify(publicKey, await digest("Transfer 10 OKB to Mallory"), signature)); // false
