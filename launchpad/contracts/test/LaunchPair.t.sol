// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {LaunchPair} from "../src/LaunchPair.sol";

contract MockToken is ERC20 {
    constructor() ERC20("M", "M") {
        _mint(msg.sender, 1e30);
    }
}

contract LaunchPairTest is Test {
    MockToken t;
    LaunchPair pair;
    address user = makeAddr("user");

    function setUp() public {
        t = new MockToken();
        pair = new LaunchPair(IERC20(address(t)));
        t.approve(address(pair), type(uint256).max);
        vm.deal(address(this), 1000 ether);
        pair.addLiquidity{value: 10 ether}(1e27, address(this), 0, block.timestamp);
        t.transfer(user, 1e27);
        vm.deal(user, 1000 ether);
        vm.prank(user);
        t.approve(address(pair), type(uint256).max);
    }

    receive() external payable {}

    function testFuzz_SwapNeverDecreasesK(uint96 nativeIn, uint96 tokenIn) public {
        nativeIn = uint96(bound(nativeIn, 1e9, 100 ether));
        tokenIn = uint96(bound(tokenIn, 1e9, 1e26));
        uint256 k0 = pair.reserveToken() * pair.reserveNative();
        vm.prank(user);
        pair.swapExactNativeForTokens{value: nativeIn}(0, user, block.timestamp);
        uint256 k1 = pair.reserveToken() * pair.reserveNative();
        assertGe(k1, k0);
        vm.prank(user);
        pair.swapExactTokensForNative(tokenIn, 0, user, block.timestamp);
        assertGe(pair.reserveToken() * pair.reserveNative(), k1);
        // internal reserves are always backed by real balances
        assertGe(t.balanceOf(address(pair)), pair.reserveToken());
        assertGe(address(pair).balance, pair.reserveNative());
    }

    function test_DonationDoesNotMovePrice() public {
        uint256 q = pair.quoteNativeIn(1 ether);
        t.transfer(address(pair), 1e26);
        assertEq(pair.quoteNativeIn(1 ether), q);
    }

    function test_SlippageAndDeadline() public {
        uint256 q = pair.quoteNativeIn(1 ether);
        vm.prank(user);
        vm.expectRevert(LaunchPair.InsufficientOutput.selector);
        pair.swapExactNativeForTokens{value: 1 ether}(q + 1, user, block.timestamp);
        vm.prank(user);
        vm.expectRevert(LaunchPair.Expired.selector);
        pair.swapExactNativeForTokens{value: 1 ether}(0, user, block.timestamp - 1);
    }

    function test_RemoveLiquidityProRata() public {
        uint256 shares = pair.balanceOf(address(this));
        (uint256 a, uint256 b) = pair.removeLiquidity(shares, address(this), 0, 0, block.timestamp);
        assertGt(a, 0);
        assertGt(b, 0);
        assertEq(pair.balanceOf(address(this)), 0);
        assertGt(pair.reserveNative(), 0); // minimum liquidity stays locked forever
    }
}
