import { bytesToHex, sha256d } from "./bytes";

export type Network = "mainnet" | "testnet" | "signet" | "regtest";

interface NetParams {
  hrp: string;
  p2pkh: number;
  p2sh: number;
}

export const NETWORKS: Record<Network, NetParams> = {
  mainnet: { hrp: "bc", p2pkh: 0x00, p2sh: 0x05 },
  testnet: { hrp: "tb", p2pkh: 0x6f, p2sh: 0xc4 },
  signet: { hrp: "tb", p2pkh: 0x6f, p2sh: 0xc4 },
  regtest: { hrp: "bcrt", p2pkh: 0x6f, p2sh: 0xc4 },
};

// ───────────────────────────── bech32 / bech32m (BIP173, BIP350)

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;

function polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= G[i]!;
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (const c of hrp) out.push(c.charCodeAt(0) >> 5);
  out.push(0);
  for (const c of hrp) out.push(c.charCodeAt(0) & 31);
  return out;
}

function convertBits(data: ArrayLike<number>, from: number, to: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const maxv = (1 << to) - 1;
  for (let i = 0; i < data.length; i++) {
    const v = data[i]!;
    if (v < 0 || v >> from) return null;
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) out.push((acc << (to - bits)) & maxv);
  } else if (bits >= from || ((acc << (to - bits)) & maxv)) return null;
  return out;
}

function encodeSegwit(hrp: string, version: number, program: Uint8Array): string {
  const data = [version, ...convertBits(program, 8, 5, true)!];
  const constant = version === 0 ? BECH32_CONST : BECH32M_CONST;
  const values = [...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0];
  const mod = polymod(values) ^ constant;
  const checksum = Array.from({ length: 6 }, (_, i) => (mod >>> (5 * (5 - i))) & 31);
  return hrp + "1" + [...data, ...checksum].map((d) => CHARSET[d]).join("");
}

function decodeSegwit(addr: string, expectedHrp: string): { version: number; program: Uint8Array } | null {
  if (addr.length > 90) return null;
  if (addr !== addr.toLowerCase() && addr !== addr.toUpperCase()) return null;
  const s = addr.toLowerCase();
  const pos = s.lastIndexOf("1");
  if (pos < 1 || pos + 7 > s.length) return null;
  const hrp = s.slice(0, pos);
  if (hrp !== expectedHrp) return null;
  const data: number[] = [];
  for (const c of s.slice(pos + 1)) {
    const d = CHARSET.indexOf(c);
    if (d === -1) return null;
    data.push(d);
  }
  const check = polymod([...hrpExpand(hrp), ...data]);
  const version = data[0]!;
  if (version > 16) return null;
  if ((version === 0 && check !== BECH32_CONST) || (version !== 0 && check !== BECH32M_CONST)) return null;
  const prog = convertBits(data.slice(1, -6), 5, 8, false);
  if (!prog || prog.length < 2 || prog.length > 40) return null;
  if (version === 0 && prog.length !== 20 && prog.length !== 32) return null;
  return { version, program: Uint8Array.from(prog) };
}

// ───────────────────────────── base58check

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58checkEncode(version: number, payload: Uint8Array): string {
  const data = new Uint8Array(payload.length + 1);
  data[0] = version;
  data.set(payload, 1);
  const full = new Uint8Array(data.length + 4);
  full.set(data);
  full.set(sha256d(data).subarray(0, 4), data.length);
  let n = BigInt("0x" + bytesToHex(full));
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of full) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

function base58checkDecode(s: string): { version: number; payload: Uint8Array } | null {
  if (!s || s.length > 64) return null;
  let n = 0n;
  for (const c of s) {
    const d = B58.indexOf(c);
    if (d === -1) return null;
    n = n * 58n + BigInt(d);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const body = n === 0n ? [] : Array.from(Buffer.from(hex, "hex"));
  let zeros = 0;
  for (const c of s) {
    if (c !== "1") break;
    zeros++;
  }
  const full = Uint8Array.from([...new Array(zeros).fill(0), ...body]);
  if (full.length < 5) return null;
  const data = full.subarray(0, full.length - 4);
  const sum = sha256d(data).subarray(0, 4);
  for (let i = 0; i < 4; i++) if (sum[i] !== full[full.length - 4 + i]) return null;
  return { version: data[0]!, payload: data.subarray(1) };
}

// ───────────────────────────── scriptPubKey <-> address

/** Standard address for a scriptPubKey, or null for non-standard/OP_RETURN scripts. */
export function scriptToAddress(script: Uint8Array, network: Network = "mainnet"): string | null {
  const p = NETWORKS[network];
  const n = script.length;
  // P2PKH: OP_DUP OP_HASH160 <20> OP_EQUALVERIFY OP_CHECKSIG
  if (n === 25 && script[0] === 0x76 && script[1] === 0xa9 && script[2] === 0x14 && script[23] === 0x88 && script[24] === 0xac)
    return base58checkEncode(p.p2pkh, script.subarray(3, 23));
  // P2SH: OP_HASH160 <20> OP_EQUAL
  if (n === 23 && script[0] === 0xa9 && script[1] === 0x14 && script[22] === 0x87) return base58checkEncode(p.p2sh, script.subarray(2, 22));
  // Witness programs: OP_n <2..40 bytes>
  if (n >= 4 && n <= 42) {
    const v = script[0]!;
    const version = v === 0 ? 0 : v >= 0x51 && v <= 0x60 ? v - 0x50 : -1;
    if (version >= 0 && script[1] === n - 2) {
      const prog = script.subarray(2);
      if (version === 0 && prog.length !== 20 && prog.length !== 32) return null;
      return encodeSegwit(p.hrp, version, prog);
    }
  }
  return null;
}

/**
 * Stable owner key for a script: its address when standard, otherwise
 * `script:<hex>` (e.g. bare multisig). Rune balances on such scripts are real
 * and must still be attributed somewhere.
 */
export function scriptOwner(script: Uint8Array, network: Network = "mainnet"): string {
  return scriptToAddress(script, network) ?? `script:${bytesToHex(script)}`;
}

export type AddressType = "p2pkh" | "p2sh" | "p2wpkh" | "p2wsh" | "p2tr" | "witness_unknown";

/** Validates an address (checksum, network, program length) and returns its scriptPubKey. */
export function addressToScript(address: string, network: Network = "mainnet"): { script: Uint8Array; type: AddressType } | null {
  const p = NETWORKS[network];
  const a = address.trim();
  if (a.toLowerCase().startsWith(p.hrp + "1")) {
    const d = decodeSegwit(a, p.hrp);
    if (!d) return null;
    const script = new Uint8Array(2 + d.program.length);
    script[0] = d.version === 0 ? 0 : 0x50 + d.version;
    script[1] = d.program.length;
    script.set(d.program, 2);
    const type: AddressType =
      d.version === 0 ? (d.program.length === 20 ? "p2wpkh" : "p2wsh") : d.version === 1 && d.program.length === 32 ? "p2tr" : "witness_unknown";
    return { script, type };
  }
  const d = base58checkDecode(a);
  if (!d || d.payload.length !== 20) return null;
  if (d.version === p.p2pkh) return { script: Uint8Array.from([0x76, 0xa9, 0x14, ...d.payload, 0x88, 0xac]), type: "p2pkh" };
  if (d.version === p.p2sh) return { script: Uint8Array.from([0xa9, 0x14, ...d.payload, 0x87]), type: "p2sh" };
  return null;
}

/** Canonical form: bech32 lowercased, base58 as-is. Null if invalid. */
export function normalizeAddress(address: string, network: Network = "mainnet"): string | null {
  const r = addressToScript(address, network);
  return r ? scriptToAddress(r.script, network) : null;
}
