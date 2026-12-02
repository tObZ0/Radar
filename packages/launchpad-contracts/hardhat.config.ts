import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-chai-matchers";
import { subtask } from "hardhat/config";
import { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } from "hardhat/builtin-tasks/task-names";

// Use the npm-distributed solc-js (binaries.soliditylang.org is not reachable from every build environment).
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args: { solcVersion: string }, _hre, runSuper) => {
  if (args.solcVersion !== "0.8.24") return runSuper();
  const compilerPath = require.resolve("solc/soljson.js");
  return { compilerPath, isSolcJs: true, version: "0.8.24", longVersion: "0.8.24+commit.e11b9ed9" };
});

const pk = process.env.DEPLOYER_PRIVATE_KEY;

const config: HardhatUserConfig = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 }, viaIR: true, evmVersion: "cancun" } },
  networks: {
    // FORK=elysium runs the in-process network as a fork of Elysium mainnet (no transactions are broadcast).
    hardhat: process.env.FORK === "elysium"
      ? {
          chainId: 99901,
          forking: { url: process.env.ELYSIUM_RPC ?? "https://rpc.elysium.kinetiq.xyz" },
          chains: { 99901: { hardforkHistory: { cancun: 0 } } },
        }
      : {},
    // Kinetiq Elysium testnet (HYPE gas, settles to HyperEVM testnet 998). Verify before use.
    elysiumTestnet: {
      url: process.env.ELYSIUM_TESTNET_RPC ?? "https://testnet-rpc.elysium.kinetiq.xyz",
      chainId: 99801,
      accounts: pk ? [pk] : [],
    },
    // Kinetiq Elysium mainnet (chain 99901, verified via eth_chainId). deploy.ts gates this behind an audit.
    elysium: {
      url: process.env.ELYSIUM_RPC ?? "https://rpc.elysium.kinetiq.xyz",
      chainId: 99901,
      accounts: pk ? [pk] : [],
    },
  },
};
export default config;
