// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {KnotFactory} from "../src/KnotFactory.sol";
import {KnotRouter} from "../src/KnotRouter.sol";
import {KnotLens} from "../src/KnotLens.sol";

/// @notice Deploys KNOT against an existing Uniswap v4 PoolManager, given by POOL_MANAGER.
contract Deploy is Script {
    function run() external {
        address pm = vm.envAddress("POOL_MANAGER");
        require(pm.code.length > 0, "POOL_MANAGER has no code on this chain");
        vm.startBroadcast();
        KnotFactory factory = new KnotFactory(IPoolManager(pm));
        KnotRouter router = new KnotRouter(IPoolManager(pm));
        KnotLens lens = new KnotLens(factory);
        vm.stopBroadcast();

        console2.log("Put these in knot/web/.env.local:");
        console2.log(string.concat("VITE_CHAIN_ID=", vm.toString(block.chainid)));
        console2.log(string.concat("VITE_FACTORY=", vm.toString(address(factory))));
        console2.log(string.concat("VITE_ROUTER=", vm.toString(address(router))));
        console2.log(string.concat("VITE_LENS=", vm.toString(address(lens))));
    }
}
