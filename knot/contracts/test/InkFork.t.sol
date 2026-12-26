// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {KnotHook} from "../src/KnotHook.sol";
import {KnotFixture} from "./utils/KnotFixture.sol";

/// @notice Runs against a fork of Ink mainnet and the real Uniswap v4 PoolManager there.
/// Skipped unless INK_RPC_URL is set. Nothing is broadcast.
contract InkForkTest is KnotFixture {
    // Published by Uniswap in the @uniswap/sdk-core package for chain 57073.
    address internal constant INK_POOL_MANAGER = 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32;

    function test_fork_fullFlowOnRealPoolManager() public {
        string memory rpc = vm.envOr("INK_RPC_URL", string(""));
        vm.skip(bytes(rpc).length == 0);
        vm.createSelectFork(rpc);
        assertEq(block.chainid, 57073);
        _deployKnotContracts(IPoolManager(INK_POOL_MANAGER));
        KnotHook k = _create(_params(2000));
        PoolKey memory a = k.poolKeyA();
        _seed(a, 10 ether);
        _seed(k.poolKeyB(), 10 ether);
        _buy(a, 1 ether);
        _sell(a, 100 ether);
        assertEq(k.totals().crossings, 2);
        assertGt(k.totals().liquidityAdded, 0);
        _assertHookClean(k);
    }
}
