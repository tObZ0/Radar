import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

/** Randomized scenario testing of the sale invariants (seeded, reproducible). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const RUNS = Number(process.env.INVARIANT_RUNS ?? 40);

describe("Invariants (randomized)", function () {
  this.timeout(600_000);

  it(`holds across ${RUNS} random sales`, async () => {
    const signers = await ethers.getSigners();
    const [owner, creator, fees] = signers;
    const users = signers.slice(3, 13);
    const registry = await ethers.deployContract("AssetRegistry", [owner!.address]);
    const vesting = await ethers.deployContract("TokenVesting");
    const locker = await ethers.deployContract("LiquidityLocker");
    const factory = await ethers.deployContract("LaunchFactory", [owner!.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), fees!.address]);
    await registry.setAsset(ethers.ZeroAddress, true, 18, "HYPE");
    const index = await ethers.deployContract("CommunityIndex", [owner!.address]);
    await index.setFactory(await factory.getAddress());
    await factory.setIndex(await index.getAddress(), 100);
    const q6 = await ethers.deployContract("MockERC20D", [6]);
    const q18 = await ethers.deployContract("MockERC20D", [18]);
    for (const q of [q6, q18]) await registry.setAsset(await q.getAddress(), true, Number(await q.decimals()), "Q");
    for (const u of users) for (const q of [q6, q18]) await q.mint(u.address, 10n ** 40n);

    const r = rng(1337);
    const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
    let pooledChecks = 0;

    for (let run = 0; run < RUNS; run++) {
      const quote = pick([null, q6, q18]);
      const qAddr = quote ? await quote.getAddress() : ethers.ZeroAddress;
      const qd = quote ? Number(await quote.decimals()) : 18;
      const td = pick([18, 9, 6, 0]);
      const U = 10n ** BigInt(qd);
      const price = BigInt(Math.floor(1 + r() * 10 ** (2 + Math.floor(r() * 6)))) * U / 10n ** 6n + 1n;
      const hardCap = BigInt(Math.floor(10 + r() * 1000)) * U + BigInt(Math.floor(r() * 1e6));
      const softCap = 1n + (hardCap * BigInt(Math.floor(r() * 90 + 5))) / 100n;
      const minC = U / 100n + 1n;
      const maxC = hardCap / 3n + 1n;
      const feeBps = pick([0, 1, 200, 500]);
      await factory.setConfig(ethers.ZeroAddress, fees!.address, feeBps, 0);
      const now = await time.latest();
      const p = {
        quote: qAddr, price, softCap, hardCap, minContribution: minC, maxContribution: maxC, start: now + 10, end: now + 1000,
        merkleRoot: ethers.ZeroHash, liquidityBps: 5000 + Math.floor(r() * 5001), lpLockDuration: 1, tgeBps: Math.floor(r() * 10001), vestDuration: pick([0, 1, 777, 86400]),
      };
      const supply = (hardCap * 10n ** BigInt(td)) / price * 3n + 10n ** BigInt(td);
      try {
        await factory.connect(creator).createLaunch({ name: "F", symbol: "F", decimals: td, totalSupply: supply }, p,
          { creatorBps: 0, treasuryBps: 0, treasury: creator!.address, community: creator!.address, creatorCliff: 0, creatorVesting: 1 });
      } catch (e) {
        if (String(e).includes("dust")) continue; // not reachable at create; keep defensive
        throw e;
      }
      const l = await factory.launches((await factory.launchCount()) - 1n);
      const sale = await ethers.getContractAt("LaunchSale", l.sale);
      await index.setEligible(l.sale, ethers.parseEther("1000"));
      const token = await ethers.getContractAt("LaunchToken", l.token);
      await time.increaseTo(p.start);

      const paid = new Map<string, bigint>();
      for (let i = 0; i < 12; i++) {
        const u = pick(users);
        const room = hardCap - (await sale.raised());
        const left = maxC - (paid.get(u.address) ?? 0n);
        let amt = BigInt(Math.floor(r() * Number(maxC > 10n ** 15n ? 10n ** 15n : maxC))) + minC;
        if (r() < 0.2) amt = room < left ? room : left; // try to fill exactly
        if (amt < minC || amt > room || amt > left || amt === 0n) continue;
        if ((amt * 10n ** BigInt(td)) / price === 0n) continue;
        if (quote) await quote.connect(u).approve(l.sale, amt);
        await sale.connect(u).contribute(amt, [], { value: quote ? 0n : amt });
        paid.set(u.address, (paid.get(u.address) ?? 0n) + amt);
      }
      const raised = await sale.raised();
      expect([...paid.values()].reduce((a, b) => a + b, 0n)).to.equal(raised);

      await time.increaseTo(p.end + 1);
      const bal = async (a: string) => (quote ? quote.balanceOf(a) : ethers.provider.getBalance(a));

      if (raised >= softCap) {
        const idxBefore = await (await ethers.getContractAt("LaunchToken", l.token)).balanceOf(await index.getAddress());
        await sale.finalize(); // invariant 2: never reverts
        expect((await (await ethers.getContractAt("LaunchToken", l.token)).balanceOf(await index.getAddress())) - idxBefore).to.equal(supply / 100n);
        const owed = [...paid.values()].reduce((a, v) => a + (v * 10n ** BigInt(td)) / price, 0n);
        expect(await token.balanceOf(l.sale)).to.be.gte(owed); // invariant 1
        await time.increase(86401);
        for (const [a, v] of paid) {
          const u = users.find((x) => x.address === a)!;
          const want = (v * 10n ** BigInt(td)) / price;
          if (want > 0n) await sale.connect(u).claim();
          expect(await token.balanceOf(a)).to.equal(want); // invariant 3 (success path)
          await index.connect(u).claimShares([l.sale]);
        }
        const fee = (raised * BigInt(feeBps)) / 10_000n;
        expect((await sale.feeOwed()) + (await sale.creatorProceeds())).to.equal(raised - ((raised - fee) * BigInt(p.liquidityBps)) / 10_000n);
        expect(await token.totalSupply()).to.equal(supply); // invariant 5
        pooledChecks++;
        expect(await index.totalShares()).to.be.gte(0n);
      } else {
        await expect(sale.finalize()).to.be.revertedWith("not ready");
        for (const [a, v] of paid) {
          const u = users.find((x) => x.address === a)!;
          const before = await bal(a);
          const tx = await sale.connect(u).refund();
          const rc = await tx.wait();
          const gas = quote ? 0n : rc!.gasUsed * rc!.gasPrice;
          expect((await bal(a)) - before + gas).to.equal(v); // invariant 3 (refund path)
        }
      }
    }
    expect(pooledChecks).to.be.greaterThan(0);
  });
});
