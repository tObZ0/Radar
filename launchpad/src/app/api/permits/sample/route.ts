import { keccak256, toBytes, toHex } from "viem";
import { permitDomain, permitKeys, quoteBySymbol } from "@/server/config";
import { route } from "@/server/http";
import { hashTerms, permitDigest, signDigest, type LaunchTerms } from "@/lib/permit";

// A real signature over fixed sample terms, for the home page's verification demo. Its permit id is
// never stored, and its creator is the zero address, so it cannot be used to launch anything.
let sample: object | undefined;
export const GET = route(async () => {
  if (!sample) {
    const keys = await permitKeys();
    const okb = quoteBySymbol("OKB")!;
    const terms: LaunchTerms = { creator: "0x0000000000000000000000000000000000000000", kind: 1, name: "Sample Project", symbol: "SAMPLE", metadataHash: keccak256(toBytes("sample")), quote: okb.address, target: BigInt(okb.target), buyTaxBps: 200, sellTaxBps: 300, maxSharesPerWallet: 0, salt: toHex(0, { size: 32 }) };
    const permitId = keccak256(toBytes("sample-permit"));
    const signature = signDigest(permitDigest(permitDomain(), hashTerms(terms), permitId, 0n), keys.secretKey);
    sample = { terms: { ...terms, target: terms.target.toString() }, permitId, expiresAt: 0, signature, publicKey: toHex(keys.publicKey), domain: permitDomain() };
  }
  return sample;
});
