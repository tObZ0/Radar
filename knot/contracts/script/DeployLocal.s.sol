// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script} from "forge-std/Script.sol";
import {PoolManager} from "v4-core/src/PoolManager.sol";
import {KnotFactory} from "../src/KnotFactory.sol";
import {KnotRouter} from "../src/KnotRouter.sol";
import {KnotLens} from "../src/KnotLens.sol";
import {TestToken} from "../test/utils/TestToken.sol";

/// @notice Local chain only: deploys its own PoolManager and two mintable test tokens as well.
/// Writes the addresses to the website's .env.local.
contract DeployLocal is Script {
    function run() external {
        require(block.chainid == 31337, "local chain only");
        vm.startBroadcast();
        PoolManager pm = new PoolManager(msg.sender);
        KnotFactory factory = new KnotFactory(pm);
        KnotRouter router = new KnotRouter(pm);
        KnotLens lens = new KnotLens(factory);
        TestToken a = new TestToken("Local Test A", "TSTA", 18);
        TestToken b = new TestToken("Local Test B", "TSTB", 6);
        a.mint(msg.sender, 1_000_000e18);
        b.mint(msg.sender, 1_000_000e6);
        vm.stopBroadcast();

        string memory env = string.concat(
            "# Written by contracts/script/DeployLocal.s.sol\n",
            "VITE_CHAIN_ID=31337\n",
            "VITE_RPC_URL=http://127.0.0.1:8545\n",
            string.concat("VITE_FACTORY=", vm.toString(address(factory)), "\n"),
            string.concat("VITE_ROUTER=", vm.toString(address(router)), "\n"),
            string.concat("VITE_LENS=", vm.toString(address(lens)), "\n"),
            string.concat("VITE_LOCAL_TOKENS=", vm.toString(address(a)), ",", vm.toString(address(b)), "\n")
        );
        vm.writeFile("../web/.env.local", env);
    }
}
