import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";

const E = (n: string | number) => ethers.parseEther(String(n));
const NATIVE = ethers.ZeroAddress;
const DAY = 86400;

async function setup() {
  const [owner, creator, alice, bob, carol, treasury, community, fees, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("AssetRegistry", [owner.address]);
  const vesting = await ethers.deployContract("TokenVesting");
  const locker = await ethers.deployContract("LiquidityLocker");
  const factory = await ethers.deployContract("LaunchFactory", [owner.address, await registry.getAddress(), await vesting.getAddress(), await locker.getAddress(), fees.address]);
  const index = await ethers.deployContract("CommunityIndex", [owner.address]);
  await index.setFactory(await factory.getAddress());
  await factory.setIndex(await index.getAddress(), 100); // 1%
  await registry.setAsset(NATIVE, true, 18, "HYPE");
  return { owner, creator, alice, bob, carol, treasury, community, fees, stranger, registry, factory, index };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function launch(ctx: Ctx, symbol: string, over: Record<string, unknown> = {}) {
  const now = await time.latest();
  const p = { quote: NATIVE, price: E("0.01"), softCap: E(10), hardCap: E(100), minContribution: E(1), maxContribution: E(100), start: now + 60, end: now + 60 + DAY, merkleRoot: ethers.ZeroHash, liquidityBps: 6000, lpLockDuration: DAY, tgeBps: 10000, vestDuration: 0, ...over };
  const alloc = { creatorBps: 1000, treasuryBps: 1000, treasury: ctx.treasury.address, community: ctx.community.address, creatorCliff: 0, creatorVesting: DAY };
  await ctx.factory.connect(ctx.creator).createLaunch({ name: symbol, symbol, decimals: 18, totalSupply: E(1_000_000) }, p, alloc);
  const l = await ctx.factory.launches((await ctx.factory.launchCount()) - 1n);
  return { p, sale: await ethers.getContractAt("LaunchSale", l.sale), token: await ethers.getContractAt("LaunchToken", l.token) };
}

describe("Elysium Index", () => {
  it("sends 1% of supply to the vault at finalize and mints pro-rata shares to backers", async () => {
    const ctx = await setup();
    const { p, sale, token } = await launch(ctx, "AAA");
    await ctx.index.setEligible(await sale.getAddress(), E(1000));
    expect(await token.balanceOf(await ctx.index.getAddress())).to.equal(0n); // held by sale until finalize
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(30), [], { value: E(30) });
    await sale.connect(ctx.bob).contribute(E(10), [], { value: E(10) });
    await time.increaseTo(p.end + 1);
    await sale.finalize();
    expect(await token.balanceOf(await ctx.index.getAddress())).to.equal(E(10_000)); // 1% of 1M
    expect(await ctx.index.totalShares()).to.equal(E(1000));
    expect(await ctx.index.holdingsList()).to.deep.equal([await token.getAddress()]);
    // buyers still receive exactly their tokens; index slice never touches them
    await sale.connect(ctx.alice).claim();
    expect(await token.balanceOf(ctx.alice.address)).to.equal(E(3000));

    await ctx.index.connect(ctx.alice).claimShares([await sale.getAddress()]);
    await ctx.index.connect(ctx.bob).claimShares([await sale.getAddress()]);
    expect(await ctx.index.sharesOf(ctx.alice.address)).to.equal(E(750));
    expect(await ctx.index.sharesOf(ctx.bob.address)).to.equal(E(250));
    await ctx.index.connect(ctx.alice).claimShares([await sale.getAddress()]); // no double claim
    expect(await ctx.index.sharesOf(ctx.alice.address)).to.equal(E(750));
  });

  it("redeems a pro-rata slice of every launch in the vault", async () => {
    const ctx = await setup();
    const a = await launch(ctx, "AAA");
    const b = await launch(ctx, "BBB");
    for (const x of [a, b]) await ctx.index.setEligible(await x.sale.getAddress(), E(1000));
    await time.increaseTo(a.p.start);
    await a.sale.connect(ctx.alice).contribute(E(20), [], { value: E(20) }); // alice: all of A
    await b.sale.connect(ctx.bob).contribute(E(20), [], { value: E(20) }); // bob: all of B
    await time.increaseTo(b.p.end + 1);
    await a.sale.finalize();
    await b.sale.finalize();
    await ctx.index.connect(ctx.alice).claimShares([await a.sale.getAddress(), await b.sale.getAddress()]);
    const toks = [await a.token.getAddress(), await b.token.getAddress()].sort((x, y) => (BigInt(x) < BigInt(y) ? -1 : 1));
    // alice holds 1000 of 2000 shares → half of each launch's slice, including B which she never backed
    await ctx.index.connect(ctx.alice).redeem(E(1000), toks);
    expect(await a.token.balanceOf(ctx.alice.address)).to.equal(E(5_000));
    expect(await b.token.balanceOf(ctx.alice.address)).to.equal(E(5_000));
    // bob's unclaimed shares still count — late claiming never loses value
    await ctx.index.connect(ctx.bob).claimShares([await b.sale.getAddress()]);
    await ctx.index.connect(ctx.bob).redeem(E(1000), toks);
    expect(await a.token.balanceOf(ctx.bob.address)).to.equal(E(5_000));
    expect(await b.token.balanceOf(ctx.bob.address)).to.equal(E(5_000));
    expect(await ctx.index.totalShares()).to.equal(0n);
  });

  it("blocks junk-launch farming: non-eligible launches add tokens but no shares", async () => {
    const ctx = await setup();
    const good = await launch(ctx, "GOOD");
    await ctx.index.setEligible(await good.sale.getAddress(), E(1000));
    const junk = await launch(ctx, "JUNK");
    await time.increaseTo(good.p.start);
    await good.sale.connect(ctx.alice).contribute(E(20), [], { value: E(20) });
    await junk.sale.connect(ctx.creator).contribute(E(100), [], { value: E(100) }); // self-funded
    await time.increaseTo(junk.p.end + 1);
    await good.sale.finalize();
    await junk.sale.finalize();
    expect(await ctx.index.claimableShares(await junk.sale.getAddress(), ctx.creator.address)).to.equal(0n);
    expect(await ctx.index.totalShares()).to.equal(E(1000));
    expect(await junk.token.balanceOf(await ctx.index.getAddress())).to.equal(E(10_000)); // bonus for holders
  });

  it("only the owner sets eligibility, only before finalize, only for real sales", async () => {
    const ctx = await setup();
    const { p, sale } = await launch(ctx, "AAA");
    await expect(ctx.index.connect(ctx.stranger).setEligible(await sale.getAddress(), E(1))).to.be.revertedWithCustomError(ctx.index, "OwnableUnauthorizedAccount");
    await expect(ctx.index.setEligible(ctx.stranger.address, E(1))).to.be.revertedWith("not a sale");
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(20), [], { value: E(20) });
    await time.increaseTo(p.end + 1);
    await sale.finalize();
    await expect(ctx.index.setEligible(await sale.getAddress(), E(1))).to.be.revertedWith("finalized");
    await expect(ctx.index.connect(ctx.stranger).onFinalize()).to.be.revertedWith("not a sale");
  });

  it("rejects duplicate tokens in redeem and over-redeeming", async () => {
    const ctx = await setup();
    const { p, sale, token } = await launch(ctx, "AAA");
    await ctx.index.setEligible(await sale.getAddress(), E(1000));
    await time.increaseTo(p.start);
    await sale.connect(ctx.alice).contribute(E(20), [], { value: E(20) });
    await time.increaseTo(p.end + 1);
    await sale.finalize();
    await ctx.index.connect(ctx.alice).claimShares([await sale.getAddress()]);
    const t = await token.getAddress();
    await expect(ctx.index.connect(ctx.alice).redeem(E(10), [t, t])).to.be.revertedWith("order");
    await expect(ctx.index.connect(ctx.alice).redeem(E(1001), [t])).to.be.revertedWith("amount");
    await expect(ctx.index.connect(ctx.bob).redeem(1n, [t])).to.be.revertedWith("amount");
  });

  it("cancelled and failed sales never send tokens to the index; refunds unaffected", async () => {
    const ctx = await setup();
    const c = await launch(ctx, "CXL");
    const f = await launch(ctx, "FAIL");
    await time.increaseTo(c.p.start);
    await c.sale.connect(ctx.alice).contribute(E(5), [], { value: E(5) });
    await f.sale.connect(ctx.bob).contribute(E(5), [], { value: E(5) });
    await c.sale.connect(ctx.creator).cancel();
    expect(await c.token.balanceOf(await c.sale.getAddress())).to.equal(0n); // incl. index slice → creator
    await time.increaseTo(f.p.end + 1);
    await expect(c.sale.connect(ctx.alice).refund()).to.changeEtherBalance(ctx.alice, E(5));
    await expect(f.sale.connect(ctx.bob).refund()).to.changeEtherBalance(ctx.bob, E(5));
    expect(await c.token.balanceOf(await ctx.index.getAddress())).to.equal(0n);
    expect(await f.token.balanceOf(await ctx.index.getAddress())).to.equal(0n);
  });

  it("supply accounting: index slice comes out of the community remainder", async () => {
    const ctx = await setup();
    const { sale, token } = await launch(ctx, "AAA");
    // sale holds 10,000 sale + 6,000 LP reserve + 10,000 index
    expect(await token.balanceOf(await sale.getAddress())).to.equal(E(26_000));
    expect(await token.balanceOf(ctx.community.address)).to.equal(E(1_000_000 - 26_000 - 200_000));
    await expect(ctx.factory.connect(ctx.stranger).setIndex(ctx.stranger.address, 100)).to.be.revertedWithCustomError(ctx.factory, "OwnableUnauthorizedAccount");
    await expect(ctx.factory.setIndex(await ctx.index.getAddress(), 501)).to.be.revertedWith("index");
  });
});
