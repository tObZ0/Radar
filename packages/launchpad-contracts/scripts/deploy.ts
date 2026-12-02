import { ethers, network } from "hardhat";

/**
 * Deploys the launchpad core.
 * Mainnet (`--network elysium`) requires an independent audit of this exact code:
 *   AUDIT_REPORT_URL=<link to report>  AUDITED_COMMIT=<git sha the audit covers>  CONFIRM_MAINNET=99901
 *   OWNER=<multisig address that will own the factory + registry>
 * After deploy, set NEXT_PUBLIC_LAUNCH_FACTORY / NEXT_PUBLIC_ASSET_REGISTRY in apps/launchpad.
 */
async function main() {
  const allowed = ["hardhat", "localhost", "elysiumTestnet", "elysium"];
  if (!allowed.includes(network.name)) throw new Error(`Unknown network ${network.name}`);
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployer: set DEPLOYER_PRIVATE_KEY");

  let owner = process.env.OWNER ?? deployer.address;
  if (network.name === "elysium") {
    const { execSync } = await import("node:child_process");
    const head = execSync("git rev-parse HEAD").toString().trim();
    const dirty = execSync("git status --porcelain -- contracts").toString().trim();
    if (!process.env.AUDIT_REPORT_URL) throw new Error("Mainnet deploy blocked: set AUDIT_REPORT_URL to the independent audit report.");
    if (process.env.AUDITED_COMMIT !== head || dirty) throw new Error(`Mainnet deploy blocked: AUDITED_COMMIT must equal HEAD (${head}) with no uncommitted contract changes.`);
    if (process.env.CONFIRM_MAINNET !== "99901") throw new Error("Mainnet deploy blocked: set CONFIRM_MAINNET=99901.");
    if (!process.env.OWNER || process.env.OWNER.toLowerCase() === deployer.address.toLowerCase()) {
      throw new Error("Mainnet deploy blocked: set OWNER to a multisig, not the deployer EOA.");
    }
    const { chainId } = await ethers.provider.getNetwork();
    if (chainId !== 99901n) throw new Error(`RPC reports chain ${chainId}, expected 99901`);
    owner = process.env.OWNER;
  }
  const feeRecipient = process.env.FEE_RECIPIENT ?? deployer.address;
  const registry = await ethers.deployContract("AssetRegistry", [deployer.address]);
  const vesting = await ethers.deployContract("TokenVesting");
  const locker = await ethers.deployContract("LiquidityLocker");
  const factory = await ethers.deployContract("LaunchFactory", [
    deployer.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), feeRecipient,
  ]);
  // Native HYPE is the only quote asset enabled by default; others need verification first.
  await (await registry.setAsset(ethers.ZeroAddress, true, 18, "HYPE")).wait();
  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    await (await registry.transferOwnership(owner)).wait();
    await (await factory.transferOwnership(owner)).wait();
  }
  console.log(JSON.stringify({
    network: network.name,
    owner,
    NEXT_PUBLIC_ASSET_REGISTRY: await registry.getAddress(),
    NEXT_PUBLIC_LAUNCH_FACTORY: await factory.getAddress(),
    vesting: await vesting.getAddress(),
    locker: await locker.getAddress(),
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
