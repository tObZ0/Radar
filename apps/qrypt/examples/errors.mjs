import { generate, MlDsaError, verify } from "xlayer-pqc/ml-dsa";

const { publicKey } = generate();
const message = new Uint8Array(32);

// Right size, wrong content: a verdict, not an exception.
console.log(verify(publicKey, message, new Uint8Array(3309))); // false

// Wrong size: an exception, because nothing could be checked.
try {
  verify(publicKey, message, new Uint8Array(10));
} catch (error) {
  if (!(error instanceof MlDsaError)) throw error;
  console.log(error.code, error.expected, error.actual); // INVALID_LENGTH 3309 10
}
