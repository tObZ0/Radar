import { ethers, network } from "hardhat";

/**
 * Deploys the launchpad core.
 * Mainnet (`--network elysium`) requires an independent audit of this exact code:
 *   AUDIT_REPORT_URL=<link to report>  AUDITED_COMMIT=<git sha the audit covers>  CONFIRM_MAINNET=99901
 *   OWNER=<multisig address that will own the factory + registry>
 * After deploy, set NEXT_PUBLIC_LAUNCH_FACTORY / NEXT_PUBLIC_ASSET_REGISTRY in apps/launchpad.
 */
// Elysium mainnet canonical bridge (Arbitrum-style L2GatewayRouter) and bridged assets.
const GATEWAY_ROUTER = "0x61EbbC3A29f1970aF2Ce862bA9c5364832E14d17";
const BRIDGED: Record<string, { l1: string; l2: string; decimals: number }> = {
  KNTQ: { l1: "0x000000000000780555bD0BCA3791f89f9542c2d6", l2: "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0", decimals: 18 },
  kHYPE: { l1: "0xfD739d4e423301CE9385c1fb8850539D657C296D", l2: "0x248888D396A546A69A188f3Deb476964e581E9d0", decimals: 18 },
  USDC: { l1: "0xb88339CB7199b77E23DB6E890353E22632Ba630f", l2: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", decimals: 6 },
};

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
  if (network.name === "elysium") {
    // Optional: ENABLE_QUOTES=KNTQ,kHYPE,USDC — each is re-verified against the canonical gateway first.
    const wanted = (process.env.ENABLE_QUOTES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const gw = await ethers.getContractAt(["function calculateL2TokenAddress(address) view returns (address)"], GATEWAY_ROUTER);
    for (const sym of wanted) {
      const a = BRIDGED[sym];
      if (!a) throw new Error(`Unknown quote asset ${sym}`);
      const canonical = await gw.calculateL2TokenAddress(a.l1);
      if (canonical.toLowerCase() !== a.l2.toLowerCase()) throw new Error(`${sym}: gateway reports ${canonical}, expected ${a.l2}`);
      const t = await ethers.getContractAt(["function l1Address() view returns (address)", "function decimals() view returns (uint8)"], a.l2);
      if ((await t.l1Address()).toLowerCase() !== a.l1.toLowerCase() || Number(await t.decimals()) !== a.decimals) throw new Error(`${sym}: token metadata mismatch`);
      await (await registry.setAsset(a.l2, true, a.decimals, sym)).wait();
      console.error(`enabled quote asset ${sym} ${a.l2}`);
    }
  }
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
