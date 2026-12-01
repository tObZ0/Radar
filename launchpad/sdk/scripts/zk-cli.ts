/**
 * Test helper used by Foundry FFI: generates real Semaphore v4 commitments and proofs with the
 * official depth-20 artifacts from @zk-kit/semaphore-artifacts. Output is ABI-encoded hex on stdout.
 *   zk-cli commitment <privateKeyHex>
 *   zk-cli prove <privateKeyHex> <leavesCsv> <messageHex> <scopeDec>
 */
import { Identity, Group, generateProof } from "@semaphore-protocol/core";
import { encodeAbiParameters, hexToBytes, type Hex } from "viem";
import { localArtifacts } from "./artifacts.js";
import { PROOF_DEPTH, toSpendProof } from "../src/launch.js";

const [cmd, ...args] = process.argv.slice(2);

async function main() {
  if (cmd === "commitment") {
    const id = new Identity(Buffer.from(hexToBytes(args[0] as Hex)));
    process.stdout.write(encodeAbiParameters([{ type: "uint256" }], [id.commitment]));
    return;
  }
  if (cmd === "prove") {
    const [pk, leavesCsv, message, scope] = args as [string, string, string, string];
    const id = new Identity(Buffer.from(hexToBytes(pk as Hex)));
    const group = new Group(leavesCsv.split(",").filter(Boolean).map((x) => BigInt(x)));
    const raw = await generateProof(id, group, BigInt(message), BigInt(scope), PROOF_DEPTH, localArtifacts());
    const p = toSpendProof(raw);
    process.stdout.write(
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "uint256" }, { type: "uint256[8]" }],
        [p.merkleTreeRoot, p.nullifier, p.points],
      ),
    );
    return;
  }
  throw new Error(`unknown command ${cmd}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
