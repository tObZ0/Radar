/**
 * Adds the Elysium Index to an existing deployment:
 *   - deploys CommunityIndex + a new LaunchFactory that reuses the existing AssetRegistry, TokenVesting, LiquidityLocker
 *   - wires them (indexBps, max hard caps), then hands ownership of both to OWNER
 * Env: OWNER, CONFIRM_MAINNET=99901, UNAUDITED_ACK (or AUDIT_REPORT_URL+AUDITED_COMMIT),
 *      INDEX_BPS (default 100 = 1%), MAX_HARDCAP_HYPE/KNTQ/KHYPE/USDC, DEPLOYER_PRIVATE_KEY (real run only)
 * Dry run: FORK=elysium REHEARSE=1 npx hardhat run scripts/upgrade-index.ts
 */
import { ethers } from "hardhat";
import { time, setBalance, impersonateAccount } from "@nomicfoundation/hardhat-network-helpers";
import deployment from "../deployments/elysium-mainnet.json";

const UNAUDITED_PHRASE = "I accept the risk of deploying unaudited contracts";
const QUOTES: [string, string, number][] = [
  ["HYPE", ethers.ZeroAddress, 18],
  ["KNTQ", "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0", 18],
  ["KHYPE", "0x248888D396A546A69A188f3Deb476964e581E9d0", 18],
  ["USDC", "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65", 6],
];

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployer: set DEPLOYER_PRIVATE_KEY");
  if ((await ethers.provider.getNetwork()).chainId !== 99901n) throw new Error("Elysium mainnet (or FORK=elysium) only");
  const owner = process.env.OWNER;
  if (!owner || owner.toLowerCase() === deployer.address.toLowerCase()) throw new Error("Set OWNER (not the deployer)");
  if (owner.toLowerCase() !== deployment.owner.toLowerCase()) throw new Error(`OWNER must match the existing deployment owner ${deployment.owner}`);
  if (process.env.CONFIRM_MAINNET !== "99901") throw new Error("Set CONFIRM_MAINNET=99901");
  const { execSync } = await import("node:child_process");
  if (execSync("git status --porcelain -- contracts").toString().trim()) throw new Error("Uncommitted contract changes");
  const audited = Boolean(process.env.AUDIT_REPORT_URL);
  if (!audited && process.env.UNAUDITED_ACK !== UNAUDITED_PHRASE) throw new Error(`Set UNAUDITED_ACK="${UNAUDITED_PHRASE}" or provide an audit`);
  const indexBps = Number(process.env.INDEX_BPS ?? 100);

  const c = deployment.contracts;
  for (const a of [c.AssetRegistry, c.TokenVesting, c.LiquidityLocker]) if ((await ethers.provider.getCode(a)) === "0x") throw new Error(`missing ${a}`);

  const index = await ethers.deployContract("CommunityIndex", [deployer.address]);
  await index.waitForDeployment();
  const factory = await ethers.deployContract("LaunchFactory", [deployer.address, c.AssetRegistry, c.TokenVesting, c.LiquidityLocker, deployment.feeRecipient]);
  await factory.waitForDeployment();
  await (await index.setFactory(await factory.getAddress())).wait();
  await (await factory.setIndex(await index.getAddress(), indexBps)).wait();
  for (const [sym, addr, dec] of QUOTES) {
    const v = process.env[`MAX_HARDCAP_${sym}`];
    if (!v && !audited) throw new Error(`Guarded launch: set MAX_HARDCAP_${sym}`);
    if (v) await (await factory.setMaxHardCap(addr, ethers.parseUnits(v, dec))).wait();
  }
  await (await index.transferOwnership(owner)).wait();
  await (await factory.transferOwnership(owner)).wait();

  const out = {
    mode: audited ? "audited" : "GUARDED-UNAUDITED",
    owner,
    NEXT_PUBLIC_LAUNCH_FACTORY: await factory.getAddress(),
    NEXT_PUBLIC_COMMUNITY_INDEX: await index.getAddress(),
    saleImplementation: await factory.saleImplementation(),
    indexBps: Number(await factory.indexBps()),
  };
  console.log(JSON.stringify(out, null, 2));

  if (process.env.REHEARSE === "1") await rehearse(factory, index, owner);
}

async function rehearse(factory: any, index: any, owner: string) {
  const [, creator, alice, bob] = await ethers.getSigners();
  for (const s of [creator, alice, bob]) await setBalance(s!.address, ethers.parseEther("100"));
  await impersonateAccount(owner);
  await setBalance(owner, ethers.parseEther("1"));
  const ownerSigner = await ethers.getSigner(owner);
  const now = await time.latest();
  const p = { quote: ethers.ZeroAddress, price: ethers.parseEther("0.0001"), softCap: ethers.parseEther("1"), hardCap: ethers.parseEther("10"), minContribution: ethers.parseEther("0.1"), maxContribution: ethers.parseEther("10"), start: now + 60, end: now + 3600, merkleRoot: ethers.ZeroHash, liquidityBps: 6000, lpLockDuration: 86400, tgeBps: 10000, vestDuration: 0 };
  const alloc = { creatorBps: 1000, treasuryBps: 1000, treasury: creator!.address, community: creator!.address, creatorCliff: 0, creatorVesting: 86400 };
  await factory.connect(creator).createLaunch({ name: "Index Rehearsal", symbol: "IDXR", decimals: 18, totalSupply: ethers.parseEther("1000000") }, p, alloc);
  const l = await factory.launches(0);
  await index.connect(ownerSigner).setEligible(l.sale, ethers.parseEther("1000"));
  const sale = await ethers.getContractAt("LaunchSale", l.sale);
  const token = await ethers.getContractAt("LaunchToken", l.token);
  await time.increaseTo(p.start);
  await sale.connect(alice).contribute(ethers.parseEther("3"), [], { value: ethers.parseEther("3") });
  await sale.connect(bob).contribute(ethers.parseEther("1"), [], { value: ethers.parseEther("1") });
  await time.increaseTo(p.end + 1);
  await sale.finalize();
  await index.connect(alice).claimShares([l.sale]);
  const before = await token.balanceOf(alice!.address);
  await index.connect(alice).redeem(await index.sharesOf(alice!.address), [l.token]);
  const got = (await token.balanceOf(alice!.address)) - before;
  if (got !== ethers.parseEther("7500")) throw new Error(`unexpected redeem ${got}`);
  console.log(`  ✔ rehearsal: 1% slice indexed, alice claimed 750 shares and redeemed ${ethers.formatEther(got)} IDXR`);
}

main().catch((e) => { console.error(e); process.exit(1); });
