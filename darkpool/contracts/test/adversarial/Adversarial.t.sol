// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Base} from "../utils/Base.t.sol";
import {OrderLib} from "../../src/libraries/OrderLib.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";
import {DarkPoolVault} from "../../src/DarkPoolVault.sol";
import {IDarkPoolVault} from "../../src/interfaces/IDarkPoolVault.sol";
import {IWHYPE} from "../../src/interfaces/IWHYPE.sol";
import {MatcherRegistry} from "../../src/MatcherRegistry.sol";
import {IMatcherRegistry} from "../../src/interfaces/IMatcherRegistry.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {
    FeeOnTransferToken, FalseReturnToken, ReentrantToken, ERC1271Wallet, MockERC20
} from "../mocks/Mocks.sol";

contract AdversarialTest is Base {
    uint256 constant PRICE = 40e6;

    function _pair() internal returns (OrderLib.Order memory s, OrderLib.Order memory b) {
        s = _sellBase(alice, 10 * ONE, 400 * USD);
        b = _buyBase(bob, 400 * USD, 10 * ONE);
    }

    // ── signatures ──

    function test_orderSignedByWrongKey_reverts() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Fill memory fs = _fill(carolPk, s, 10 * ONE, 400 * USD); // carol signs alice's order
        OrderLib.Batch memory batch = _batch(PRICE, _two(fs, _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.InvalidOrderSignature.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_malleableHighS_signature_rejected() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        (uint8 v, bytes32 r, bytes32 sv) = vm.sign(alicePk, _digest(_hashOrder(s)));
        // Flip to the equivalent high-s signature.
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        bytes32 highS = bytes32(n - uint256(sv));
        uint8 v2 = v == 27 ? 28 : 27;
        OrderLib.Fill memory fs = _fill(alicePk, s, 10 * ONE, 400 * USD);
        fs.signature = abi.encodePacked(r, highS, v2);
        OrderLib.Batch memory batch = _batch(PRICE, _two(fs, _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.InvalidOrderSignature.selector, _hashOrder(s)));
        settlement.settleBatch(batch, sig);
    }

    function test_tamperedOrderField_breaksSignature() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Fill memory fs = _fill(alicePk, s, 10 * ONE, 400 * USD);
        fs.order.minBuyAmount = 1; // attacker lowers the limit after signing
        OrderLib.Batch memory batch = _batch(PRICE, _two(fs, _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.InvalidOrderSignature.selector, _hashOrder(fs.order)));
        settlement.settleBatch(batch, sig);
    }

    function test_relayerTamperingFillAmounts_breaksMatcherSig() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 5 * ONE, 200 * USD), _fill(bobPk, b, 200 * USD, 5 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        batch.fills[0].sellFilled = uint128(10 * ONE);
        batch.fills[0].buyFilled = uint128(400 * USD);
        batch.fills[1].sellFilled = uint128(400 * USD);
        batch.fills[1].buyFilled = uint128(10 * ONE);
        vm.expectRevert(DarkPoolSettlement.InvalidMatcherSignature.selector);
        settlement.settleBatch(batch, sig);
    }

    function test_relayerTamperingPrice_breaksMatcherSig() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        batch.priceX18 = PRICE + 1;
        vm.expectRevert(DarkPoolSettlement.InvalidMatcherSignature.selector);
        settlement.settleBatch(batch, sig);
    }

    function test_batchSignedByNonMatcher_reverts() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(carolPk, batch);
        vm.expectRevert(DarkPoolSettlement.InvalidMatcherSignature.selector);
        settlement.settleBatch(batch, sig);
    }

    function test_revokedMatcher_haltsSettlement() public {
        vm.prank(guardian);
        registry.revokeMatcher();
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(DarkPoolSettlement.NoMatcher.selector);
        settlement.settleBatch(batch, sig);
    }

    function test_crossChainReplay_rejected() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        // Signatures produced for the current chain id (31337 in tests)...
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        // ...are invalid once the chain id differs (e.g. testnet 99801 vs mainnet 99901).
        vm.chainId(99901);
        vm.expectRevert(DarkPoolSettlement.InvalidMatcherSignature.selector);
        settlement.settleBatch(batch, sig);
    }

    function test_replayOnOtherDeployment_rejected() public {
        (OrderLib.Order memory s, OrderLib.Order memory b) = _pair();
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        DarkPoolSettlement other = new DarkPoolSettlement(owner, guardian, vault, registry);
        vm.prank(owner);
        other.setMarket(address(whype), address(usdc), true);
        vm.expectRevert(DarkPoolSettlement.InvalidMatcherSignature.selector);
        other.settleBatch(batch, sig);
    }

    // ── ERC-1271 smart wallets ──

    function test_erc1271Maker_canTrade() public {
        ERC1271Wallet wallet = new ERC1271Wallet(carol);
        usdc.mint(address(wallet), 1000 * USD);
        vm.startPrank(carol);
        wallet.exec(address(usdc), abi.encodeCall(usdc.approve, (address(vault), 1000 * USD)));
        wallet.exec(address(vault), abi.encodeCall(vault.deposit, (address(usdc), 1000 * USD)));
        vm.stopPrank();

        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(address(wallet), 400 * USD, 10 * ONE);
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(carolPk, b, 400 * USD, 10 * ONE))));
        assertEq(_bal(address(wallet), address(whype)), 10 * ONE);
    }

    function test_erc1271Maker_wrongOwnerSig_reverts() public {
        ERC1271Wallet wallet = new ERC1271Wallet(carol);
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(address(wallet), 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        vm.expectRevert(abi.encodeWithSelector(DarkPoolSettlement.InvalidOrderSignature.selector, _hashOrder(b)));
        settlement.settleBatch(batch, sig);
    }

    // ── solvency / griefing ──

    function test_insufficientVaultBalance_revertsWholeBatch() public {
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        OrderLib.Batch memory batch =
            _batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE)));
        bytes memory sig = _signBatch(matcherPk, batch);
        // Alice withdraws everything between matching and settlement.
        vm.startPrank(alice);
        vault.withdraw(address(whype), _bal(alice, address(whype)), alice);
        vm.stopPrank();
        uint256 bobU = _bal(bob, address(usdc));
        vm.expectRevert();
        settlement.settleBatch(batch, sig);
        assertEq(_bal(bob, address(usdc)), bobU, "no partial effects");
    }

    // ── vault: malicious tokens ──

    function test_feeOnTransferToken_depositRejected() public {
        FeeOnTransferToken t = new FeeOnTransferToken();
        vm.prank(owner);
        vault.setTokenAllowed(address(t), true);
        t.mint(alice, 100e18);
        vm.startPrank(alice);
        t.approve(address(vault), 100e18);
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.TransferAmountMismatch.selector, 100e18, 99e18));
        vault.deposit(address(t), 100e18);
        vm.stopPrank();
    }

    function test_falseReturnToken_depositRejected() public {
        FalseReturnToken t = new FalseReturnToken();
        vm.prank(owner);
        vault.setTokenAllowed(address(t), true);
        t.mint(alice, 100e18);
        vm.startPrank(alice);
        t.approve(address(vault), 100e18);
        vm.expectRevert();
        vault.deposit(address(t), 100e18);
        vm.stopPrank();
        assertEq(vault.balanceOf(alice, address(t)), 0);
    }

    function test_reentrantToken_cannotReenterVault() public {
        ReentrantToken t = new ReentrantToken();
        vm.prank(owner);
        vault.setTokenAllowed(address(t), true);
        t.mint(alice, 100e18);
        vm.startPrank(alice);
        t.approve(address(vault), 100e18);
        vault.deposit(address(t), 50e18);
        vm.stopPrank();
        // On the next transfer, the token re-enters withdraw() on behalf of itself.
        t.arm(address(vault), abi.encodeCall(vault.withdraw, (address(t), 1, address(t))));
        vm.prank(alice);
        vault.withdraw(address(t), 10e18, alice);
        assertTrue(t.attacked());
        assertFalse(t.reentrySucceeded(), "reentrancy must fail");
        assertEq(vault.balanceOf(alice, address(t)), 40e18);
    }

    function test_nonAllowlistedToken_depositRejected() public {
        MockERC20 t = new MockERC20("Fake USDC", "USDC", 6);
        t.mint(alice, 1e6);
        vm.startPrank(alice);
        t.approve(address(vault), 1e6);
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.TokenNotAllowed.selector, address(t)));
        vault.deposit(address(t), 1e6);
        vm.stopPrank();
    }

    function test_delistedToken_stillWithdrawable() public {
        vm.prank(owner);
        vault.setTokenAllowed(address(usdc), false);
        vm.prank(alice);
        vault.withdraw(address(usdc), 10 * USD, alice);
    }

    function test_applyMoves_onlySettlement() public {
        IDarkPoolVault.Move[] memory none = new IDarkPoolVault.Move[](0);
        IDarkPoolVault.Move[] memory credit = new IDarkPoolVault.Move[](1);
        credit[0] = IDarkPoolVault.Move(carol, address(usdc), 1e12);
        address[] memory tokens = new address[](1);
        tokens[0] = address(usdc);
        vm.prank(carol);
        vm.expectRevert(IDarkPoolVault.NotSettlement.selector);
        vault.applyMoves(tokens, none, credit);
    }

    function test_applyMoves_unbalancedRejected_evenFromSettlement() public {
        IDarkPoolVault.Move[] memory none = new IDarkPoolVault.Move[](0);
        IDarkPoolVault.Move[] memory credit = new IDarkPoolVault.Move[](1);
        credit[0] = IDarkPoolVault.Move(carol, address(usdc), 1e12);
        address[] memory tokens = new address[](1);
        tokens[0] = address(usdc);
        vm.prank(address(settlement));
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.UnbalancedMoves.selector, address(usdc)));
        vault.applyMoves(tokens, none, credit);
    }

    function test_setSettlement_onlyOnce() public {
        vm.prank(owner);
        vm.expectRevert(IDarkPoolVault.SettlementAlreadySet.selector);
        vault.setSettlement(address(0xdead));
    }

    function test_withdraw_moreThanBalance_reverts() public {
        uint256 bal = _bal(alice, address(usdc));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.InsufficientBalance.selector, alice, address(usdc), bal, bal + 1));
        vault.withdraw(address(usdc), bal + 1, alice);
    }

    function test_withdrawNative_unwraps() public {
        uint256 before = alice.balance;
        vm.prank(alice);
        vault.withdrawNative(3 * ONE, payable(alice));
        assertEq(alice.balance, before + 3 * ONE);
    }

    function test_vault_rejectsStrayNative() public {
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        assertFalse(ok);
    }

    // ── registry ──

    function test_registry_rotationDelay() public {
        MatcherRegistry r = new MatcherRegistry(owner, guardian, 2 days);
        vm.prank(owner);
        r.proposeMatcher(carol, bytes32(uint256(1)), bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
        vm.expectRevert();
        r.activateMatcher();
        vm.warp(block.timestamp + 2 days);
        r.activateMatcher();
        assertEq(r.signer(), carol);
    }

    function test_registry_attestedRequiresMeasurement() public {
        vm.prank(owner);
        vm.expectRevert(MatcherRegistry.MeasurementRequired.selector);
        registry.proposeMatcher(carol, bytes32(uint256(1)), bytes32(0), IMatcherRegistry.TrustMode.Attested);
    }

    function test_registry_operatorModeCannotClaimMeasurement() public {
        vm.prank(owner);
        vm.expectRevert(MatcherRegistry.InvalidMode.selector);
        registry.proposeMatcher(carol, bytes32(uint256(1)), bytes32(uint256(2)), IMatcherRegistry.TrustMode.OperatorTrusted);
    }

    function test_registry_onlyOwnerProposes_onlyGuardianRevokes() public {
        vm.prank(carol);
        vm.expectRevert();
        registry.proposeMatcher(carol, bytes32(uint256(1)), bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
        vm.prank(carol);
        vm.expectRevert(MatcherRegistry.NotGuardian.selector);
        registry.revokeMatcher();
    }

    // ── guarded launch: deposit caps ──

    function test_depositCap_blocksExcess_butNotWithdrawOrSettlement() public {
        uint256 total = vault.totalInternal(address(usdc)); // read before prank
        vm.prank(owner);
        vault.setDepositCap(address(usdc), total + 100 * USD);
        usdc.mint(alice, 1_000 * USD);
        vm.startPrank(alice);
        usdc.approve(address(vault), type(uint256).max);
        vault.deposit(address(usdc), 100 * USD); // exactly at the cap
        vm.expectRevert(abi.encodeWithSelector(IDarkPoolVault.DepositCapExceeded.selector, address(usdc), total + 100 * USD));
        vault.deposit(address(usdc), 1);
        vault.withdraw(address(usdc), 50 * USD, alice); // withdrawals unaffected
        vault.deposit(address(usdc), 50 * USD); // room freed by the withdrawal
        vm.stopPrank();
        // Settlement still works at the cap (it does not change totals).
        OrderLib.Order memory s = _sellBase(alice, 10 * ONE, 400 * USD);
        OrderLib.Order memory b = _buyBase(bob, 400 * USD, 10 * ONE);
        _settle(_batch(PRICE, _two(_fill(alicePk, s, 10 * ONE, 400 * USD), _fill(bobPk, b, 400 * USD, 10 * ONE))));
    }

    function test_depositCap_appliesToNativeDeposits() public {
        uint256 cap = vault.totalInternal(address(whype)) + 1 ether;
        vm.prank(owner);
        vault.setDepositCap(address(whype), cap);
        vm.deal(alice, 2 ether);
        vm.startPrank(alice);
        vm.expectRevert();
        vault.depositNative{value: 2 ether}();
        vault.depositNative{value: 1 ether}();
        vm.stopPrank();
    }

    function test_depositCap_onlyOwner() public {
        vm.prank(carol);
        vm.expectRevert();
        vault.setDepositCap(address(usdc), 1);
    }
}
