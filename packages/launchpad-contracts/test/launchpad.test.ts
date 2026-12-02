import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const E = (n: string | number) => ethers.parseEther(String(n));
const NATIVE = ethers.ZeroAddress;
const DAY = 86400;

async function setup() {
  const [owner, creator, alice, bob, treasury, community, fees] = await ethers.getSigners();
  const registry = await ethers.deployContract("AssetRegistry", [owner.address]);
  const vesting = await ethers.deployContract("TokenVesting");
  const locker = await ethers.deployContract("LiquidityLocker");
  const factory = await ethers.deployContract("LaunchFactory", [
    owner.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), fees.address,
  ]);
  await registry.setAsset(NATIVE, true, 18, "HYPE");
  const usd = await ethers.deployContract("MockERC20", ["Test USD", "tUSD"]);
  return { owner, creator, alice, bob, treasury, community, fees, registry, vesting, locker, factory, usd };
}

async function params(quote: string, over: Record<string, unknown> = {}) {
  const now = await time.latest();
  return {
    quote, price: E("0.01"), softCap: E(10), hardCap: E(100), minContribution: E(1), maxContribution: E(60),
    start: now + 60, end: now + 60 + 3 * DAY, merkleRoot: ethers.ZeroHash, liquidityBps: 6000,
    lpLockDuration: 180 * DAY, tgeBps: 2500, vestDuration: 30 * DAY, ...over,
  };
}

async function create(ctx: Awaited<ReturnType<typeof setup>>, p: Awaited<ReturnType<typeof params>>) {
  const alloc = { creatorBps: 1000, treasuryBps: 1000, treasury: ctx.treasury.address, community: ctx.community.address, creatorCliff: 30 * DAY, creatorVesting: 180 * DAY };
  const tx = await ctx.factory.connect(ctx.creator).createLaunch({ name: "Aurora", symbol: "AUR", decimals: 18, totalSupply: E(1_000_000) }, p, alloc);
  await tx.wait();
  const l = await ctx.factory.launches(0);
  return { token: await ethers.getContractAt("LaunchToken", l.token), sale: await ethers.getContractAt("LaunchSale", l.sale) };
}

describe("Elysium Launchpad", () => {
  it("distributes supply on creation", async () => {
    const ctx = await setup();
    const { token, sale } = await create(ctx, await params(NATIVE));
    // hardCap 100 / price 0.01 = 10,000 sale tokens + 60% LP reserve = 6,000
    expect(await token.balanceOf(await sale.getAddress())).to.equal(E(16_000));
    expect(await token.balanceOf(ctx.treasury.address)).to.equal(E(100_000));
    expect(await token.balanceOf(await ctx.vesting.getAddress())).to.equal(E(100_000));
    expect(await token.balanceOf(ctx.community.address)).to.equal(E(1_000_000 - 16_000 - 200_000));
    expect(await token.totalSupply()).to.equal(E(1_000_000));
  });

  it("rejects quote assets not in the registry", async () => {
    const ctx = await setup();
    await expect(create(ctx, await params(await ctx.usd.getAddress()))).to.be.revertedWith("quote asset not enabled");
  });

  it("runs a successful native sale: contribute, finalize, lock liquidity, vest claims", async () => {
    const ctx = await setup();
    const p = await params(NATIVE);
    const { token, sale } = await create(ctx, p);
    await expect(sale.connect(ctx.alice).contribute(E(5), [], { value: E(5) })).to.be.revertedWith("window");
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(30), [], { value: E(30) });
    await sale.connect(ctx.bob).contribute(E(20), [], { value: E(20) });
    await expect(sale.connect(ctx.bob).contribute(E(50), [], { value: E(50) })).to.be.revertedWith("max");
    await expect(sale.finalize()).to.be.revertedWith("not ready");
    await time.increaseTo(p.end + 1);

    await sale.finalize();
    // raised 50, fee 2% = 1, net 49, LP 60% = 29.4 locked, creator 19.6 (pull-based)
    expect(await sale.creatorProceeds()).to.equal(E("19.6"));
    await expect(sale.connect(ctx.alice).withdrawProceeds()).to.be.revertedWith("auth");
    await expect(sale.connect(ctx.creator).withdrawProceeds()).to.changeEtherBalance(ctx.creator, E("19.6"));
    await expect(sale.withdrawFee()).to.changeEtherBalance(ctx.fees, E(1));
    expect(await ethers.provider.getBalance(await ctx.locker.getAddress())).to.equal(E("29.4"));
    // sale keeps only buyer tokens (5,000); rest burned
    expect(await token.balanceOf(await sale.getAddress())).to.equal(E(5_000));

    // TGE 25% of alice's 3,000
    expect(await sale.claimable(ctx.alice.address)).to.be.closeTo(E(750), E("0.01")); // TGE + a few seconds of vesting
    await sale.connect(ctx.alice).claim();
    await time.increase(30 * DAY);
    await sale.connect(ctx.alice).claim();
    expect(await token.balanceOf(ctx.alice.address)).to.equal(E(3_000));
    await expect(sale.connect(ctx.alice).claim()).to.be.revertedWith("nothing");
  });

  it("refunds when the soft cap is missed", async () => {
    const ctx = await setup();
    const p = await params(NATIVE);
    const { sale } = await create(ctx, p);
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(5), [], { value: E(5) });
    await time.increaseTo(p.end + 1);
    await expect(sale.finalize()).to.be.revertedWith("not ready");
    expect(await sale.status()).to.equal(4);
    await expect(sale.connect(ctx.alice).refund()).to.changeEtherBalance(ctx.alice, E(5));
  });

  it("supports ERC20 quote assets and creator cancellation with refunds", async () => {
    const ctx = await setup();
    const usd = await ctx.usd.getAddress();
    await ctx.registry.setAsset(usd, true, 18, "tUSD");
    const p = await params(usd);
    const { sale } = await create(ctx, p);
    await ctx.usd.mint(ctx.alice.address, E(100));
    await ctx.usd.connect(ctx.alice).approve(await sale.getAddress(), E(100));
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(40), []);
    await sale.connect(ctx.creator).cancel();
    await sale.connect(ctx.alice).refund();
    expect(await ctx.usd.balanceOf(ctx.alice.address)).to.equal(E(100));
  });

  it("enforces private-sale whitelist via merkle proof", async () => {
    const ctx = await setup();
    const leaf = (a: string) => ethers.keccak256(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address"], [a])));
    const [la, lb] = [leaf(ctx.alice.address), leaf(ctx.bob.address)];
    const root = ethers.keccak256(ethers.concat(BigInt(la) < BigInt(lb) ? [la, lb] : [lb, la]));
    const p = await params(NATIVE, { merkleRoot: root });
    const { sale } = await create(ctx, p);
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(2), [lb], { value: E(2) });
    await expect(sale.connect(ctx.treasury).contribute(E(2), [lb], { value: E(2) })).to.be.revertedWith("not whitelisted");
  });

  it("guardian can pause a sale and the factory", async () => {
    const ctx = await setup();
    const p = await params(NATIVE);
    const { sale } = await create(ctx, p);
    await expect(sale.connect(ctx.alice).setPaused(true)).to.be.revertedWith("guardian");
    await sale.setPaused(true);
    await time.increaseTo(p.start);
    await expect(sale.connect(ctx.alice).contribute(E(2), [], { value: E(2) })).to.be.revertedWith("closed");
    await ctx.factory.pause();
    await expect(create(ctx, await params(NATIVE))).to.be.revertedWithCustomError(ctx.factory, "EnforcedPause");
  });

  it("staking pool accrues rewards from an on-chain rate", async () => {
    const ctx = await setup();
    const stk = await ethers.deployContract("MockERC20", ["Stake", "STK"]);
    const pool = await ethers.deployContract("StakingPool", [ctx.owner.address, await stk.getAddress(), await ctx.usd.getAddress()]);
    await ctx.usd.mint(ctx.owner.address, E(3000));
    await ctx.usd.approve(await pool.getAddress(), E(3000));
    await stk.mint(ctx.alice.address, E(10));
    await stk.connect(ctx.alice).approve(await pool.getAddress(), E(10));
    await pool.connect(ctx.alice).stake(E(10));
    await pool.notifyRewardAmount(E(3000));
    await time.increase(30 * DAY);
    await pool.connect(ctx.alice).getReward();
    expect(await ctx.usd.balanceOf(ctx.alice.address)).to.be.closeTo(E(3000), E("0.01"));
    await pool.connect(ctx.alice).withdraw(E(10));
    expect(await stk.balanceOf(ctx.alice.address)).to.equal(E(10));
  });

  describe("hardening", () => {
    async function withRouter() {
      const ctx = await setup();
      const f = await ethers.deployContract("MockV2Factory");
      const weth = await ethers.deployContract("MockWETH");
      const router = await ethers.deployContract("MockV2Router", [await f.getAddress(), await weth.getAddress()]);
      await f.setRouter(await router.getAddress());
      await ctx.factory.setConfig(await router.getAddress(), ctx.fees.address, 200, 0);
      return { ...ctx, dexFactory: f, weth, router };
    }

    it("seeds a fresh DEX pool and locks the LP tokens", async () => {
      const ctx = await withRouter();
      const p = await params(NATIVE);
      const { token, sale } = await create(ctx, p);
      await time.increaseTo(p.start);
      await sale.connect(ctx.alice).contribute(E(50), [], { value: E(50) });
      await time.increaseTo(p.end + 1);
      await sale.finalize();
      expect(await sale.liquidityPooled()).to.equal(true);
      const pair = await ctx.dexFactory.getPair(await token.getAddress(), await ctx.weth.getAddress());
      expect(await ctx.weth.balanceOf(pair)).to.equal(E("29.4"));
      const lp = await ethers.getContractAt("MockPair", pair);
      expect(await lp.balanceOf(await ctx.locker.getAddress())).to.be.greaterThan(0n);
      expect(await token.balanceOf(await sale.getAddress())).to.equal(E(5_000));
    });

    it("falls back to locking both legs if the pair was pre-seeded", async () => {
      const ctx = await withRouter();
      const p = await params(NATIVE);
      const { token, sale } = await create(ctx, p);
      // treasury pre-creates the pair and donates tokens to skew the listing price
      await ctx.dexFactory.createPair(await token.getAddress(), await ctx.weth.getAddress());
      const pair = await ctx.dexFactory.getPair(await token.getAddress(), await ctx.weth.getAddress());
      await token.connect(ctx.treasury).transfer(pair, E(1));
      await time.increaseTo(p.start);
      await sale.connect(ctx.alice).contribute(E(50), [], { value: E(50) });
      await time.increaseTo(p.end + 1);
      await expect(sale.finalize()).to.emit(sale, "LiquidityFallback");
      expect(await sale.liquidityPooled()).to.equal(false);
      expect(await ethers.provider.getBalance(await ctx.locker.getAddress())).to.equal(E("29.4"));
    });

    it("falls back if the router reverts, so finalize can never be blocked", async () => {
      const ctx = await withRouter();
      await ctx.router.setBroken(true);
      const p = await params(NATIVE);
      const { sale } = await create(ctx, p);
      await time.increaseTo(p.start);
      await sale.connect(ctx.alice).contribute(E(50), [], { value: E(50) });
      await time.increaseTo(p.end + 1);
      await expect(sale.finalize()).to.emit(sale, "LiquidityFallback");
      expect(await sale.finalized()).to.equal(true);
    });

    it("rejects fee-on-transfer quote tokens", async () => {
      const ctx = await setup();
      const fee = await ethers.deployContract("MockFeeToken");
      await ctx.registry.setAsset(await fee.getAddress(), true, 18, "FEE");
      const p = await params(await fee.getAddress());
      const { sale } = await create(ctx, p);
      await fee.mint(ctx.alice.address, E(100));
      await fee.connect(ctx.alice).approve(await sale.getAddress(), E(100));
      await time.increaseTo(p.start);
      await expect(sale.connect(ctx.alice).contribute(E(10), [])).to.be.revertedWith("fee-on-transfer");
    });

    it("finalizes even when the creator cannot receive native currency", async () => {
      const ctx = await setup();
      const bad = await ethers.deployContract("RejectingCreator");
      const p = await params(NATIVE);
      const alloc = { creatorBps: 0, treasuryBps: 0, treasury: ctx.treasury.address, community: ctx.community.address, creatorCliff: 0, creatorVesting: 1 };
      const data = ctx.factory.interface.encodeFunctionData("createLaunch", [{ name: "X", symbol: "X", decimals: 18, totalSupply: E(1_000_000) }, p, alloc]);
      await bad.create(await ctx.factory.getAddress(), data);
      const sale = await ethers.getContractAt("LaunchSale", (await ctx.factory.launches(0)).sale);
      await time.increaseTo(p.start);
      await sale.connect(ctx.alice).contribute(E(50), [], { value: E(50) });
      await time.increaseTo(p.end + 1);
      await sale.finalize();
      await sale.connect(ctx.alice).claim(); // buyers are never blocked by the creator
      expect(await sale.creatorProceeds()).to.equal(E("19.6"));
    });

    it("never runs short of tokens at hard cap across awkward prices and 0% fee", async () => {
      const ctx = await setup();
      await ctx.factory.setConfig(ethers.ZeroAddress, ctx.fees.address, 0, 0);
      for (const [price, hard, liq] of [["0.0000003", "7.777777777777777777", 9999], ["3.000000000000000001", "100.000000000000000007", 5001], ["0.123456789", "33.333333333333333333", 10000]] as const) {
        const now = await time.latest();
        const p = { ...(await params(NATIVE)), price: E(price), hardCap: E(hard), softCap: 1n, minContribution: 1n, maxContribution: E(hard), liquidityBps: liq, start: now + 60, end: now + 3600 };
        const alloc = { creatorBps: 0, treasuryBps: 0, treasury: ctx.treasury.address, community: ctx.community.address, creatorCliff: 0, creatorVesting: 1 };
        await ctx.factory.connect(ctx.creator).createLaunch({ name: "R", symbol: "R", decimals: 18, totalSupply: 10n ** 40n }, p, alloc);
        const sale = await ethers.getContractAt("LaunchSale", (await ctx.factory.launches((await ctx.factory.launchCount()) - 1n)).sale);
        await time.increaseTo(p.start);
        await sale.connect(ctx.alice).contribute(p.hardCap, [], { value: p.hardCap });
        await sale.finalize();
        await sale.connect(ctx.alice).claim();
      }
    });

    it("rejects dust contributions and locks the implementation", async () => {
      const ctx = await setup();
      const p = await params(NATIVE, { minContribution: 0n, price: E(1000) });
      const { sale } = await create(ctx, p);
      await time.increaseTo(p.start);
      await expect(sale.connect(ctx.alice).contribute(1n, [], { value: 1n })).to.be.revertedWith("dust");
      const impl = await ethers.getContractAt("LaunchSale", await ctx.factory.saleImplementation());
      await expect(impl.initialize(ethers.ZeroAddress, ethers.ZeroAddress, p, 0, ethers.ZeroAddress, ethers.ZeroAddress, ethers.ZeroAddress)).to.be.revertedWith("init");
    });
  });

  it("enforces the per-asset hard-cap ceiling for guarded launches", async () => {
    const ctx = await setup();
    await expect(ctx.factory.connect(ctx.alice).setMaxHardCap(NATIVE, E(50))).to.be.revertedWithCustomError(ctx.factory, "OwnableUnauthorizedAccount");
    await ctx.factory.setMaxHardCap(NATIVE, E(50));
    await expect(create(ctx, await params(NATIVE))).to.be.revertedWith("hard cap above platform limit"); // hardCap 100
    await ctx.factory.setMaxHardCap(NATIVE, E(100));
    await create(ctx, await params(NATIVE));
  });
});
