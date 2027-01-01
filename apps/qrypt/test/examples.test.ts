import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import solc from "solc";
import { describe, expect, it } from "vitest";

const run = async (name: string) => (await promisify(execFile)("node", [fileURLToPath(new URL(`../examples/${name}`, import.meta.url))], { env: { ...process.env } })).stdout;

/** The documentation shows these exact files, so running them tests the documentation. */
describe("documented examples", () => {
  it("ml-dsa.mjs", async () => {
    const out = await run("ml-dsa.mjs");
    expect(out).toMatch(/3309 bytes[\s\S]*valid {4}true[\s\S]*tampered false/);
  });
  it("slh-dsa.mjs", async () => expect(await run("slh-dsa.mjs")).toBe("valid true 7856 bytes\n"));
  it("errors.mjs", async () => expect(await run("errors.mjs")).toBe("false\nINVALID_LENGTH 3309 10\n"));
  it.runIf(process.env.LIVE_RPC === "1")("verify-on-testnet.mjs", async () => expect(await run("verify-on-testnet.mjs")).toBe("accepted by X Layer Testnet: true\n"));
  it("PqGate.sol compiles without warnings", () => {
    const content = readFileSync(new URL("../examples/PqGate.sol", import.meta.url), "utf8");
    const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "a.sol": { content } }, settings: { outputSelection: { "*": { "*": ["abi"] } } } })));
    expect(out.errors ?? []).toEqual([]);
  });
});
