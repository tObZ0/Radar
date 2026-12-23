/**
 * LOCAL TESTING ONLY: does what the Rewards page does in the browser. Prints the sealed bytes for
 * registry.setShieldedAddress, for a given address, or for a random well-formed Sapling test address (`--sample`).
 *   tsx src/dev/seal.ts <deskPublicKeyHex> <holder> <zcashAddress | --sample>
 */
import { randomBytes } from "node:crypto";
import { bytesToHex, hexToBytes, sealShieldedAddress } from "@stockpot/abi/shielded";

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values: number[]) {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i]!;
  }
  return chk >>> 0;
}
function sampleSapling() {
  const data: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const b of randomBytes(43)) {
    acc = ((acc << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      data.push((acc >> bits) & 31);
    }
  }
  if (bits) data.push((acc << (5 - bits)) & 31);
  const hrp = "zs";
  const exp = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const mod = polymod([...exp, ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  return `${hrp}1${[...data, ...[0, 1, 2, 3, 4, 5].map((i) => (mod >> (5 * (5 - i))) & 31)].map((d) => CHARSET[d]).join("")}`;
}

const [key, holder, addr] = process.argv.slice(2);
if (!key || !holder || !addr) throw new Error("usage: seal.ts <deskPublicKeyHex> <holder> <address|--sample>");
const address = addr === "--sample" ? sampleSapling() : addr;
const sealed = await sealShieldedAddress(address, hexToBytes(key), holder);
console.log(`${address} ${bytesToHex(sealed)}`);
