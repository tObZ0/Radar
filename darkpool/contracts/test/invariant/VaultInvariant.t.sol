// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {Base} from "../utils/Base.t.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";
import {DarkPoolVault} from "../../src/DarkPoolVault.sol";
import {MockERC20, MockWHYPE} from "../mocks/Mocks.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @dev Drives random deposits, withdrawals and (honest or adversarial) batches.
contract Handler is Test {
    Base internal t;
    DarkPoolVault internal vault;
    DarkPoolSettlement internal settlement;
    MockWHYPE internal whype;
    MockERC20 internal usdc;
    uint256[3] internal pks = [uint256(0xA1), 0xB0B, 0xCA201];
    uint256 internal matcherPk = 0xA11CE;
    uint64 internal batchId = 1_000;
    uint256 internal salt;

    bytes32[] public orderHashes;
    mapping(bytes32 => uint256) public sellAmountOf;
    uint256 public settledBatches;
    uint256 public honestEligible; // honest batches whose makers had sufficient vault balance
    uint256 public honestSettled;

    constructor(DarkPoolVault v, DarkPoolSettlement s, MockWHYPE w, MockERC20 u) {
        vault = v;
        settlement = s;
        whype = w;
        usdc = u;
    }

    function actor(uint256 i) public view returns (address) {
        return vm.addr(pks[i % 3]);
    }

    function deposit(uint256 who, uint256 amt, bool native) external {
        address a = actor(who);
        if (native) {
            amt = bound(amt, 1, 100 ether);
            vm.deal(a, amt);
            vm.prank(a);
            vault.depositNative{value: amt}();
        } else {
            amt = bound(amt, 1, 1e12);
            usdc.mint(a, amt);
            vm.startPrank(a);
            usdc.approve(address(vault), amt);
            vault.deposit(address(usdc), amt);
            vm.stopPrank();
        }
    }

    function withdraw(uint256 who, uint256 amt, bool native) external {
        address a = actor(who);
        address token = native ? address(whype) : address(usdc);
        uint256 bal = vault.balanceOf(a, token);
        if (bal == 0) return;
        amt = bound(amt, 1, bal);
        vm.prank(a);
        vault.withdraw(token, amt, a);
    }

    function trade(uint256 seller, uint256 buyer, uint256 baseAmt, uint256 priceX18, uint256 skew) external {
        uint256 si = seller % 3;
        uint256 bi = buyer % 3;
        if (si == bi) bi = (bi + 1) % 3;
        baseAmt = bound(baseAmt, 1e12, 10 ether);
        priceX18 = bound(priceX18, 1e5, 1e8);
        uint256 quote = Math.mulDiv(baseAmt, priceX18, 1e18);
        if (quote == 0) return;
        skew = bound(skew, 0, 2); // 0 = honest, 1 = buyer overcredited, 2 = seller overcredited

        OrderLib.Order memory s = _order(vm.addr(pks[si]), address(whype), address(usdc), baseAmt, 0);
        OrderLib.Order memory b = _order(vm.addr(pks[bi]), address(usdc), address(whype), quote, 0);
        OrderLib.Fill[] memory f = new OrderLib.Fill[](2);
        f[0] = _fill(pks[si], s, baseAmt, quote + (skew == 2 ? 1 : 0));
        f[1] = _fill(pks[bi], b, quote, baseAmt + (skew == 1 ? 1 : 0));

        OrderLib.Batch memory batch;
        batch.marketId = settlement.marketIdOf(address(whype), address(usdc));
        batch.batchId = ++batchId;
        batch.priceX18 = priceX18;
        batch.deadline = uint64(block.timestamp + 60);
        batch.fills = f;
        bytes memory sig = _signBatch(batch);
        bool funded = vault.balanceOf(s.maker, address(whype)) >= baseAmt && vault.balanceOf(b.maker, address(usdc)) >= quote;
        if (skew == 0 && funded) honestEligible++;
        (bool ok,) = address(settlement).call(abi.encodeCall(settlement.settleBatch, (batch, sig)));
        if (ok && skew != 0) revert("adversarial (unbalanced) batch settled");
        if (ok) {
            if (skew == 0) honestSettled++;
            settledBatches++;
            for (uint256 i; i < 2; ++i) {
                bytes32 h = _hash(f[i].order);
                orderHashes.push(h);
                sellAmountOf[h] = f[i].order.sellAmount;
            }
        }
    }

    function orderCount() external view returns (uint256) {
        return orderHashes.length;
    }

    // ── helpers duplicated from Base (handler is a separate contract) ──

    function _order(address maker, address sellT, address buyT, uint256 sellAmt, uint256 minBuy)
        internal
        returns (OrderLib.Order memory o)
    {
        o.maker = maker;
        o.sellToken = sellT;
        o.buyToken = buyT;
        o.sellAmount = uint128(sellAmt);
        o.minBuyAmount = uint128(minBuy);
        o.expiry = uint64(block.timestamp + 1 days);
        o.epoch = settlement.makerEpoch(maker);
        o.salt = keccak256(abi.encode(++salt));
    }

    function _hash(OrderLib.Order memory o) internal pure returns (bytes32) {
        bytes memory head =
            abi.encode(OrderLib.ORDER_TYPEHASH, o.maker, o.sellToken, o.buyToken, o.sellAmount, o.minBuyAmount, o.maxBuyAmount);
        bytes memory tail =
            abi.encode(o.minFillSell, o.maxFillPerBatch, o.minFillInterval, o.validAfter, o.expiry, o.epoch, o.counterparty, o.salt);
        return keccak256(bytes.concat(head, tail));
    }

    function _digest(bytes32 h) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", settlement.domainSeparator(), h));
    }

    function _fill(uint256 pk, OrderLib.Order memory o, uint256 sf, uint256 bf) internal view returns (OrderLib.Fill memory f) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, _digest(_hash(o)));
        f.order = o;
        f.signature = abi.encodePacked(r, s, v);
        f.sellFilled = uint128(sf);
        f.buyFilled = uint128(bf);
    }

    function _signBatch(OrderLib.Batch memory b) internal view returns (bytes memory) {
        bytes32[] memory c = new bytes32[](b.fills.length);
        for (uint256 i; i < c.length; ++i) {
            c[i] = keccak256(abi.encode(OrderLib.FILL_COMMIT_TYPEHASH, _hash(b.fills[i].order), b.fills[i].sellFilled, b.fills[i].buyFilled));
        }
        bytes32 sh = keccak256(abi.encode(OrderLib.BATCH_TYPEHASH, b.marketId, b.batchId, b.priceX18, b.deadline, keccak256(abi.encodePacked(c))));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(matcherPk, _digest(sh));
        return abi.encodePacked(r, s, v);
    }
}

contract VaultInvariantTest is Base {
    Handler handler;

    function setUp() public override {
        super.setUp();
        handler = new Handler(vault, settlement, whype, usdc);
        targetContract(address(handler));
    }

    /// Vault is always fully backed.
    function invariant_solvency() public view {
        assertLe(vault.totalInternal(address(usdc)), usdc.balanceOf(address(vault)));
        assertLe(vault.totalInternal(address(whype)), whype.balanceOf(address(vault)));
    }

    /// Internal accounting equals the sum of all holders' balances (no value minted or lost by settlement).
    function invariant_accountingMatchesBalances() public view {
        address[4] memory who = [alice, bob, carol, owner];
        uint256 sU;
        uint256 sH;
        for (uint256 i; i < who.length; ++i) {
            sU += vault.balanceOf(who[i], address(usdc));
            sH += vault.balanceOf(who[i], address(whype));
        }
        assertEq(sU, vault.totalInternal(address(usdc)));
        assertEq(sH, vault.totalInternal(address(whype)));
    }

    /// Liveness + non-vacuity: every honest, funded batch settles; no unbalanced batch ever does (checked in handler).
    function afterInvariant() public view {
        assertEq(handler.honestSettled(), handler.honestEligible(), "honest funded batch failed to settle");
    }

    /// No order is ever filled beyond its signed size.
    function invariant_noOverfill() public view {
        uint256 n = handler.orderCount();
        for (uint256 i; i < n; ++i) {
            bytes32 h = handler.orderHashes(i);
            (uint128 sold,,,) = settlement.orderState(h);
            assertLe(sold, handler.sellAmountOf(h));
        }
    }
}
