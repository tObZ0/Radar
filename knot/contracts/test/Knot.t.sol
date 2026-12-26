// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Vm} from "forge-std/Vm.sol";
import {PoolManager} from "v4-core/src/PoolManager.sol";
import {PoolSwapTest} from "v4-core/src/test/PoolSwapTest.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {BalanceDelta} from "v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {KnotFactory} from "../src/KnotFactory.sol";
import {KnotHook} from "../src/KnotHook.sol";
import {KnotRouter} from "../src/KnotRouter.sol";
import {KnotLens} from "../src/KnotLens.sol";
import {KnotTotals} from "../src/KnotTypes.sol";
import {KnotFixture} from "./utils/KnotFixture.sol";
import {TestToken} from "./utils/TestToken.sol";

contract KnotTest is KnotFixture {
    using StateLibrary for IPoolManager;

    KnotHook internal knot;
    PoolKey internal keyA;
    PoolKey internal keyB;

    function setUp() public {
        _deployKnotContracts(new PoolManager(address(this)));
        knot = _create(_params(2000));
        keyA = knot.poolKeyA();
        keyB = knot.poolKeyB();
    }

    function _seedBoth() internal {
        _seed(keyA, 100 ether);
        _seed(keyB, 100 ether);
    }

    // ------------------------------------------------------------ creating

    function test_create_storesConfigAndOpensBothPools() public view {
        assertEq(knot.tokenA(), address(tokenA));
        assertEq(knot.tokenB(), address(tokenB));
        assertEq(knot.feeShareBps(), 2000);
        assertEq(knot.swapFee(), 3000);
        assertEq(knot.lpFee(), 2400);
        assertEq(knot.crossFee(), 600);
        assertEq(knot.creator(), address(this));
        assertEq(address(keyA.hooks), address(knot));
        assertEq(address(keyB.hooks), address(0));

        (uint160 a,,, uint24 feeA) = manager.getSlot0(keyA.toId());
        (uint160 b,,, uint24 feeB) = manager.getSlot0(keyB.toId());
        assertEq(a, THOUSAND);
        assertEq(b, THOUSAND);
        assertEq(feeA, 2400);
        assertEq(feeB, 3000);

        assertTrue(factory.isKnot(address(knot)));
        assertEq(factory.knotCount(), 1);
        assertEq(factory.parameters().tokenA, address(0), "scratch parameters cleared");
    }

    function test_create_usesExistingPoolBAndKeepsItsPrice() public {
        KnotFactory.CreateParams memory p = _params(1000);
        p.sqrtPriceBX96 = ONE;
        KnotHook second = _create(p);
        assertTrue(address(second) != address(knot));
        (uint160 b,,,) = manager.getSlot0(second.poolKeyB().toId());
        assertEq(b, THOUSAND);
        address[] memory page = factory.knots(0, 10);
        assertEq(page.length, 2);
        assertEq(page[0], address(second), "newest first");
        assertEq(factory.knots(1, 10)[0], address(knot));
        assertEq(factory.knots(2, 10).length, 0);
    }

    function test_create_acceptsShareBounds() public {
        assertEq(_create(_params(100)).crossFee(), 30);
        assertEq(_create(_params(5000)).crossFee(), 1500);
    }

    function test_create_rejectsSameToken() public {
        KnotFactory.CreateParams memory p = _params(2000);
        p.tokenB = p.tokenA;
        vm.expectRevert(KnotFactory.SameToken.selector);
        factory.createKnot(p, 0);
    }

    function test_create_rejectsFeeShareOutOfRange() public {
        uint16[5] memory bad = [uint16(0), 99, 5001, 10_000, 1050];
        for (uint256 i; i < bad.length; i++) {
            vm.expectRevert(abi.encodeWithSelector(KnotFactory.FeeShareOutOfRange.selector, bad[i]));
            factory.createKnot(_params(bad[i]), 0);
        }
    }

    function test_create_rejectsNonTokens() public {
        KnotFactory.CreateParams memory p = _params(2000);
        p.tokenA = address(0);
        vm.expectRevert(abi.encodeWithSelector(KnotFactory.InvalidToken.selector, address(0)));
        factory.createKnot(p, 0);
        p = _params(2000);
        p.tokenB = address(0xBEEF);
        vm.expectRevert(abi.encodeWithSelector(KnotFactory.InvalidToken.selector, address(0xBEEF)));
        factory.createKnot(p, 0);
    }

    function test_create_rejectsBadFeeTiersPricesAndSalt() public {
        KnotFactory.CreateParams memory p = _params(2000);
        p.swapFee = 1234;
        vm.expectRevert(abi.encodeWithSelector(KnotFactory.UnsupportedFeeTier.selector, 1234));
        factory.createKnot(p, 0);

        p = _params(2000);
        p.tokenB = address(new TestToken("C", "C", 18));
        p.sqrtPriceBX96 = 0;
        (, bytes32 salt,) = factory.mineSalt(address(this), 0, 300_000);
        vm.expectRevert(KnotFactory.PoolBPriceRequired.selector);
        factory.createKnot(p, salt);

        p = _params(2000);
        p.sqrtPriceAX96 = 0;
        vm.expectRevert();
        factory.createKnot(p, salt);

        // A salt mined for one creator is useless to another.
        vm.prank(alice);
        vm.expectRevert();
        factory.createKnot(_params(2000), salt);
    }

    function test_onlyFactoryCanOpenPoolsWithTheHook() public {
        PoolKey memory other = PoolKey(Currency.wrap(address(0)), Currency.wrap(address(tokenB)), 3000, 60, knot);
        vm.expectRevert();
        manager.initialize(other, ONE);
    }

    function test_callbacksRejectOutsiders() public {
        SwapParams memory sp = SwapParams(true, -1, 0);
        vm.expectRevert(KnotHook.OnlyPoolManager.selector);
        knot.beforeSwap(address(this), keyA, sp, "");
        vm.expectRevert(KnotHook.OnlyPoolManager.selector);
        knot.afterSwap(address(this), keyA, sp, BalanceDelta.wrap(0), "");
        vm.expectRevert(KnotHook.OnlySelf.selector);
        knot.executeCrossing(1);
        vm.expectRevert(KnotHook.OnlyPoolManager.selector);
        knot.unlockCallback("");
        vm.expectRevert(KnotRouter.OnlyPoolManager.selector);
        router.unlockCallback("");
    }

    // ------------------------------------------------------------ crossing

    function test_buy_crossesFeeAndGrowsPoolB() public {
        _seedBoth();
        int24 lower = TickMath.minUsableTick(60);
        uint256 supplyBefore = tokenB.balanceOf(address(manager));

        vm.recordLogs();
        _buy(keyA, 1 ether);

        // 1 ETH * 0.30% * 20%
        uint256 fee = 0.0006 ether;
        KnotTotals memory t = knot.totals();
        assertEq(t.volumeEth, 1 ether);
        assertEq(t.feeTakenEth, fee);
        assertEq(t.ethMoved, fee);
        assertEq(t.crossings, 1);
        assertApproxEqRel(t.tokenBBought, 0.5982 ether, 0.001e18, "~1000 per ETH less pool B's fee");

        int24[] memory ticks = knot.positionTicks();
        assertEq(ticks.length, 1);
        (uint128 l,,) = manager.getPositionInfo(keyB.toId(), address(knot), lower, ticks[0], 0);
        assertGt(l, 0, "hook owns liquidity in pool B");
        assertEq(l, t.liquidityAdded);
        assertEq(tokenB.balanceOf(address(manager)), supplyBefore, "bought from, and returned to, pool B");

        // The event carries the same numbers.
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bool seen;
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] != KnotHook.Crossed.selector) continue;
            seen = true;
            assertEq(logs[i].emitter, address(knot));
            (
                uint256 time,
                uint256 size,
                uint256 taken,
                uint256 spent,
                uint256 bought,
                uint256 liq,
                int24 up,
                uint256 prev
            ) = abi.decode(logs[i].data, (uint256, uint256, uint256, uint256, uint256, uint256, int24, uint256));
            assertEq(time, block.timestamp);
            assertEq(size, 1 ether);
            assertEq(taken, fee);
            assertEq(spent, fee);
            assertEq(bought, t.tokenBBought);
            assertEq(liq, l);
            assertEq(up, ticks[0]);
            assertEq(prev, 0);
        }
        assertTrue(seen);
        assertEq(knot.lastEventBlock(), block.number);
        _assertHookClean(knot);
    }

    function test_sell_crossesFeeInEth() public {
        _seedBoth();
        uint256 out = _sell(keyA, 1000 ether);
        KnotTotals memory t = knot.totals();
        assertEq(t.volumeEth, out + t.feeTakenEth);
        assertEq(t.feeTakenEth, uint256(t.volumeEth) * 600 / 1e6);
        assertEq(t.crossings, 1);
        assertGt(t.liquidityAdded, 0);
        _assertHookClean(knot);
    }

    /// The new liquidity sits right below pool B's price, so buying token B activates it.
    function test_crossedLiquidityBecomesActiveAsPoolBMoves() public {
        _seedBoth();
        uint128 before = manager.getLiquidity(keyB.toId());
        for (uint256 i; i < 5; i++) {
            _buy(keyA, 5 ether);
        }
        _buy(keyB, 2 ether);
        assertGt(manager.getLiquidity(keyB.toId()), before);
        assertEq(manager.getLiquidity(keyB.toId()), before + knot.totals().liquidityAdded);
    }

    function test_totalFeeMatchesAnOrdinaryPool() public {
        _seedBoth();
        // Same size pool with the same total fee, but no hook. Pool B is 0.30% and identical in depth.
        uint256 id = vm.snapshotState();
        uint256 plain = _buy(keyB, 1 ether);
        vm.revertToState(id);
        uint256 knotted = _buy(keyA, 1 ether);
        assertApproxEqRel(knotted, plain, 0.00001e18, "a knot does not cost traders extra");
    }

    function test_exactOutput_bothDirections() public {
        _seedBoth();
        PoolSwapTest swapper = new PoolSwapTest(manager);
        tokenA.approve(address(swapper), type(uint256).max);
        PoolSwapTest.TestSettings memory s = PoolSwapTest.TestSettings(false, false);

        // ETH -> exactly 100 A
        BalanceDelta d =
            swapper.swap{value: 1 ether}(keyA, SwapParams(true, 100 ether, TickMath.MIN_SQRT_PRICE + 1), s, "");
        KnotTotals memory t = knot.totals();
        assertEq(d.amount1(), 100 ether);
        assertEq(uint128(-d.amount0()), t.volumeEth);
        assertApproxEqAbs(t.feeTakenEth, uint256(t.volumeEth) * 600 / 1e6, 1);

        // A -> exactly 1 ETH
        d = swapper.swap(keyA, SwapParams(false, 1 ether, TickMath.MAX_SQRT_PRICE - 1), s, "");
        assertEq(d.amount0(), 1 ether);
        KnotTotals memory t2 = knot.totals();
        uint256 fee = t2.feeTakenEth - t.feeTakenEth;
        assertEq(t2.volumeEth - t.volumeEth, 1 ether + fee);
        assertApproxEqAbs(fee, (1 ether + fee) * 600 / 1e6, 1);
        assertEq(t2.crossings, 2);
        _assertHookClean(knot);
    }

    function test_priceLimitThatCutsAnExactEthSwapReverts() public {
        _seedBoth();
        PoolSwapTest swapper = new PoolSwapTest(manager);
        vm.expectRevert();
        swapper.swap{value: 50 ether}(
            keyA, SwapParams(true, -50 ether, THOUSAND * 99 / 100), PoolSwapTest.TestSettings(false, false), ""
        );
    }

    // ------------------------------------------------------------ pool B cannot absorb

    function test_emptyPoolB_holdsFeeThenCrossesLater() public {
        _seed(keyA, 100 ether);
        vm.roll(100);
        _buy(keyA, 1 ether);
        (uint256 heldEth,) = knot.held();
        assertEq(heldEth, 0.0006 ether);
        assertEq(knot.totals().crossings, 0);
        assertEq(knot.lastEventBlock(), 100);
        (uint160 b,,,) = manager.getSlot0(keyB.toId());
        assertEq(b, THOUSAND, "pool B price untouched");

        _seed(keyB, 100 ether);
        vm.roll(200);
        _buy(keyA, 1 ether);
        (heldEth,) = knot.held();
        assertEq(heldEth, 0);
        assertEq(knot.totals().ethMoved, 0.0012 ether);
        assertEq(knot.lastEventBlock(), 200);
        _assertHookClean(knot);
    }

    function test_thinPoolB_limitsPriceImpactAndHoldsTheRest() public {
        _seed(keyA, 100 ether);
        _seed(keyB, 0.001 ether);
        _buy(keyA, 1 ether);
        KnotTotals memory t = knot.totals();
        (uint256 heldEth,) = knot.held();
        assertGt(heldEth, 0);
        assertGt(t.ethMoved, 0);
        assertEq(t.ethMoved + heldEth, t.feeTakenEth);
        (uint160 b,,,) = manager.getSlot0(keyB.toId());
        assertGe(b, uint256(THOUSAND) * 99 / 100);
        _assertHookClean(knot);
    }

    function test_collectPositionFees_feedsNextCrossing() public {
        _seedBoth();
        for (uint256 i; i < 5; i++) {
            _buy(keyA, 10 ether);
        }
        router.swapExactIn{value: 20 ether}(keyB, true, 20 ether, 0, block.timestamp);
        int24 tick = knot.positionTicks()[0];
        (uint256 e0,) = knot.held();
        knot.collectPositionFees(tick);
        (uint256 e1,) = knot.held();
        assertGt(e1, e0);
        uint256 moved = knot.totals().ethMoved;
        _buy(keyA, 1 ether);
        assertApproxEqAbs(knot.totals().ethMoved, moved + 0.0006 ether + e1, 1);
        vm.expectRevert(KnotHook.UnknownPosition.selector);
        knot.collectPositionFees(tick + 60);
        _assertHookClean(knot);
    }

    /// Whatever the gas limit, a swap either crosses the fee or reverts. It never quietly holds it.
    function test_lowGasCannotStarveTheCrossing() public {
        _seedBoth();
        uint256 reverted;
        uint256 crossed;
        for (uint256 g = 150_000; g < 1_000_000; g += 2_500) {
            uint256 id = vm.snapshotState();
            (bool ok,) = address(router).call{value: 1 ether, gas: g}(
                abi.encodeCall(router.swapExactIn, (keyA, true, 1 ether, 0, block.timestamp))
            );
            if (ok) {
                assertEq(knot.totals().crossings, 1);
                crossed++;
            } else {
                reverted++;
            }
            vm.revertToState(id);
        }
        assertGt(reverted, 0);
        assertGt(crossed, 0);
    }

    function test_dustSwapsNeverRevert() public {
        _seedBoth();
        _buy(keyA, 5000);
        _sell(keyA, 5_000_000);
        _buy(keyA, 1 ether);
        assertGt(knot.totals().crossings, 0);
    }

    // ------------------------------------------------------------ router and lens

    function test_quoteMatchesSwap() public {
        _seedBoth();
        vm.startPrank(makeAddr("nobody"));
        uint256 qBuy = router.quoteExactIn(keyA, true, 1 ether);
        uint256 qSell = router.quoteExactIn(keyA, false, 1000 ether);
        vm.stopPrank();
        uint256 id = vm.snapshotState();
        assertEq(_buy(keyA, 1 ether), qBuy);
        vm.revertToState(id);
        assertEq(_sell(keyA, 1000 ether), qSell);
        assertEq(knot.totals().crossings, 1, "quotes leave no trace");
    }

    function test_router_guards() public {
        _seedBoth();
        vm.expectRevert(KnotRouter.Expired.selector);
        router.swapExactIn{value: 1}(keyA, true, 1, 0, block.timestamp - 1);
        vm.expectRevert(KnotRouter.WrongEthValue.selector);
        router.swapExactIn{value: 1}(keyA, true, 2, 0, block.timestamp);
        uint256 q = router.quoteExactIn(keyA, true, 1 ether);
        vm.expectRevert(abi.encodeWithSelector(KnotRouter.TooLittleReceived.selector, q, q + 1));
        router.swapExactIn{value: 1 ether}(keyA, true, 1 ether, q + 1, block.timestamp);
    }

    function test_liquidity_roundTripIsPerUser() public {
        _seedBoth();
        uint256 eth0 = alice.balance;
        uint256 tok0 = tokenA.balanceOf(alice);
        vm.prank(alice);
        (uint128 l, uint256 ethUsed, uint256 tokUsed) =
            router.addLiquidity{value: 10 ether}(keyA, 5000 ether, 0, 0, block.timestamp);
        // One unit of liquidity is worth sqrt(1000) = ~32 wei of token A at this price.
        assertApproxEqAbs(tokUsed, 5000 ether, 32);
        assertApproxEqRel(ethUsed, 5 ether, 1e12);
        assertEq(alice.balance, eth0 - ethUsed, "unused ETH refunded");
        assertEq(router.liquidityOf(keyA, alice), l);

        vm.expectRevert();
        vm.prank(makeAddr("mallory"));
        router.removeLiquidity(keyA, l, 0, 0, block.timestamp);

        _buy(keyA, 10 ether);

        // Topping up a position with earned fees: the deposit still meets its minimums.
        (uint160 p,,,) = manager.getSlot0(keyA.toId());
        uint256 tokenNeeded = uint256(p) * p / 2 ** 96 * 0.01 ether / 2 ** 96;
        vm.prank(alice);
        (uint128 more, uint256 e,) = router.addLiquidity{value: 0.01 ether}(
            keyA, tokenNeeded * 2, 0.0099 ether, tokenNeeded * 99 / 100, block.timestamp
        );
        assertApproxEqRel(e, 0.01 ether, 0.0001e18);
        l += more;

        vm.prank(alice);
        router.removeLiquidity(keyA, l, 0, 0, block.timestamp);
        assertEq(router.liquidityOf(keyA, alice), 0);
        assertGt(alice.balance, eth0);
        assertLt(tokenA.balanceOf(alice), tok0);
    }

    function test_lens() public {
        _seedBoth();
        _buy(keyA, 5 ether);
        (uint256 count, KnotLens.KnotView[] memory v) = lens.getKnots(0, 10);
        assertEq(count, 1);
        assertEq(v[0].knot, address(knot));
        assertEq(v[0].totals.volumeEth, 5 ether);
        assertEq(v[0].poolB.liquidity, manager.getLiquidity(keyB.toId()));
        assertApproxEqRel(v[0].ownedTokenB, v[0].totals.tokenBBought, 0.0001e18);
        assertEq(v[0].ownedEth, 0);
        assertEq(lens.getStandardPool(address(tokenB), 3000).sqrtPriceX96, v[0].poolB.sqrtPriceX96);
        assertEq(lens.getStandardPool(address(tokenB), 500).sqrtPriceX96, 0);
        vm.expectRevert(abi.encodeWithSelector(KnotLens.NotAKnot.selector, address(this)));
        lens.getKnot(address(this));
    }

    // ------------------------------------------------------------ fuzz

    /// Swaps of any size and direction settle, and every wei of fee is either moved or held.
    function testFuzz_feeIsConserved(uint96[6] memory amounts, uint8 directions, uint16 share) public {
        KnotHook k = _create(_params(uint16(bound(share, 1, 50)) * 100));
        PoolKey memory key = k.poolKeyA();
        _seed(key, 100 ether);
        _seed(keyB, 10 ether);
        for (uint256 i; i < amounts.length; i++) {
            if (directions >> i & 1 == 0) _buy(key, bound(amounts[i], 1e4, 200 ether));
            else _sell(key, bound(amounts[i], 1e7, 200_000 ether));
        }
        KnotTotals memory t = k.totals();
        (uint256 heldEth,) = k.held();
        // LP fees earned by the hook's own position are recycled, so moved + held can exceed fees taken.
        assertGe(uint256(t.ethMoved) + heldEth, t.feeTakenEth);
        assertApproxEqRel(uint256(t.ethMoved) + heldEth, t.feeTakenEth, 0.02e18);
        _assertHookClean(k);
    }
}
