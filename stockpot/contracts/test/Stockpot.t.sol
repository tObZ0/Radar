// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {TeamVesting} from "../src/TeamVesting.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";
import {ShieldedAddressRegistry} from "../src/ShieldedAddressRegistry.sol";
import {IGraduator} from "../src/interfaces/IGraduator.sol";
import {MockGraduator, RejectEth} from "./mocks/Mocks.sol";

contract StockpotTest is Test {
    StockpotVault vault;
    StockpotLaunchpad pad;
    ShieldedAddressRegistry registry;

    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    address desk = makeAddr("zecPayoutDesk");
    address protocol = makeAddr("protocol");
    address creator = makeAddr("creator");
    address treasury = makeAddr("treasury");
    address team = makeAddr("team");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    bytes32 constant ROOT = keccak256("allocations");
    bytes32 constant RECEIPT = keccak256("payments");

    function setUp() public {
        vault = new StockpotVault(owner, desk);
        pad = new StockpotLaunchpad(owner, IStockpotVault(address(vault)), protocol);
        registry = new ShieldedAddressRegistry(owner);

        vm.startPrank(owner);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        vm.stopPrank();

        vm.deal(creator, 100 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function _params(uint16 teamBps) internal view returns (StockpotLaunchpad.LaunchParams memory p) {
        p = StockpotLaunchpad.LaunchParams({
            name: "Relay Network",
            symbol: "RELAY",
            metadataURI: "ipfs://relay",
            treasury: treasury,
            teamBps: teamBps,
            teamBeneficiary: team,
            teamCliff: 90 days,
            teamDuration: 365 days
        });
    }

    function _launch(uint16 teamBps) internal returns (address token) {
        vm.prank(creator);
        token = pad.launch(_params(teamBps), 0);
    }

    // ------------------------------------------------------------- launch

    function test_launch_registersPotVestingAndCurve() public {
        address token = _launch(500);
        StockpotLaunchpad.Launch memory l = pad.launchOf(token);
        assertEq(l.creator, creator);
        assertEq(l.treasury, treasury);
        assertEq(l.curveSupply, 1_000_000_000 ether - 200_000_000 ether - 50_000_000 ether);
        assertEq(IERC20(token).balanceOf(l.vesting), 50_000_000 ether);
        assertEq(IERC20(token).balanceOf(address(pad)), 950_000_000 ether);
        assertEq(TeamVesting(payable(l.vesting)).owner(), team);

        assertTrue(vault.isPot(token));
        assertEq(pad.tokenCount(), 1);
    }

    function test_teamTokensLockedUntilCliff() public {
        address token = _launch(1_000);
        TeamVesting v = TeamVesting(payable(pad.launchOf(token).vesting));
        vm.warp(block.timestamp + 89 days);
        assertEq(v.releasable(token), 0);
        vm.warp(block.timestamp + 365 days);
        v.release(token);
        assertEq(IERC20(token).balanceOf(team), 100_000_000 ether);
    }

    function test_launch_rejectsBadParams() public {
        StockpotLaunchpad.LaunchParams memory p = _params(1_001);
        vm.prank(creator);
        vm.expectRevert(StockpotLaunchpad.BadParams.selector);
        pad.launch(p, 0);

        p = _params(500);
        p.teamDuration = 30 days;
        vm.prank(creator);
        vm.expectRevert(StockpotLaunchpad.BadParams.selector);
        pad.launch(p, 0);

        p = _params(0);
        p.treasury = address(0);
        vm.prank(creator);
        vm.expectRevert(StockpotLaunchpad.BadParams.selector);
        pad.launch(p, 0);
    }

    function test_launch_withInitialBuy() public {
        vm.prank(creator);
        address token = pad.launch{value: 1 ether}(_params(0), 1);
        assertGt(IERC20(token).balanceOf(creator), 0);
    }

    // -------------------------------------------------------------- trade

    function test_buy_routesFees() public {
        address token = _launch(0);
        vm.prank(alice);
        uint256 out = pad.buy{value: 1 ether}(token, 0);
        assertEq(IERC20(token).balanceOf(alice), out);

        // 1% fee = 0.01 ETH; no platform pot yet, so platform share goes to holders
        assertEq(vault.potBalance(token), 0.007 ether);
        assertEq(pad.pendingWithdrawal(treasury), 0.002 ether);
        assertEq(pad.pendingWithdrawal(protocol), 0.001 ether);
        assertEq(pad.launchOf(token).realEth, 0.99 ether);

        vm.prank(treasury);
        pad.withdraw();
        assertEq(treasury.balance, 0.002 ether);
    }

    function test_platformPotGetsItsShare() public {
        address potToken = _launch(0);
        vm.prank(owner);
        pad.setPlatformPot(potToken);
        address token = _launch(0);
        vm.prank(alice);
        pad.buy{value: 1 ether}(token, 0);
        assertEq(vault.potBalance(token), 0.005 ether);
        assertEq(vault.potBalance(potToken), 0.002 ether);

        // trading $POT itself does not pay a platform cut to itself
        vm.prank(bob);
        pad.buy{value: 1 ether}(potToken, 0);
        assertEq(vault.potBalance(potToken), 0.002 ether + 0.007 ether);
    }

    function test_buySell_roundTripOnlyLosesFees() public {
        address token = _launch(0);
        uint256 start = alice.balance;
        vm.startPrank(alice);
        uint256 out = pad.buy{value: 2 ether}(token, 0);
        IERC20(token).approve(address(pad), out);
        pad.sell(token, out, 0);
        vm.stopPrank();
        uint256 lost = start - alice.balance;
        // ~1% on the way in and ~1% on the way out
        assertApproxEqRel(lost, 0.0398 ether, 0.01e18);
        assertLe(pad.launchOf(token).realEth, 10); // only rounding dust remains
    }

    function test_quotesMatchExecution() public {
        address token = _launch(0);
        (uint256 q,) = pad.quoteBuy(token, 3 ether);
        vm.prank(alice);
        uint256 out = pad.buy{value: 3 ether}(token, 0);
        assertEq(q, out);
        (uint256 qs,) = pad.quoteSell(token, out / 2);
        vm.startPrank(alice);
        IERC20(token).approve(address(pad), out);
        uint256 net = pad.sell(token, out / 2, 0);
        vm.stopPrank();
        assertEq(qs, net);
    }

    function test_slippageProtection() public {
        address token = _launch(0);
        (uint256 q,) = pad.quoteBuy(token, 1 ether);
        vm.prank(bob);
        pad.buy{value: 1 ether}(token, 0); // front-run
        vm.prank(alice);
        vm.expectRevert();
        pad.buy{value: 1 ether}(token, q);
    }

    function testFuzz_curveStaysSolvent(uint96 a, uint96 b, uint8 sellPct) public {
        address token = _launch(0);
        uint256 va = bound(a, 0.001 ether, 50 ether);
        uint256 vb = bound(b, 0.001 ether, 50 ether);
        vm.deal(alice, va);
        vm.deal(bob, vb);
        vm.prank(alice);
        uint256 outA = pad.buy{value: va}(token, 0);
        if (pad.launchOf(token).tokensSold == pad.launchOf(token).curveSupply) return;
        vm.prank(bob);
        try pad.buy{value: vb}(token, 0) {} catch {}

        uint256 sellAmt = (outA * bound(sellPct, 1, 100)) / 100;
        vm.startPrank(alice);
        IERC20(token).approve(address(pad), sellAmt);
        uint256 net = pad.sell(token, sellAmt, 0);
        vm.stopPrank();
        assertLe(net, va + vb, "cannot extract more than was paid in");

        StockpotLaunchpad.Launch memory l = pad.launchOf(token);
        uint256 owed = l.realEth + pad.pendingWithdrawal(treasury) + pad.pendingWithdrawal(protocol);
        assertGe(address(pad).balance, owed, "launchpad solvent");
    }

    // ---------------------------------------------------------- graduation

    function test_sellOut_graduatesAndRefunds() public {
        MockGraduator g = new MockGraduator();
        vm.prank(owner);
        pad.setGraduator(IGraduator(address(g)));
        address token = _launch(0);

        vm.deal(alice, 1_000 ether);
        uint256 before = alice.balance;
        vm.prank(alice);
        pad.buy{value: 100 ether}(token, 0);
        StockpotLaunchpad.Launch memory l = pad.launchOf(token);
        assertTrue(l.migrated);
        assertEq(IERC20(token).balanceOf(alice), l.curveSupply);
        assertEq(IERC20(token).balanceOf(address(g)), 200_000_000 ether);
        // 1.5 * 1073 / 273 - 1.5 ≈ 4.3956 ETH reaches the curve
        assertApproxEqRel(g.lastEth(), 4.3956 ether, 0.001e18);
        uint256 spent = before - alice.balance;
        assertApproxEqRel(spent, (g.lastEth() * 10_000) / 9_900, 0.0001e18);

        vm.prank(bob);
        vm.expectRevert(StockpotLaunchpad.AlreadyMigrated.selector);
        pad.buy{value: 1 ether}(token, 0);
    }

    function test_soldOutWithoutGraduator_stillSellable_thenMigrate() public {
        address token = _launch(0);
        vm.deal(alice, 1_000 ether);
        vm.prank(alice);
        pad.buy{value: 100 ether}(token, 0);
        vm.prank(bob);
        vm.expectRevert(StockpotLaunchpad.SoldOut.selector);
        pad.buy{value: 1 ether}(token, 0);

        vm.expectRevert(StockpotLaunchpad.NotReady.selector);
        pad.migrate(token);

        MockGraduator g = new MockGraduator();
        vm.prank(owner);
        pad.setGraduator(IGraduator(address(g)));
        pad.migrate(token);
        assertTrue(pad.launchOf(token).migrated);
    }

    // --------------------------------------------------------------- rounds

    function _fillPot(address token) internal {
        vm.prank(alice);
        pad.buy{value: 2 ether}(token, 0); // pot gets 0.014 ETH
    }

    function test_round_settlesPotToZecDesk() public {
        address token = _launch(0);
        _fillPot(token);
        assertEq(vault.potBalance(token), 0.014 ether);

        vm.prank(keeper);
        vault.executeRound(token, ROOT, 2);

        assertEq(desk.balance, 0.014 ether);
        assertEq(vault.potBalance(token), 0);
        assertEq(address(vault).balance, 0);
        assertEq(vault.roundCount(token), 1);
        assertEq(vault.totalSettledEth(token), 0.014 ether);
        StockpotVault.Round memory r = vault.roundOf(token, 1);
        assertEq(r.eth, 0.014 ether);
        assertEq(r.allocationRoot, ROOT);
        assertEq(r.recipients, 2);
        assertEq(r.zecPaidZat, 0);
    }

    function test_round_zecReceipts() public {
        address token = _launch(0);
        _fillPot(token);
        vm.prank(keeper);
        vault.executeRound(token, ROOT, 2);

        vm.prank(alice);
        vm.expectRevert(StockpotVault.NotDesk.selector);
        vault.confirmZecPayout(token, 1, 1e8, 1, RECEIPT);

        vm.prank(desk);
        vm.expectRevert(StockpotVault.BadRound.selector);
        vault.confirmZecPayout(token, 2, 1e8, 1, RECEIPT); // round does not exist

        vm.prank(desk);
        vault.confirmZecPayout(token, 1, 0.3e8, 1, RECEIPT);
        // a holder who registered late is paid in a second batch
        vm.prank(keeper);
        vault.confirmZecPayout(token, 1, 0.1e8, 1, keccak256("late"));

        StockpotVault.Round memory r = vault.roundOf(token, 1);
        assertEq(r.zecPaidZat, 0.4e8);
        assertEq(r.receipts, 2);
        assertEq(vault.totalZecPaidZat(token), 0.4e8);
    }

    function test_round_guards() public {
        address token = _launch(0);

        vm.prank(alice);
        vm.expectRevert(StockpotVault.NotKeeper.selector);
        vault.executeRound(token, ROOT, 1);

        vm.prank(keeper);
        vm.expectRevert(StockpotVault.EmptyPot.selector);
        vault.executeRound(token, ROOT, 1);

        _fillPot(token);
        vm.startPrank(keeper);
        vm.expectRevert(StockpotVault.BadRound.selector);
        vault.executeRound(token, ROOT, 0);
        vm.expectRevert(StockpotVault.BadRound.selector);
        vault.executeRound(token, ROOT, 101); // top 100 only
        vm.expectRevert(StockpotVault.BadRound.selector);
        vault.executeRound(token, bytes32(0), 1);

        vault.executeRound(token, ROOT, 1);
        vm.stopPrank();
        _fillPot(token);
        vm.prank(keeper);
        vm.expectRevert();
        vault.executeRound(token, ROOT, 1); // too soon

        vm.warp(block.timestamp + 55 minutes);
        vm.prank(keeper);
        vault.executeRound(token, ROOT, 1);
        assertEq(vault.roundCount(token), 2);
    }

    function test_round_unknownPotRejectsDeposits() public {
        vm.prank(alice);
        vm.expectRevert(StockpotVault.UnknownPot.selector);
        vault.deposit{value: 1 ether}(address(0xBEEF));
    }

    function test_round_revertsWhenDeskRejectsEth() public {
        RejectEth rejector = new RejectEth();
        StockpotVault v = new StockpotVault(owner, address(rejector));
        vm.startPrank(owner);
        v.setKeeper(keeper, true);
        v.setPot(address(0xA11CE), true);
        vm.stopPrank();
        vm.prank(alice);
        v.deposit{value: 1 ether}(address(0xA11CE));
        vm.prank(keeper);
        vm.expectRevert(StockpotVault.EthTransferFailed.selector);
        v.executeRound(address(0xA11CE), ROOT, 1);
        assertEq(v.potBalance(address(0xA11CE)), 1 ether); // nothing lost
    }

    function test_deskChangeIsDelayed() public {
        address newDesk = makeAddr("newDesk");
        vm.prank(alice);
        vm.expectRevert();
        vault.proposePayoutDesk(newDesk);

        vm.startPrank(owner);
        vault.proposePayoutDesk(newDesk);
        vm.expectRevert();
        vault.applyPayoutDesk();
        vm.warp(block.timestamp + 2 days);
        vault.applyPayoutDesk();
        vm.stopPrank();
        assertEq(vault.payoutDesk(), newDesk);
    }

    // ------------------------------------------------------------ registry

    function _sealed(uint256 len) internal pure returns (bytes memory b) {
        b = new bytes(len);
        b[0] = 0x01;
    }

    function _deskKey() internal pure returns (bytes memory k) {
        k = new bytes(65);
        k[0] = 0x04;
    }

    function test_registry_storesOnlySealedAddresses() public {
        vm.prank(alice);
        vm.expectRevert(ShieldedAddressRegistry.NoEncryptionKey.selector);
        registry.setShieldedAddress(_sealed(200));

        vm.prank(owner);
        registry.setEncryptionKey(_deskKey());

        vm.startPrank(alice);
        vm.expectRevert(ShieldedAddressRegistry.BadSealedAddress.selector);
        registry.setShieldedAddress(_sealed(100)); // too short to hold a shielded address
        vm.expectRevert(ShieldedAddressRegistry.BadSealedAddress.selector);
        registry.setShieldedAddress(new bytes(200)); // wrong version byte

        registry.setShieldedAddress(_sealed(200));
        assertTrue(registry.isRegistered(alice));
        ShieldedAddressRegistry.Entry memory e = registry.entryOf(alice);
        assertEq(e.keyVersion, 1);
        assertEq(e.sealedAddress.length, 200);

        registry.clearShieldedAddress();
        assertFalse(registry.isRegistered(alice));
        vm.stopPrank();
    }

    function test_registry_keyRules() public {
        vm.prank(alice);
        vm.expectRevert();
        registry.setEncryptionKey(_deskKey());

        vm.startPrank(owner);
        vm.expectRevert(ShieldedAddressRegistry.BadKey.selector);
        registry.setEncryptionKey(new bytes(65)); // not an uncompressed point
        registry.setEncryptionKey(_deskKey());
        registry.setEncryptionKey(_deskKey());
        vm.stopPrank();
        assertEq(registry.keyVersion(), 2);
    }
}
