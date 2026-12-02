import { ethers, network } from "hardhat";

/**
 * Deploys the launchpad core. Testnet / local only — contracts are unaudited.
 * After deploy, set NEXT_PUBLIC_LAUNCH_FACTORY / NEXT_PUBLIC_ASSET_REGISTRY in apps/launchpad.
 */
async function main() {
  if (!["hardhat", "localhost", "elysiumTestnet"].includes(network.name)) {
    throw new Error(`Refusing to deploy to ${network.name}: contracts are unaudited.`);
  }
  const [deployer] = await ethers.getSigners();
  const feeRecipient = process.env.FEE_RECIPIENT ?? deployer.address;
  const registry = await ethers.deployContract("AssetRegistry", [deployer.address]);
  const vesting = await ethers.deployContract("TokenVesting");
  const locker = await ethers.deployContract("LiquidityLocker");
  const factory = await ethers.deployContract("LaunchFactory", [
    deployer.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), feeRecipient,
  ]);
  // Native HYPE is the only quote asset enabled by default; others need verification first.
  await (await registry.setAsset(ethers.ZeroAddress, true, 18, "HYPE")).wait();
  console.log(JSON.stringify({
    network: network.name,
    NEXT_PUBLIC_ASSET_REGISTRY: await registry.getAddress(),
    NEXT_PUBLIC_LAUNCH_FACTORY: await factory.getAddress(),
    vesting: await vesting.getAddress(),
    locker: await locker.getAddress(),
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
