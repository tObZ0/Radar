// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "../utils/Base.t.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

contract SettlementFuzzTest is Base {
    /// @dev For random limits and clearing prices, settlement succeeds iff both makers' limits hold
    ///      (net of fee), and when it succeeds each maker gets at least its limit pro-rata.
    function testFuzz_limitsAlwaysRespected(
        uint256 baseAmt,
        uint256 priceX18,
        uint256 askX18,
        uint256 bidX18,
        uint16 feeBps
    ) public {
        baseAmt = bound(baseAmt, 1e12, 500 * ONE);
        priceX18 = bound(priceX18, 1e4, 1e9); // 0.01 .. 1000 USDC per WHYPE
        askX18 = bound(askX18, 1e4, 1e9);
        bidX18 = bound(bidX18, 1e4, 1e9);
        feeBps = uint16(bound(feeBps, 0, 30));
        vm.prank(owner);
        settlement.setFee(feeBps, owner);

        uint256 quoteAmt = Math.mulDiv(baseAmt, priceX18, 1e18);
        vm.assume(quoteAmt > 0 && quoteAmt <= 90_000 * USD);
        uint256 askMinQuote = Math.mulDiv(baseAmt, askX18, 1e18); // seller wants >= ask
        uint256 bidMaxQuote = Math.mulDiv(baseAmt, bidX18, 1e18); // buyer pays <= bid
        vm.assume(bidMaxQuote > 0 && bidMaxQuote <= 90_000 * USD);

        OrderLib.Order memory s = _sellBase(alice, baseAmt, askMinQuote);
        OrderLib.Order memory b = _buyBase(bob, bidMaxQuote, 1);
        // Buyer's limit: receive >= baseAmt for bidMaxQuote, i.e. pays at most bid.
        b.minBuyAmount = uint128(baseAmt);

        uint256 quoteFill = quoteAmt > bidMaxQuote ? bidMaxQuote : quoteAmt;
        OrderLib.Batch memory batch =
            _batch(priceX18, _two(_fill(alicePk, s, baseAmt, quoteAmt), _fill(bobPk, b, quoteFill, baseAmt)));
        bytes memory sig = _signBatch(matcherPk, batch);

        uint256 feeS = quoteAmt * feeBps / 10_000;
        uint256 feeB = baseAmt * feeBps / 10_000;
        bool sellerOk = (quoteAmt - feeS) * baseAmt >= askMinQuote * baseAmt;
        bool buyerOk = quoteFill == quoteAmt && (baseAmt - feeB) * uint256(b.sellAmount) >= uint256(b.minBuyAmount) * quoteFill;

        uint256 aU = _bal(alice, address(usdc));
        (bool ok,) = address(settlement).call(abi.encodeCall(settlement.settleBatch, (batch, sig)));
        assertEq(ok, sellerOk && buyerOk, "success iff limits hold");
        if (ok) assertGe(_bal(alice, address(usdc)) - aU, askMinQuote, "seller limit");
    }

    /// @dev Cumulative fills can never exceed sellAmount, whatever the split.
    function testFuzz_noOverfill(uint256 total, uint256 f1, uint256 f2) public {
        total = bound(total, 2, 100 * ONE);
        f1 = bound(f1, 1, total);
        f2 = bound(f2, 1, 100 * ONE);
        OrderLib.Order memory s = _sellBase(alice, total, 0);
        s.minBuyAmount = 0;
        OrderLib.Order memory b = _buyBase(bob, 100_000 * USD, 1);
        b.minBuyAmount = 0;
        uint256 price = 1e6; // 1 USDC per WHYPE
        uint256 q1 = Math.mulDiv(f1, price, 1e18);
        uint256 q2 = Math.mulDiv(f2, price, 1e18);
        vm.assume(q1 > 0 && q2 > 0);
        _settle(_batch(price, _two(_fill(alicePk, s, f1, q1), _fill(bobPk, b, q1, f1))));
        OrderLib.Batch memory b2 = _batch(price, _two(_fill(alicePk, s, f2, q2), _fill(bobPk, b, q2, f2)));
        bytes memory sig = _signBatch(matcherPk, b2);
        (bool ok,) = address(settlement).call(abi.encodeCall(settlement.settleBatch, (b2, sig)));
        assertEq(ok, f1 + f2 <= total);
        (uint128 sold,,,) = settlement.orderState(_hashOrder(s));
        assertLe(sold, total);
    }
}
