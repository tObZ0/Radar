// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {DarkPoolVault} from "../../src/DarkPoolVault.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";
import {MatcherRegistry} from "../../src/MatcherRegistry.sol";
import {IMatcherRegistry} from "../../src/interfaces/IMatcherRegistry.sol";
import {IWHYPE} from "../../src/interfaces/IWHYPE.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {MockERC20, MockWHYPE} from "../mocks/Mocks.sol";

/// @dev Shared deployment + signing helpers. Order/batch hashing here is an independent
///      re-implementation of EIP-712 in memory, cross-checked against the contract's view functions.
abstract contract Base is Test {
    DarkPoolVault vault;
    DarkPoolSettlement settlement;
    MatcherRegistry registry;
    MockWHYPE whype;
    MockERC20 usdc;
    bytes32 marketId;

    address owner = makeAddr("owner");
    address guardian = makeAddr("guardian");
    address relayer = makeAddr("relayer");

    uint256 matcherPk = 0xA11CE;
    address matcherAddr;
    uint256 alicePk = 0xA1;
    uint256 bobPk = 0xB0B;
    uint256 carolPk = 0xCA201;
    address alice;
    address bob;
    address carol;

    uint256 constant ONE = 1e18; // 1 WHYPE
    uint256 constant USD = 1e6; // 1 USDC
    uint64 nextBatch = 1;
    uint256 saltCounter;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        matcherAddr = vm.addr(matcherPk);
        alice = vm.addr(alicePk);
        bob = vm.addr(bobPk);
        carol = vm.addr(carolPk);

        whype = new MockWHYPE();
        usdc = new MockERC20("USD Coin", "USDC", 6);

        registry = new MatcherRegistry(owner, guardian, 0);
        vault = new DarkPoolVault(owner, IWHYPE(address(whype)));
        settlement = new DarkPoolSettlement(owner, guardian, vault, registry);

        vm.startPrank(owner);
        vault.setSettlement(address(settlement));
        vault.setTokenAllowed(address(whype), true);
        vault.setTokenAllowed(address(usdc), true);
        settlement.setMarket(address(whype), address(usdc), true);
        registry.proposeMatcher(matcherAddr, bytes32(uint256(0xE11C)), bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
        registry.activateMatcher();
        vm.stopPrank();
        marketId = settlement.marketIdOf(address(whype), address(usdc));

        _fund(alice, 1_000 * ONE, 100_000 * USD);
        _fund(bob, 1_000 * ONE, 100_000 * USD);
        _fund(carol, 1_000 * ONE, 100_000 * USD);
    }

    function _fund(address who, uint256 h, uint256 u) internal {
        vm.deal(who, h);
        usdc.mint(who, u);
        vm.startPrank(who);
        vault.depositNative{value: h}();
        usdc.approve(address(vault), u);
        vault.deposit(address(usdc), u);
        vm.stopPrank();
    }

    // ── order builders ──

    /// @dev Sell `base` WHYPE for at least `quoteMin` USDC.
    function _sellBase(address maker, uint256 base, uint256 quoteMin) internal returns (OrderLib.Order memory o) {
        o = _order(maker, address(whype), address(usdc), base, quoteMin);
    }

    /// @dev Spend up to `quoteMax` USDC for at least `baseMin` WHYPE.
    function _buyBase(address maker, uint256 quoteMax, uint256 baseMin) internal returns (OrderLib.Order memory o) {
        o = _order(maker, address(usdc), address(whype), quoteMax, baseMin);
    }

    function _order(address maker, address sellT, address buyT, uint256 sellAmt, uint256 minBuy)
        internal
        returns (OrderLib.Order memory o)
    {
        o.maker = maker;
        o.sellToken = sellT;
        o.buyToken = buyT;
        o.sellAmount = uint128(sellAmt);
        o.minBuyAmount = uint128(minBuy);
        o.validAfter = 0;
        o.expiry = uint64(block.timestamp + 1 days);
        o.epoch = settlement.makerEpoch(maker);
        o.salt = keccak256(abi.encode("salt", ++saltCounter));
    }

    function _hashOrder(OrderLib.Order memory o) internal pure returns (bytes32) {
        bytes memory head =
            abi.encode(OrderLib.ORDER_TYPEHASH, o.maker, o.sellToken, o.buyToken, o.sellAmount, o.minBuyAmount, o.maxBuyAmount);
        bytes memory tail =
            abi.encode(o.minFillSell, o.maxFillPerBatch, o.minFillInterval, o.validAfter, o.expiry, o.epoch, o.counterparty, o.salt);
        return keccak256(bytes.concat(head, tail));
    }

    function _digest(bytes32 structHash) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", settlement.domainSeparator(), structHash));
    }

    function _sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _signOrder(uint256 pk, OrderLib.Order memory o) internal view returns (bytes memory) {
        return _sign(pk, _digest(_hashOrder(o)));
    }

    function _fill(uint256 pk, OrderLib.Order memory o, uint256 sellFilled, uint256 buyFilled)
        internal
        view
        returns (OrderLib.Fill memory f)
    {
        f.order = o;
        f.signature = _signOrder(pk, o);
        f.sellFilled = uint128(sellFilled);
        f.buyFilled = uint128(buyFilled);
    }

    function _batch(uint256 priceX18, OrderLib.Fill[] memory fills) internal returns (OrderLib.Batch memory b) {
        b.marketId = marketId;
        b.batchId = nextBatch++;
        b.priceX18 = priceX18;
        b.deadline = uint64(block.timestamp + 30);
        b.fills = fills;
    }

    function _batchStructHash(OrderLib.Batch memory b) internal pure returns (bytes32) {
        bytes32[] memory commits = new bytes32[](b.fills.length);
        for (uint256 i; i < b.fills.length; ++i) {
            commits[i] = keccak256(
                abi.encode(OrderLib.FILL_COMMIT_TYPEHASH, _hashOrder(b.fills[i].order), b.fills[i].sellFilled, b.fills[i].buyFilled)
            );
        }
        return keccak256(
            abi.encode(OrderLib.BATCH_TYPEHASH, b.marketId, b.batchId, b.priceX18, b.deadline, keccak256(abi.encodePacked(commits)))
        );
    }

    function _signBatch(uint256 pk, OrderLib.Batch memory b) internal view returns (bytes memory) {
        return _sign(pk, _digest(_batchStructHash(b)));
    }

    function _settle(OrderLib.Batch memory b) internal {
        bytes memory sig = _signBatch(matcherPk, b);
        vm.prank(relayer);
        settlement.settleBatch(b, sig);
    }

    function _two(OrderLib.Fill memory a, OrderLib.Fill memory b) internal pure returns (OrderLib.Fill[] memory f) {
        f = new OrderLib.Fill[](2);
        f[0] = a;
        f[1] = b;
    }

    function _bal(address who, address token) internal view returns (uint256) {
        return vault.balanceOf(who, token);
    }
}
