// Hardhat is used as the Solidity build system only. The local chain and tests run on anvil.
import { fileURLToPath } from "node:url";
import { defineConfig } from "hardhat/config";

// Compiler from npm, so builds need no separate download.
const solc = fileURLToPath(new URL("./node_modules/solc/soljson.js", import.meta.url));

export default defineConfig({
  solidity: {
    compilers: [{ version: "0.8.30", path: solc, settings: { viaIR: true, evmVersion: "cancun", optimizer: { enabled: true, runs: 500 } } }],
    overrides: {
      // Hand-laid-out memory and stack: the Yul optimizer hoists constants until the stack overflows,
      // so only the assembly-level passes run on this file.
      "contracts/pq/MLDSA65Verifier.sol": { version: "0.8.30", path: solc, settings: { viaIR: false, evmVersion: "cancun", optimizer: { enabled: true, runs: 1_000_000, details: { yul: false } } } },
    },
  },
  paths: { sources: "./contracts", artifacts: "./.hardhat/artifacts", cache: "./.hardhat/cache" },
});
