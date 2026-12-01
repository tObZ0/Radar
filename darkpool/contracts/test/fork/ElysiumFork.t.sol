// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {DarkPoolVault} from "../../src/DarkPoolVault.sol";
import {DarkPoolSettlement} from "../../src/DarkPoolSettlement.sol";
import {MatcherRegistry} from "../../src/MatcherRegistry.sol";
import {IWHYPE} from "../../src/interfaces/IWHYPE.sol";

/// @notice Runs against a fork of live Elysium mainnet (chain 99901) with the canonical WHYPE/USDC
///         from https://elysium.kinetiq.xyz/docs/contract-addresses. Skipped when ELYSIUM_RPC_URL is unset.
contract ElysiumForkTest is Test {
    address constant WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address constant USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_fork_chainAndCanonicalTokens() public view {
        assertEq(block.chainid, 99901);
        assertEq(IERC20Metadata(WHYPE).symbol(), "WHYPE");
        assertEq(IERC20Metadata(WHYPE).decimals(), 18);
        assertEq(IERC20Metadata(USDC).symbol(), "USDC");
        assertEq(IERC20Metadata(USDC).decimals(), 6);
    }

    function test_fork_nativeDepositWithdraw_realWHYPE() public {
        address owner = makeAddr("owner");
        MatcherRegistry reg = new MatcherRegistry(owner, owner, 0);
        DarkPoolVault vault = new DarkPoolVault(owner, IWHYPE(WHYPE));
        DarkPoolSettlement s = new DarkPoolSettlement(owner, owner, vault, reg);
        vm.startPrank(owner);
        vault.setSettlement(address(s));
        vault.setTokenAllowed(WHYPE, true);
        vm.stopPrank();

        address user = makeAddr("user");
        vm.deal(user, 5 ether);
        vm.prank(user);
        vault.depositNative{value: 2 ether}();
        assertEq(vault.balanceOf(user, WHYPE), 2 ether);
        assertEq(IWHYPE(WHYPE).balanceOf(address(vault)), 2 ether);

        vm.prank(user);
        vault.withdrawNative(1 ether, payable(user));
        assertEq(user.balance, 4 ether);
        assertEq(vault.balanceOf(user, WHYPE), 1 ether);
    }
}
