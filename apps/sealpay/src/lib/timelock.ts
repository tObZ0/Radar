/**
 * Timed envelopes: the envelope's key is timelock-encrypted to a future round of the
 * drand "quicknet" randomness beacon (a public network run by the League of Entropy,
 * one signed round every 3 seconds). The key can only be decrypted with that round's
 * signature, which doesn't exist until the round's time. Nobody, Sealpay included,
 * can open it early. The sender keeps the plain key on their own device, so they can
 * still take the money back before then.
 *
 * Sealing needs no network: the chain's public key and timing are fixed and built in.
 */
import { Buffer } from "buffer";
import { type ChainClient, type ChainInfo, roundAt, roundTime, timelockDecrypt, timelockEncrypt } from "tlock-js";

type RandomnessBeacon = Awaited<ReturnType<ChainClient["get"]>>;

export const QUICKNET: ChainInfo = {
  public_key:
    "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a",
  period: 3,
  genesis_time: 1692803367,
  hash: "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971",
  groupHash: "f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e",
  schemeID: "bls-unchained-g1-rfc9380",
  metadata: { beaconID: "quicknet" },
};

/** Public relays serving the same beacons; tried in order. Every beacon is verified against the built-in key. */
export const RELAYS = [
  "https://api.drand.sh",
  "https://api2.drand.sh",
  "https://api3.drand.sh",
  "https://drand.cloudflare.com",
];

/** A drand client for one chain, fetching rounds from the relays above. */
export function drandClient(info: ChainInfo = QUICKNET, relays = RELAYS, fetchImpl: typeof fetch = (...a) => fetch(...a)): ChainClient {
  return {
    options: { disableBeaconVerification: false, noCache: false, chainVerificationParams: { chainHash: info.hash, publicKey: info.public_key } },
    chain: () => ({ baseUrl: `${relays[0]}/${info.hash}`, info: async () => info }),
    latest: () => get("latest"),
    get: (round: number) => get(String(round)),
  };
  async function get(path: string): Promise<RandomnessBeacon> {
    let last: unknown;
    for (const r of relays) {
      try {
        const res = await fetchImpl(`${r}/${info.hash}/public/${path}`);
        if (res.ok) return (await res.json()) as RandomnessBeacon;
        last = new Error(`drand relay ${r} answered ${res.status}`);
      } catch (e) { last = e; }
    }
    throw last ?? new Error("No drand relay answered.");
  }
}

export const roundForTime = (ms: number, info: ChainInfo = QUICKNET) => roundAt(ms, info) + 1; // the first round at or after `ms`
export const timeForRound = (round: number, info: ChainInfo = QUICKNET) => roundTime(info, round);

// The armored age file is plain text; strip the armor and carry its base64 in the link.
const ARMOR_HEAD = "-----BEGIN AGE ENCRYPTED FILE-----";
const ARMOR_TAIL = "-----END AGE ENCRYPTED FILE-----";
const toUrl = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (s: string) => s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);

export type Sealed = { round: number; ciphertext: string };

/** Encrypts `secret` so it can only be read once `round` has been published. */
export async function lockUntil(secret: string, round: number, client: ChainClient = drandClient()): Promise<Sealed> {
  const armored = await timelockEncrypt(round, Buffer.from(secret, "utf8"), client);
  const body = armored.replace(ARMOR_HEAD, "").replace(ARMOR_TAIL, "").replace(/\s+/g, "");
  return { round, ciphertext: toUrl(body) };
}

export class TooEarlyError extends Error {}

/** Decrypts a timed envelope's secret. Throws TooEarlyError before its round. */
export async function unlock(s: Sealed, client: ChainClient = drandClient(), now = Date.now()): Promise<string> {
  const info = await client.chain().info();
  if (timeForRound(s.round, info) > now) throw new TooEarlyError("Not yet.");
  const b64 = fromUrl(s.ciphertext);
  const lines = b64.match(/.{1,64}/g) ?? [];
  const armored = `${ARMOR_HEAD}\n${lines.join("\n")}\n${ARMOR_TAIL}\n`;
  const out = await timelockDecrypt(armored, client);
  return out.toString("utf8");
}

// ---------- timed links ----------

export type TimedLink = { sealed: Sealed; n?: number; chain?: string; asset?: string; to?: string; from?: string; note?: string };

/**
 * `/open#t=<ciphertext>&r=<round>&…`. The ciphertext hides "k:<envelope seed>" or
 * "p:<group master seed>"; who it's from, who it's for and the note stay readable.
 */
export function timedLink(origin: string, d: TimedLink): string {
  const p = new URLSearchParams();
  p.set("t", d.sealed.ciphertext);
  p.set("r", String(d.sealed.round));
  if (d.n) p.set("n", String(d.n));
  if (d.chain && d.chain !== "solana") p.set("c", d.chain);
  if (d.asset && d.chain && d.chain !== "solana") p.set("a", d.asset);
  if (d.to) p.set("to", d.to);
  if (d.from) p.set("from", d.from);
  if (d.note) p.set("note", d.note);
  return `${origin.replace(/\/$/, "")}/open#${p.toString()}`;
}

export function parseTimedHash(hash: string): TimedLink | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const ciphertext = p.get("t") ?? "";
  const round = Number(p.get("r"));
  if (!/^[A-Za-z0-9_-]{40,}$/.test(ciphertext) || !Number.isInteger(round) || round < 1) return null;
  const n = p.get("n") ? Number(p.get("n")) : undefined;
  const clip = (v: string | null, k: number) => (v ? v.slice(0, k) : undefined);
  return { sealed: { round, ciphertext }, n, chain: clip(p.get("c"), 10), asset: clip(p.get("a"), 8), to: clip(p.get("to"), 120), from: clip(p.get("from"), 60), note: clip(p.get("note"), 140) };
}

/** After unlocking: the ordinary (untimed) link fragment this timed link stands for. */
export function revealedHash(t: TimedLink, secret: string): string | null {
  const m = /^([kp]):([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(secret);
  if (!m) return null;
  const p = new URLSearchParams();
  if (m[1] === "k") p.set("k", m[2]);
  else { p.set("p", m[2]); p.set("n", String(t.n ?? 0)); }
  if (t.chain) p.set("c", t.chain);
  if (t.asset) p.set("a", t.asset);
  if (t.to) p.set("to", t.to);
  if (t.from) p.set("from", t.from);
  if (t.note) p.set("note", t.note);
  return `#${p.toString()}`;
}
