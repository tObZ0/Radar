import { concat, encodeAbiParameters, keccak256, type Address, type Hex } from "viem";

/** OpenZeppelin StandardMerkleTree-compatible leaves: keccak256(bytes.concat(keccak256(abi.encode(addr)))). */
export const leaf = (a: Address) => keccak256(keccak256(encodeAbiParameters([{ type: "address" }], [a])));
const hashPair = (a: Hex, b: Hex) => keccak256(BigInt(a) < BigInt(b) ? concat([a, b]) : concat([b, a]));

export function buildTree(addrs: Address[]) {
  const leaves = addrs.map(leaf);
  const layers: Hex[][] = [leaves];
  while (layers[layers.length - 1]!.length > 1) {
    const prev = layers[layers.length - 1]!;
    const next: Hex[] = [];
    for (let i = 0; i < prev.length; i += 2) next.push(i + 1 < prev.length ? hashPair(prev[i]!, prev[i + 1]!) : prev[i]!);
    layers.push(next);
  }
  const root = layers[layers.length - 1]![0] ?? ("0x" + "0".repeat(64)) as Hex;
  const proof = (idx: number) => {
    const out: Hex[] = [];
    for (let l = 0; l < layers.length - 1; l++) {
      const layer = layers[l]!;
      const sib = idx ^ 1;
      if (sib < layer.length) out.push(layer[sib]!);
      idx = Math.floor(idx / 2);
    }
    return out;
  };
  return { root, proofs: Object.fromEntries(addrs.map((a, i) => [a, proof(i)])) };
}
