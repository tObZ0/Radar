// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "../utils/Base.t.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";
import {DarkPoolVault} from "../../src/DarkPoolVault.sol";
import {MatcherRegistry} from "../../src/MatcherRegistry.sol";
import {IMatcherRegistry} from "../../src/interfaces/IMatcherRegistry.sol";
import {IDarkPoolVault} from "../../src/interfaces/IDarkPoolVault.sol";
import {IWHYPE} from "../../src/interfaces/IWHYPE.sol";

/// @notice Admin, constructor and edge-branch coverage.
contract AdminTest is Base {
    uint256 constant PRICE = 40e6;

    function test_constructors_rejectZeroAddresses() public {
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        new DarkPoolSettlement(owner, address(0), vault, registry);
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        new DarkPoolSettlement(owner, guardian, IDarkPoolVault(address(0)), registry);
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        new DarkPoolSettlement(owner, guardian, vault, IMatcherRegistry(address(0)));
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        new DarkPoolVault(owner, IWHYPE(address(0)));
        vm.expectRevert(MatcherRegistry.ZeroAddress.selector);
        new MatcherRegistry(owner, address(0), 0);
        vm.expectRevert(); // OZ Ownable: zero owner
        new DarkPoolVault(address(0), IWHYPE(address(whype)));
    }

    function test_settlementAdmin_branches() public {
        vm.startPrank(owner);
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        settlement.setMarket(address(0), address(usdc), true);
        vm.expectRevert(DarkPoolSettlement.InvalidMarket.selector);
        settlement.setMarket(address(usdc), address(usdc), true);
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        settlement.setFee(1, address(0));
        vm.expectRevert(DarkPoolSettlement.ZeroAddress.selector);
        settlement.setGuardian(address(0));
        settlement.setGuardian(carol);
        settlement.pause(); // owner may pause too
        settlement.unpause();
        vm.stopPrank();
        assertEq(settlement.guardian(), carol);
        vm.prank(bob);
        vm.expectRevert(DarkPoolSettlement.NotGuardian.selector);
        settlement.pause();
        vm.prank(bob);
        vm.expectRevert();
        settlement.setMarket(address(1), address(2), true);
    }

    function test_vaultAdmin_branches() public {
        vm.startPrank(owner);
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        vault.setTokenAllowed(address(0), true);
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        vault.setDepositCap(address(0), 1);
        vm.stopPrank();
        DarkPoolVault fresh = new DarkPoolVault(owner, IWHYPE(address(whype)));
        vm.prank(owner);
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        fresh.setSettlement(address(0));
        vm.startPrank(alice);
        vm.expectRevert(IDarkPoolVault.ZeroAmount.selector);
        vault.deposit(address(usdc), 0);
        vm.expectRevert(IDarkPoolVault.ZeroAmount.selector);
        vault.depositNative{value: 0}();
        vm.expectRevert(IDarkPoolVault.ZeroAmount.selector);
        vault.withdraw(address(usdc), 0, alice);
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        vault.withdraw(address(usdc), 1, address(0));
        vm.expectRevert(IDarkPoolVault.ZeroAmount.selector);
        vault.withdrawNative(0, payable(alice));
        vm.expectRevert(IDarkPoolVault.ZeroAddress.selector);
        vault.withdrawNative(1, payable(address(0)));
        vm.stopPrank();
    }

    function test_nativeDeposit_rejectedWhenWhypeDelisted() public {
        vm.prank(owner);
        vault.setTokenAllowed(address(whype), false);
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.TokenNotAllowed.selector, address(whype)));
        vault.depositNative{value: 1 ether}();
    }

    function test_withdrawNative_toRejectingContract_reverts() public {
        vm.prank(alice);
        vm.expectRevert(IDarkPoolVault.NativeTransferFailed.selector);
        vault.withdrawNative(1 ether, payable(address(settlement))); // settlement has no receive()
    }

    function test_registry_branches() public {
        vm.startPrank(owner);
        vm.expectRevert(MatcherRegistry.ZeroAddress.selector);
        registry.proposeMatcher(address(0), bytes32(uint256(1)), bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
        vm.expectRevert(MatcherRegistry.ZeroAddress.selector);
        registry.proposeMatcher(carol, bytes32(0), bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
        vm.expectRevert(MatcherRegistry.InvalidMode.selector);
        registry.proposeMatcher(carol, bytes32(uint256(1)), bytes32(0), IMatcherRegistry.TrustMode.None);
        vm.expectRevert(MatcherRegistry.ZeroAddress.selector);
        registry.setGuardian(address(0));
        registry.setGuardian(bob);
        vm.expectRevert(MatcherRegistry.NoPendingRotation.selector);
        registry.activateMatcher();
        // Attested mode with a measurement is accepted and reported.
        registry.proposeMatcher(carol, bytes32(uint256(7)), bytes32(uint256(9)), IMatcherRegistry.TrustMode.Attested);
        (IMatcherRegistry.MatcherConfig memory p,) = registry.pending();
        assertEq(uint8(p.mode), uint8(IMatcherRegistry.TrustMode.Attested));
        registry.activateMatcher();
        vm.stopPrank();
        IMatcherRegistry.MatcherConfig memory c = registry.current();
        assertEq(c.signer, carol);
        assertEq(c.measurement, bytes32(uint256(9)));
        vm.prank(owner); // owner can also revoke
        registry.revokeMatcher();
        assertEq(registry.signer(), address(0));
    }

    function test_batch_edgeBranches() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        // Empty batch
        OrderLib.Batch memory empty = _batch(PRICE, new OrderLib.Fill[](0));
        bytes memory sig = _signBatch(matcherPk, empty);
        vm.expectRevert(DarkPoolSettlement.EmptyBatch.selector);
        settlement.settleBatch(empty, sig);
        // Zero price
        OrderLib.Batch memory zp = _batch(0, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        sig = _signBatch(matcherPk, zp);
        vm.expectRevert(DarkPoolSettlement.ZeroPrice.selector);
        settlement.settleBatch(zp, sig);
        // Zero fill
        OrderLib.Batch memory zf = _batch(PRICE, _two(_fill(alicePk, s, 0, 0), _fill(bobPk, b, 0, 0)));
        sig = _signBatch(matcherPk, zf);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.ZeroFill.selector, _hashOrder(s)));
        settlement.settleBatch(zf, sig);
    }

    function test_otc_selfTrade_and_paused() public {
        OrderLib.Order memory a = _sellBase(alice, ONE, 40 * USD);
        a.counterparty = alice;
        OrderLib.Order memory a2 = _buyBase(alice, 40 * USD, ONE);
        a2.counterparty = alice;
        OrderLib.Fill memory fa = _fill(alicePk, a, ONE, 40 * USD);
        OrderLib.Fill memory fb = _fill(alicePk, a2, 40 * USD, ONE);
        vm.prank(alice);
        vm.expectRevert(DarkPoolSettlement.SelfTrade.selector);
        settlement.settleOtc(fa, fb);

        OrderLib.Order memory c = _buyBase(bob, 40 * USD, ONE);
        c.counterparty = alice;
        a.counterparty = bob;
        fa = _fill(alicePk, a, ONE, 40 * USD);
        fb = _fill(bobPk, c, 40 * USD, ONE);
        vm.prank(guardian);
        settlement.pause();
        vm.prank(alice);
        vm.expectRevert();
        settlement.settleOtc(fa, fb);
        vm.prank(owner);
        settlement.unpause();
        // OTC tokens must be inverse of each other.
        c.sellToken = address(whype);
        fb = _fill(bobPk, c, 40 * USD, ONE);
        vm.prank(alice);
        vm.expectRevert(DarkPoolSettlement.OtcMismatch.selector);
        settlement.settleOtc(fa, fb);
    }

    function test_views() public view {
        OrderLib.Order memory o;
        o.sellAmount = 5;
        assertEq(settlement.remaining(o), 5);
        bytes32[] memory none = new bytes32[](0);
        assertTrue(settlement.batchDigest(marketId, 1, PRICE, 1, none) != bytes32(0));
    }
}
