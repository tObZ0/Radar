import { createHash } from "node:crypto";
import { generate, sign, verify } from "xlayer-pqc/slh-dsa";

const { publicKey, secretKey } = generate();

// This SDK's SLH-DSA functions accept exactly 32 bytes, as the X Layer precompile does.
const message = new Uint8Array(createHash("sha256").update("hello X Layer").digest());

// Signing takes seconds. In a browser, run it in a Web Worker.
const signature = sign(secretKey, message);
console.log("valid", verify(publicKey, message, signature), signature.length, "bytes");
