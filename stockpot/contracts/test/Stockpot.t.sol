// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {TeamVesting} from "../src/TeamVesting.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";
import {ISwapAdapter} from "../src/interfaces/ISwapAdapter.sol";
import {IGraduator} from "../src/interfaces/IGraduator.sol";
import {MockStockToken, MockSwapAdapter, MockGraduator, RejectEth} from "./mocks/Mocks.sol";

contract StockpotTest is Test {
    StockpotVault vault;
    StockpotLaunchpad pad;
    MockSwapAdapter adapter;
    MockStockToken nvda;
    MockStockToken tsla;

    address owner = makeAddr("owner");
    address keeper = makeAddr("keeper");
    address protocol = makeAddr("protocol");
    address creator = makeAddr("creator");
    address treasury = makeAddr("treasury");
    address team = makeAddr("team");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        vault = new StockpotVault(owner);
        pad = new StockpotLaunchpad(owner, IStockpotVault(address(vault)), protocol);
        adapter = new MockSwapAdapter();
        nvda = new MockStockToken("NVDA");
        tsla = new MockStockToken("TSLA");
        adapter.setRate(address(nvda), 20e18); // 20 NVDA per ETH
        adapter.setRate(address(tsla), 10e18);

        vm.startPrank(owner);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        vault.configureAsset(address(nvda), ISwapAdapter(address(adapter)), "", true, "NVDA");
        vault.configureAsset(address(tsla), ISwapAdapter(address(adapter)), "", true, "TSLA");
        vault.configureAsset(address(0), ISwapAdapter(address(0)), "", true, "ETH");
        vm.stopPrank();

        vm.deal(creator, 100 ether);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function _params(uint16 teamBps) internal view returns (StockpotLaunchpad.LaunchParams memory p) {
        address[] memory assets = new address[](3);
        assets[0] = address(nvda);
        assets[1] = address(tsla);
        assets[2] = address(0);
        uint16[] memory w = new uint16[](3);
        w[0] = 5_000;
        w[1] = 3_000;
        w[2] = 2_000;
        p = StockpotLaunchpad.LaunchParams({
            name: "Relay Network",
            symbol: "RELAY",
            metadataURI: "ipfs://relay",
            treasury: treasury,
            teamBps: teamBps,
            teamBeneficiary: team,
            teamCliff: 90 days,
            teamDuration: 365 days,
            basketAssets: assets,
            basketWeightsBps: w
        });
    }

    function _launch(uint16 teamBps) internal returns (address token) {
        vm.prank(creator);
        token = pad.launch(_params(teamBps), 0);
    }

    // ------------------------------------------------------------- launch

    function test_launch_setsPortfolioVestingAndCurve() public {
        address token = _launch(500);
        StockpotLaunchpad.Launch memory l = pad.launchOf(token);
        assertEq(l.creator, creator);
        assertEq(l.treasury, treasury);
        assertEq(l.curveSupply, 1_000_000_000 ether - 200_000_000 ether - 50_000_000 ether);
        assertEq(IERC20(token).balanceOf(l.vesting), 50_000_000 ether);
        assertEq(IERC20(token).balanceOf(address(pad)), 950_000_000 ether);
        assertEq(TeamVesting(payable(l.vesting)).owner(), team);

        (address[] memory a, uint16[] memory w) = vault.portfolioOf(token);
        assertEq(a.length, 3);
        assertEq(a[0], address(nvda));
        assertEq(w[0], 5_000);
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
        p.basketWeightsBps[0] = 4_000; // sums to 9000
        vm.prank(creator);
        vm.expectRevert(StockpotVault.BadPortfolio.selector);
        pad.launch(p, 0);

        p = _params(0);
        p.basketAssets[1] = address(0xBEEF);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(StockpotVault.AssetDisabled.selector, address(0xBEEF)));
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

    function _round(address token, address[] memory r, uint256[] memory s) internal {
        uint256[] memory mins = new uint256[](3);
        vm.prank(keeper);
        vault.executeRound(token, r, s, mins);
    }

    function test_round_paysBasketProRata() public {
        address token = _launch(0);
        _fillPot(token);
        uint256 pot = vault.potBalance(token);
        assertEq(pot, 0.014 ether);

        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = bob;
        uint256[] memory s = new uint256[](2);
        s[0] = 3;
        s[1] = 1;
        uint256 bobEth = bob.balance;
        _round(token, r, s);

        // NVDA: 50% of 0.014 ETH at 20/ETH = 0.14 NVDA; alice 3/4
        assertEq(nvda.balanceOf(alice), 0.105 ether);
        assertEq(nvda.balanceOf(bob), 0.035 ether);
        // TSLA: 30% at 10/ETH = 0.042
        assertEq(tsla.balanceOf(alice) + tsla.balanceOf(bob), 0.042 ether);
        // ETH: 20% = 0.0028 ETH; bob 1/4
        assertEq(bob.balance - bobEth, 0.0007 ether);
        assertEq(vault.potBalance(token), 0);
        assertEq(vault.roundCount(token), 1);
        assertEq(address(vault).balance, 0);
    }

    function test_round_restrictedHolderCanClaimElsewhere() public {
        address token = _launch(0);
        _fillPot(token);
        nvda.setBlocked(bob, true);
        RejectEth rejector = new RejectEth();

        address[] memory r = new address[](2);
        r[0] = bob;
        r[1] = address(rejector);
        uint256[] memory s = new uint256[](2);
        s[0] = 1;
        s[1] = 1;
        _round(token, r, s);

        assertEq(nvda.balanceOf(bob), 0);
        assertEq(vault.claimable(address(nvda), bob), 0.07 ether);
        assertGt(tsla.balanceOf(bob), 0); // other assets still delivered
        assertEq(vault.claimable(address(0), address(rejector)), 0.0014 ether);

        address bobColdWallet = makeAddr("bobCold");
        vm.prank(bob);
        vault.claim(address(nvda), bobColdWallet);
        assertEq(nvda.balanceOf(bobColdWallet), 0.07 ether);
        assertEq(vault.totalClaimable(address(nvda)), 0);
    }

    function test_round_guards() public {
        address token = _launch(0);
        address[] memory r = new address[](1);
        r[0] = alice;
        uint256[] memory s = new uint256[](1);
        s[0] = 1;
        uint256[] memory mins = new uint256[](3);

        vm.prank(alice);
        vm.expectRevert(StockpotVault.NotKeeper.selector);
        vault.executeRound(token, r, s, mins);

        vm.prank(keeper);
        vm.expectRevert(StockpotVault.EmptyPot.selector);
        vault.executeRound(token, r, s, mins);

        _fillPot(token);
        _round(token, r, s);
        _fillPot(token);
        vm.prank(keeper);
        vm.expectRevert();
        vault.executeRound(token, r, s, mins); // too soon

        vm.warp(block.timestamp + 55 minutes);
        mins[0] = type(uint256).max;
        vm.prank(keeper);
        vm.expectRevert();
        vault.executeRound(token, r, s, mins); // slippage

        mins[0] = 0;
        vm.prank(keeper);
        vault.executeRound(token, r, s, mins);
        assertEq(vault.roundCount(token), 2);
    }

    function test_round_rejectsTooManyRecipients() public {
        address token = _launch(0);
        _fillPot(token);
        address[] memory r = new address[](101);
        uint256[] memory s = new uint256[](101);
        for (uint256 i; i < 101; ++i) {
            r[i] = address(uint160(i + 1));
            s[i] = 1;
        }
        uint256[] memory mins = new uint256[](3);
        vm.prank(keeper);
        vm.expectRevert(StockpotVault.BadRecipients.selector);
        vault.executeRound(token, r, s, mins);
    }

    function test_round_100holdersGas() public {
        address token = _launch(0);
        _fillPot(token);
        address[] memory r = new address[](100);
        uint256[] memory s = new uint256[](100);
        for (uint256 i; i < 100; ++i) {
            r[i] = address(uint160(0x1000 + i));
            s[i] = 100 - i;
        }
        uint256 g = gasleft();
        _round(token, r, s);
        uint256 used = g - gasleft();
        emit log_named_uint("gas for 100 holders x 3 assets", used);
        assertLt(used, 15_000_000);
    }
}
