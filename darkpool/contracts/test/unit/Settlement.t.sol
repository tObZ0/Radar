// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "../utils/Base.t.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";

contract SettlementTest is Base {
    uint256 constant PRICE = 40e6; // 40 USDC per WHYPE

    function test_hashingMatchesContract() public {
        OrderLib.Order memory o = _sellBase(alice, 10 * ONE, 400 * USD);
        assertEq(settlement.orderDigest(o), _digest(_hashOrder(o)));
    }

    function test_fullMatch_movesBalancesAtUniformPrice() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 390 * USD); // ask 39
        OrderLib.Order memory b = _buyBase(bob, 410 * USD, 10 * ONE); // bid 41
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));

        uint256 aH = _bal(alice, address(whype));
        uint256 aU = _bal(alice, address(usdc));
        uint256 bH = _bal(bob, address(whype));
        uint256 bU = _bal(bob, address(usdc));
        _settle(batch);

        assertEq(_bal(alice, address(whype)), aH - 10 * ONE);
        assertEq(_bal(alice, address(usdc)), aU + 400 * USD);
        assertEq(_bal(bob, address(whype)), bH + 10 * ONE);
        assertEq(_bal(bob, address(usdc)), bU - 400 * USD);
        assertEq(settlement.lastBatchId(marketId), batch.batchId);
        (uint128 sold,,,) = settlement.orderState(_hashOrder(s));
        assertEq(sold, 10 * ONE);
    }

    function test_partialFills_acrossBatches_untilComplete() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b1 = _buyBase(bob, 160 * USD, 4 * ONE);
        OrderLib.Order memory b2 = _buyBase(carol, 240 * USD, 6 * ONE);
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 4 * ONE, 160 * USD), _fill(bobPk, b1, 160 * USD, 4 * ONE))));
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 6 * ONE, 240 * USD), _fill(carolPk, b2, 240 * USD, 6 * ONE))));
        assertEq(settlement.remaining(s), 0);
    }

    function test_overfill_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 800 * USD, 20 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 20 * ONE, 800 * USD), _fill(bobPk, b, 800 * USD, 20 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.Overfill.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_doubleExecution_sameBatchReplay_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 5 * ONE, 200 * USD), _fill(bobPk, b, 200 * USD, 5 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        settlement.settleBatch(batch, sig);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.StaleBatch.selector, batch.batchId, batch.batchId));
        settlement.settleBatch(batch, sig);
    }

    function test_duplicateOrderInOneBatch_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        s.maxFillPerBatch = uint128(5 * ONE);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Fill[] memory f = new OrderLib.Fill[](3);
        f[0] = _fill(alicePk, s, 5 * ONE, 200 * USD);
        f[1] = _fill(alicePk, s, 5 * ONE, 200 * USD); // sneak past maxFillPerBatch
        f[2] = _fill(bobPk, b, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch = _batch(PRICE, f);
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.DuplicateFillInBatch.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_limitPriceViolation_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 450 * USD); // ask 45
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.LimitPriceViolated.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_limitIsNetOfFee() public {
        vm.prank(owner);
        settlement.setFee(10, owner); // 10 bps
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD); // needs net 400, gets 400 - 0.4
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 9 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.LimitPriceViolated.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_fees_creditedToRecipient_andConserved() public {
        address treasury = makeAddr("treasury");
        vm.prank(owner);
        settlement.setFee(30, treasury);
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 390 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 9 * ONE);
        uint256 totalU = vault.totalInternal(address(usdc));
        uint256 totalH = vault.totalInternal(address(whype));
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE))));
        assertEq(_bal(treasury, address(usdc)), 400 * USD * 30 / 10_000);
        assertEq(_bal(treasury, address(whype)), 10 * ONE * 30 / 10_000);
        assertEq(vault.totalInternal(address(usdc)), totalU);
        assertEq(vault.totalInternal(address(whype)), totalH);
    }

    function test_feeCap() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.FeeTooHigh.selector, uint16(31)));
        settlement.setFee(31, owner);
    }

    function test_nonUniformPrice_reverts() public {
        // Matcher tries to give carol a better price than alice in the same batch.
        OrderLib.Order memory s1 = _sellBase(alice, 5 * ONE, 150 * USD);
        OrderLib.Order memory s2 = _sellBase(carol, 5 * ONE, 150 * USD);
        OrderLib.Order memory b = _buyBase(bob, 1000 * USD, 10 * ONE);
        OrderLib.Fill[] memory f = new OrderLib.Fill[](3);
        f[0] = _fill(alicePk, s1, 5 * ONE, 175 * USD); // 35
        f[1] = _fill(carolPk, s2, 5 * ONE, 225 * USD); // 45
        f[2] = _fill(bobPk, b, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch = _batch(PRICE, f);
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.NonUniformPrice.selector, _hashOrder(s1)));
        settlement.settleBatch(batch, sig);
    }

    function test_unbalancedBatch_rejectedByVault() public {
        // Matcher signs fills that would credit more WHYPE than debited (minting attempt).
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 200 * USD);
        OrderLib.Order memory b = _buyBase(bob, 800 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 5 * ONE, 200 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert();
        settlement.settleBatch(batch, sig);
    }

    function test_cancel_byHash_blocksSettlement() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        bytes32[] memory hs = new bytes32[](1);
        hs[0] = _hashOrder(s);
        vm.prank(alice);
        settlement.cancel(hs);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.OrderCancelled.selector, hs[0]));
        settlement.settleBatch(batch, sig);
    }

    function test_cancel_byOtherAccount_hasNoEffect() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        bytes32[] memory hs = new bytes32[](1);
        hs[0] = _hashOrder(s);
        vm.prank(bob); // attacker tries to cancel alice's order
        settlement.cancel(hs);
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE))));
    }

    function test_bumpEpoch_cancelsAll() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        vm.prank(alice);
        settlement.bumpEpoch();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.StaleEpoch.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_expiredOrder_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        s.expiry = uint64(block.timestamp + 10);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.warp(block.timestamp + 11);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.OrderExpired.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_notYetValid_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        s.validAfter = uint64(block.timestamp + 100);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.OrderNotYetValid.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_batchDeadline_reverts() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.warp(batch.deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.BatchExpired.selector, batch.deadline));
        settlement.settleBatch(batch, sig);
    }

    function test_minFillSell_enforced_exceptFinalFill() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        s.minFillSell = uint128(3 * ONE);
        OrderLib.Order memory b = _buyBase(bob, 1000 * USD, 25 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 2 * ONE, 80 * USD), _fill(bobPk, b, 80 * USD, 2 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.FillBelowMinimum.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);

        // 8 then the final 2 (below min, but completes the order) is allowed.
        nextBatch = batch.batchId;
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 8 * ONE, 320 * USD), _fill(bobPk, b, 320 * USD, 8 * ONE))));
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 2 * ONE, 80 * USD), _fill(bobPk, b, 80 * USD, 2 * ONE))));
        assertEq(settlement.remaining(s), 0);
    }

    function test_twapPacing_capAndInterval() public {
        OrderLib.Order memory s = _sellBase(alice, 100 * ONE, 4000 * USD);
        s.maxFillPerBatch = uint128(10 * ONE);
        s.minFillInterval = 60;
        OrderLib.Order memory b = _buyBase(bob, 4000 * USD, 100 * ONE);

        OrderLib.Batch memory big =
            _batch(PRICE, _two(_fill(alicePk, s, 11 * ONE, 440 * USD), _fill(bobPk, b, 440 * USD, 11 * ONE)));
        bytes memory sig = _signBatch(matcherPk, big);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.FillAboveBatchCap.selector, _hashOrder(s)));
        settlement.settleBatch(big, sig);
        nextBatch = big.batchId;

        uint256 t0 = block.timestamp;
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE))));
        vm.warp(t0 + 30); // absolute warps: via-IR may cache block.timestamp in the test contract
        OrderLib.Batch memory early =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        sig = _signBatch(matcherPk, early);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.FillTooSoon.selector, _hashOrder(s)));
        settlement.settleBatch(early, sig);
        vm.warp(t0 + 60);
        early.deadline = uint64(t0 + 90);
        settlement.settleBatch(early, _signBatch(matcherPk, early));
    }

    function test_wrongMarket_reverts() public {
        OrderLib.Order memory s = _order(alice, address(whype), address(0xBEEF), 10 * ONE, 1);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.WrongMarket.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_otcOnlyOrder_cannotEnterBatch() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        s.counterparty = carol;
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.CounterpartyRestricted.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_disabledMarket_reverts() public {
        vm.prank(owner);
        settlement.setMarket(address(whype), address(usdc), false);
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.MarketDisabled.selector, marketId));
        settlement.settleBatch(batch, sig);
    }

    function test_pause_blocksSettlement_butNotWithdrawals() public {
        vm.prank(guardian);
        settlement.pause();
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert();
        settlement.settleBatch(batch, sig);

        uint256 before = usdc.balanceOf(alice);
        vm.prank(alice);
        vault.withdraw(address(usdc), 100 * USD, alice);
        assertEq(usdc.balanceOf(alice), before + 100 * USD);
    }

    function test_guardianCannotUnpause() public {
        vm.prank(guardian);
        settlement.pause();
        vm.prank(guardian);
        vm.expectRevert();
        settlement.unpause();
    }

    // ── OTC ──

    function test_otc_settles_whenBothNameEachOther() public {
        OrderLib.Order memory a = _sellBase(alice, 50 * ONE, 2000 * USD);
        a.counterparty = bob;
        OrderLib.Order memory b = _buyBase(bob, 2050 * USD, 50 * ONE);
        b.counterparty = alice;
        uint256 aU = _bal(alice, address(usdc));
        OrderLib.Fill memory fa = _fill(alicePk, a, 50 * ONE, 2025 * USD);
        OrderLib.Fill memory fb = _fill(bobPk, b, 2025 * USD, 50 * ONE);
        vm.prank(bob);
        settlement.settleOtc(fa, fb);
        assertEq(_bal(alice, address(usdc)), aU + 2025 * USD);
    }

    function test_otc_thirdPartyCannotSubmit() public {
        OrderLib.Order memory a = _sellBase(alice, 50 * ONE, 2000 * USD);
        a.counterparty = bob;
        OrderLib.Order memory b = _buyBase(bob, 2050 * USD, 50 * ONE);
        b.counterparty = alice;
        OrderLib.Fill memory fa = _fill(alicePk, a, 50 * ONE, 2025 * USD);
        OrderLib.Fill memory fb = _fill(bobPk, b, 2025 * USD, 50 * ONE);
        vm.prank(carol);
        vm.expectRevert(DarkPoolSettlement.NotOtcParty.selector);
        settlement.settleOtc(fa, fb);
    }

    function test_otc_counterpartyMismatch_reverts() public {
        OrderLib.Order memory a = _sellBase(alice, 50 * ONE, 2000 * USD);
        a.counterparty = carol; // alice agreed to trade with carol, not bob
        OrderLib.Order memory b = _buyBase(bob, 2050 * USD, 50 * ONE);
        b.counterparty = alice;
        OrderLib.Fill memory fa = _fill(alicePk, a, 50 * ONE, 2025 * USD);
        OrderLib.Fill memory fb = _fill(bobPk, b, 2025 * USD, 50 * ONE);
        vm.prank(bob);
        vm.expectRevert(DarkPoolSettlement.OtcMismatch.selector);
        settlement.settleOtc(fa, fb);
    }

    function test_otc_amountMismatch_reverts() public {
        OrderLib.Order memory a = _sellBase(alice, 50 * ONE, 2000 * USD);
        a.counterparty = bob;
        OrderLib.Order memory b = _buyBase(bob, 2050 * USD, 50 * ONE);
        b.counterparty = alice;
        OrderLib.Fill memory fa = _fill(alicePk, a, 50 * ONE, 2025 * USD);
        OrderLib.Fill memory fb = _fill(bobPk, b, 2000 * USD, 50 * ONE);
        vm.prank(bob);
        vm.expectRevert(DarkPoolSettlement.OtcMismatch.selector);
        settlement.settleOtc(fa, fb);
    }

    // ── exact-size buys (maxBuyAmount) ──

    function test_maxBuyAmount_capsBaseReceived_evenWithBudgetLeft() public {
        OrderLib.Order memory s1 = _sellBase(alice, 20 * ONE, 600 * USD);
        OrderLib.Order memory b = _buyBase(bob, 410 * USD, 10 * ONE); // buy exactly 10, budget 410
        b.maxBuyAmount = uint128(10 * ONE);
        _settle(_batch(PRICE, _two(_fill(alicePk, s1, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE))));
        assertEq(settlement.remaining(b), 0, "order complete once 10 bought");

        // Further fills are rejected even though 10 USDC of budget remains.
        OrderLib.Batch memory more =
            _batch(PRICE, _two(_fill(alicePk, s1, ONE / 4, 10 * USD), _fill(bobPk, b, 10 * USD, ONE / 4)));
        bytes memory sig = _signBatch(matcherPk, more);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.Overfill.selector, _hashOrder(b)));
        settlement.settleBatch(more, sig);
    }

    function test_maxBuyAmount_completingFill_bypassesMinFill() public {
        OrderLib.Order memory s1 = _sellBase(alice, 20 * ONE, 600 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        b.maxBuyAmount = uint128(10 * ONE);
        b.minFillSell = uint128(300 * USD);
        _settle(_batch(PRICE, _two(_fill(alicePk, s1, 9 * ONE, 360 * USD), _fill(bobPk, b, 360 * USD, 9 * ONE))));
        // Last 1 WHYPE costs 40 USDC (< minFillSell) but completes the buy, so it is allowed.
        _settle(_batch(PRICE, _two(_fill(alicePk, s1, ONE, 40 * USD), _fill(bobPk, b, 40 * USD, ONE))));
        assertEq(settlement.remaining(b), 0);
    }
}
