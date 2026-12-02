/**
 * Full mainnet rehearsal on a local fork of Elysium mainnet (chain 99901).
 * Uses real chain state: the canonical bridge gateway and real bridged KNTQ.
 * Nothing is broadcast. Run: pnpm rehearse:mainnet
 */
import { ethers, network } from "hardhat";
import { time, setBalance, impersonateAccount } from "@nomicfoundation/hardhat-network-helpers";

const GATEWAY = "0x61EbbC3A29f1970aF2Ce862bA9c5364832E14d17";
const KNTQ = { l1: "0x000000000000780555bD0BCA3791f89f9542c2d6", l2: "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0" };
const E = ethers.parseEther;
const ok = (m: string) => console.log("  ✔", m);

async function findHolder(token: string, min: bigint) {
  const t = await ethers.getContractAt("IERC20", token);
  const head = await ethers.provider.getBlockNumber();
  const topic = ethers.id("Transfer(address,address,uint256)");
  for (let to = head; to > head - 2_000_000 && to > 0; to -= 50_000) {
    const logs = await ethers.provider.getLogs({ address: token, topics: [topic], fromBlock: Math.max(0, to - 50_000), toBlock: to }).catch(() => []);
    for (const l of logs.reverse()) {
      const who = ethers.getAddress("0x" + l.topics[2]!.slice(26));
      if ((await ethers.provider.getCode(who)) === "0x" && (await t.balanceOf(who)) >= min) return who;
    }
  }
  throw new Error("no KNTQ holder found");
}

async function main() {
  if (network.config.chainId !== 99901 || !("forking" in network.config)) throw new Error("Run with FORK=elysium");
  console.log(`Forked Elysium mainnet at block ${await ethers.provider.getBlockNumber()}`);
  const [deployer, multisig, creator, alice, bob, fees] = await ethers.getSigners();
  for (const s of [deployer, creator, alice, bob]) await setBalance(s!.address, E("1000"));

  // ---- deploy exactly as scripts/deploy.ts does ----
  const registry = await ethers.deployContract("AssetRegistry", [deployer!.address]);
  const vesting = await ethers.deployContract("TokenVesting");
  const locker = await ethers.deployContract("LiquidityLocker");
  const factory = await ethers.deployContract("LaunchFactory", [deployer!.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), fees!.address]);
  await registry.setAsset(ethers.ZeroAddress, true, 18, "HYPE");
  const gw = await ethers.getContractAt(["function calculateL2TokenAddress(address) view returns (address)"], GATEWAY);
  if ((await gw.calculateL2TokenAddress(KNTQ.l1)).toLowerCase() !== KNTQ.l2.toLowerCase()) throw new Error("gateway mismatch");
  await registry.setAsset(KNTQ.l2, true, 18, "KNTQ");
  await registry.transferOwnership(multisig!.address);
  await factory.transferOwnership(multisig!.address);
  ok("core deployed, KNTQ re-verified against canonical gateway, ownership → multisig");

  const now = await time.latest();
  const alloc = { creatorBps: 1000, treasuryBps: 1000, treasury: creator!.address, community: creator!.address, creatorCliff: 0, creatorVesting: 30 * 86400 };
  const base = { minContribution: E("0.1"), merkleRoot: ethers.ZeroHash, liquidityBps: 6000, lpLockDuration: 180 * 86400, tgeBps: 2500, vestDuration: 30 * 86400, start: now + 600, end: now + 600 + 86400 };

  // ---- HYPE-quoted launch ----
  await factory.connect(creator).createLaunch({ name: "Rehearsal", symbol: "RHS", decimals: 18, totalSupply: E("1000000000") },
    { ...base, quote: ethers.ZeroAddress, price: E("0.0001"), softCap: E("5"), hardCap: E("20"), maxContribution: E("15") }, alloc);
  // ---- KNTQ-quoted launch ----
  await factory.connect(creator).createLaunch({ name: "Rehearsal K", symbol: "RHK", decimals: 18, totalSupply: E("1000000000") },
    { ...base, quote: KNTQ.l2, price: E("0.001"), softCap: E("10"), hardCap: E("100"), maxContribution: E("100") }, alloc);
  const [l0, l1] = await factory.getLaunches(0, 2);
  const s0 = await ethers.getContractAt("LaunchSale", l0!.sale);
  const s1 = await ethers.getContractAt("LaunchSale", l1!.sale);
  ok("two launches created (HYPE pair, KNTQ pair)");

  await time.increaseTo(base.start);
  await s0.connect(alice).contribute(E("12"), [], { value: E("12") });
  await s0.connect(bob).contribute(E("3"), [], { value: E("3") });

  const holder = await findHolder(KNTQ.l2, E("50"));
  await impersonateAccount(holder);
  await setBalance(holder, E("10"));
  const h = await ethers.getSigner(holder);
  const kntq = await ethers.getContractAt("IERC20", KNTQ.l2);
  await kntq.connect(h).approve(l1!.sale, E("50"));
  await s1.connect(h).contribute(E("50"), []);
  ok(`contributions: 15 HYPE, 50 real KNTQ from holder ${holder}`);

  // multisig emergency pause works on the forked chain
  await s0.connect(multisig).setPaused(true);
  await s0.connect(multisig).setPaused(false);
  ok("guardian pause/unpause via multisig");

  await time.increaseTo(base.end + 1);
  await s0.finalize();
  await s1.finalize();
  ok("both sales finalized on forked mainnet");

  await s0.connect(alice).claim();
  await s1.connect(h).claim();
  const rhk = await ethers.getContractAt("IERC20", l1!.token);
  ok(`claims: alice ${ethers.formatEther(await (await ethers.getContractAt("IERC20", l0!.token)).balanceOf(alice!.address))} RHS, holder ${ethers.formatEther(await rhk.balanceOf(holder))} RHK (25% TGE)`);

  const before = await kntq.balanceOf(creator!.address);
  await s1.connect(creator).withdrawProceeds();
  await s1.withdrawFee();
  await s0.connect(creator).withdrawProceeds();
  ok(`creator proceeds: ${ethers.formatEther((await kntq.balanceOf(creator!.address)) - before)} KNTQ; fees: ${ethers.formatEther(await kntq.balanceOf(fees!.address))} KNTQ`);
  ok(`locker holds ${ethers.formatEther(await kntq.balanceOf(await locker.getAddress()))} KNTQ + ${ethers.formatEther(await ethers.provider.getBalance(await locker.getAddress()))} HYPE liquidity legs`);

  // refund path on a third launch that misses soft cap
  const t2 = await time.latest();
  await factory.connect(creator).createLaunch({ name: "Fail", symbol: "FL", decimals: 18, totalSupply: E("1000000000") },
    { ...base, quote: ethers.ZeroAddress, price: E("0.0001"), softCap: E("10"), hardCap: E("20"), maxContribution: E("15"), start: t2 + 60, end: t2 + 3600 }, alloc);
  const s2 = await ethers.getContractAt("LaunchSale", (await factory.launches(2)).sale);
  await time.increaseTo(t2 + 60);
  await s2.connect(bob).contribute(E("1"), [], { value: E("1") });
  await time.increaseTo(t2 + 3601);
  await s2.connect(bob).refund();
  ok("failed sale refunded");

  // staking with real KNTQ
  const pool = await ethers.deployContract("StakingPool", [deployer!.address, KNTQ.l2, KNTQ.l2]);
  await kntq.connect(h).approve(await pool.getAddress(), E("10"));
  await pool.connect(h).stake(E("10"));
  await pool.connect(h).withdraw(E("10"));
  ok("KNTQ staking stake/withdraw");
  console.log("\nREHEARSAL PASSED");
}

main().catch((e) => { console.error(e); process.exit(1); });
