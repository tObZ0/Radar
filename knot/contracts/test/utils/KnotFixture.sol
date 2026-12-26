// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {KnotFactory} from "../../src/KnotFactory.sol";
import {KnotHook} from "../../src/KnotHook.sol";
import {KnotRouter} from "../../src/KnotRouter.sol";
import {KnotLens} from "../../src/KnotLens.sol";
import {TestToken} from "./TestToken.sol";

abstract contract KnotFixture is Test {
    using StateLibrary for IPoolManager;

    uint160 internal constant ONE = 79228162514264337593543950336; // 1 token per ETH
    uint160 internal constant THOUSAND = 2505414483750479311864138015696; // 1000 tokens per ETH

    IPoolManager internal manager;
    KnotFactory internal factory;
    KnotRouter internal router;
    KnotLens internal lens;
    TestToken internal tokenA;
    TestToken internal tokenB;
    address internal alice = makeAddr("alice");

    function _deployKnotContracts(IPoolManager m) internal {
        manager = m;
        factory = new KnotFactory(m);
        router = new KnotRouter(m);
        lens = new KnotLens(factory);
        tokenA = new TestToken("Token A", "AAA", 18);
        tokenB = new TestToken("Token B", "BBB", 18);
        vm.deal(address(this), 10_000 ether);
        vm.deal(alice, 1000 ether);
        address[2] memory users = [address(this), alice];
        for (uint256 i; i < 2; i++) {
            tokenA.mint(users[i], 10_000_000 ether);
            tokenB.mint(users[i], 10_000_000 ether);
            vm.startPrank(users[i]);
            tokenA.approve(address(router), type(uint256).max);
            tokenB.approve(address(router), type(uint256).max);
            vm.stopPrank();
        }
    }

    function _params(uint16 share) internal view returns (KnotFactory.CreateParams memory) {
        return KnotFactory.CreateParams({
            tokenA: address(tokenA),
            tokenB: address(tokenB),
            feeShareBps: share,
            swapFee: 3000,
            poolBFee: 3000,
            sqrtPriceAX96: THOUSAND,
            sqrtPriceBX96: THOUSAND
        });
    }

    function _create(KnotFactory.CreateParams memory p) internal returns (KnotHook) {
        (bool found, bytes32 salt, address predicted) = factory.mineSalt(address(this), 0, 300_000);
        require(found, "no salt");
        KnotHook k = factory.createKnot(p, salt);
        assertEq(address(k), predicted);
        return k;
    }

    function _seed(PoolKey memory key, uint256 ethAmount) internal {
        router.addLiquidity{value: ethAmount}(key, ethAmount * 1000, 0, 0, block.timestamp);
    }

    function _buy(PoolKey memory key, uint256 amount) internal returns (uint256) {
        return router.swapExactIn{value: amount}(key, true, amount, 0, block.timestamp);
    }

    function _sell(PoolKey memory key, uint256 amount) internal returns (uint256) {
        return router.swapExactIn(key, false, amount, 0, block.timestamp);
    }

    /// @dev Everything the hook is owed must be backed by claims; it must never hold raw balances.
    function _assertHookClean(KnotHook k) internal view {
        assertEq(address(k).balance, 0);
        assertEq(tokenB.balanceOf(address(k)), 0);
        assertEq(address(router).balance, 0);
        assertEq(tokenA.balanceOf(address(router)), 0);
        assertEq(tokenB.balanceOf(address(router)), 0);
    }

    receive() external payable {}
}
