// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {ShieldedPool} from "../src/ShieldedPool.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {LaunchDeployer, ILaunchDeployer} from "../src/LaunchDeployer.sol";

/// Deploys the full protocol. On Elysium, link the canonical PoseidonT3:
///   forge script script/Deploy.s.sol --rpc-url $ELYSIUM_RPC_URL --broadcast \
///     --libraries poseidon-solidity/PoseidonT3.sol:PoseidonT3:0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93
/// No admin keys are created; every parameter is immutable.
contract Deploy is Script {
    function run() external {
        uint256[] memory denoms = new uint256[](3);
        denoms[0] = 1 ether;
        denoms[1] = 10 ether;
        denoms[2] = 100 ether;
        uint64 minLock = uint64(vm.envOr("MIN_LOCK_SECONDS", uint256(7 days)));
        uint64 maxLock = uint64(vm.envOr("MAX_LOCK_SECONDS", uint256(365 days)));

        vm.startBroadcast();
        address sender = msg.sender;
        uint64 startBlock = uint64(block.number);
        SemaphoreVerifier verifier = new SemaphoreVerifier();
        uint64 n = vm.getNonce(sender);
        // pools (3) + deployer (1) come first; the launchpad is the 5th contract from here
        address predicted = vm.computeCreateAddress(sender, n + denoms.length + 1);
        address[] memory pools = new address[](denoms.length);
        for (uint256 i; i < denoms.length; ++i) {
            pools[i] = address(new ShieldedPool(ISemaphoreVerifier(address(verifier)), denoms[i], predicted));
        }
        LaunchDeployer deployer = new LaunchDeployer(predicted);
        Launchpad lp = new Launchpad(ILaunchDeployer(address(deployer)), pools, 1000, 2500, minLock, maxLock);
        vm.stopBroadcast();
        require(address(lp) == predicted, "launchpad address prediction failed");

        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "startBlock", startBlock);
        vm.serializeAddress(k, "verifier", address(verifier));
        vm.serializeAddress(k, "deployer", address(deployer));
        vm.serializeAddress(k, "pools", pools);
        string memory json = vm.serializeAddress(k, "launchpad", address(lp));
        string memory path = string.concat("deployments/", vm.toString(block.chainid), vm.envOr("DEPLOYMENT_SUFFIX", string("")), ".json");
        vm.writeJson(json, path);
        console2.log("Launchpad", address(lp));
    }
}
