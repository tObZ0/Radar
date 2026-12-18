import { sha256d } from "./bytes";

// ── Base58Check ────────────────────────────────────────────────────────────
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58check(version: number, payload: Uint8Array): string {
  const data = new Uint8Array(1 + payload.length + 4);
  data[0] = version;
  data.set(payload, 1);
  data.set(sha256d(data.subarray(0, 1 + payload.length)).subarray(0, 4), 1 + payload.length);
  let n = 0n;
  for (const b of data) n = (n << 8n) | BigInt(b);
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of data) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

// ── Bech32 / Bech32m (BIP-173 / BIP-350) ───────────────────────────────────
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i]!;
  }
  return chk >>> 0;
}

const hrpExpand = (hrp: string) => [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];

function convertBits(data: Uint8Array, from: number, to: number, pad: boolean): number[] {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (const value of data) {
    acc = (acc << from) | value;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (pad && bits > 0) out.push((acc << (to - bits)) & maxv);
  return out;
}

export function segwitAddress(hrp: string, version: number, program: Uint8Array): string {
  const data = [version, ...convertBits(program, 8, 5, true)];
  const constant = version === 0 ? 1 : 0x2bc830a3;
  const mod = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ constant;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >>> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...checksum].map((d) => CHARSET[d]).join("");
}

/** Validate a bech32/bech32m segwit address and return its witness version, or null. */
export function decodeSegwit(addr: string): { hrp: string; version: number; program: Uint8Array } | null {
  const a = addr.toLowerCase();
  if (addr !== a && addr !== addr.toUpperCase()) return null;
  const pos = a.lastIndexOf("1");
  if (pos < 1 || pos + 7 > a.length || a.length > 90) return null;
  const hrp = a.slice(0, pos);
  const data: number[] = [];
  for (const c of a.slice(pos + 1)) {
    const d = CHARSET.indexOf(c);
    if (d < 0) return null;
    data.push(d);
  }
  const check = polymod([...hrpExpand(hrp), ...data]);
  const version = data[0]!;
  if (check !== (version === 0 ? 1 : 0x2bc830a3)) return null;
  const prog = convertBits(Uint8Array.from(data.slice(1, -6)), 5, 8, false);
  if (prog.length < 2 || prog.length > 40) return null;
  return { hrp, version, program: Uint8Array.from(prog) };
}

export type Network = "mainnet" | "testnet" | "signet" | "regtest";
const PARAMS: Record<Network, { hrp: string; p2pkh: number; p2sh: number }> = {
  mainnet: { hrp: "bc", p2pkh: 0x00, p2sh: 0x05 },
  testnet: { hrp: "tb", p2pkh: 0x6f, p2sh: 0xc4 },
  signet: { hrp: "tb", p2pkh: 0x6f, p2sh: 0xc4 },
  regtest: { hrp: "bcrt", p2pkh: 0x6f, p2sh: 0xc4 },
};

export type ScriptType = "p2pkh" | "p2sh" | "p2wpkh" | "p2wsh" | "p2tr" | "op_return" | "p2pk" | "multisig" | "unknown";

/** Classify a scriptPubKey and derive its address when it has a standard one. */
export function scriptToAddress(script: Uint8Array, network: Network = "mainnet"): { type: ScriptType; address: string | null } {
  const p = PARAMS[network];
  const s = script;
  if (s.length === 25 && s[0] === 0x76 && s[1] === 0xa9 && s[2] === 0x14 && s[23] === 0x88 && s[24] === 0xac)
    return { type: "p2pkh", address: base58check(p.p2pkh, s.subarray(3, 23)) };
  if (s.length === 23 && s[0] === 0xa9 && s[1] === 0x14 && s[22] === 0x87) return { type: "p2sh", address: base58check(p.p2sh, s.subarray(2, 22)) };
  if (s.length === 22 && s[0] === 0x00 && s[1] === 0x14) return { type: "p2wpkh", address: segwitAddress(p.hrp, 0, s.subarray(2)) };
  if (s.length === 34 && s[0] === 0x00 && s[1] === 0x20) return { type: "p2wsh", address: segwitAddress(p.hrp, 0, s.subarray(2)) };
  if (s.length === 34 && s[0] === 0x51 && s[1] === 0x20) return { type: "p2tr", address: segwitAddress(p.hrp, 1, s.subarray(2)) };
  if (s.length > 0 && s[0] === 0x6a) return { type: "op_return", address: null };
  if ((s.length === 35 || s.length === 67) && s[s.length - 1] === 0xac) return { type: "p2pk", address: null };
  if (s.length > 0 && s[s.length - 1] === 0xae) return { type: "multisig", address: null };
  return { type: "unknown", address: null };
}

/** Loose syntactic check for a Bitcoin mainnet/testnet address (used for input validation). */
export function isBitcoinAddress(a: string): boolean {
  if (/^(bc1|tb1|bcrt1)/i.test(a)) return decodeSegwit(a) !== null;
  return /^[123mn][1-9A-HJ-NP-Za-km-z]{25,39}$/.test(a);
}
