// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {ShieldedAddressRegistry} from "../src/ShieldedAddressRegistry.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";

/// @notice Robinhood Chain TESTNET only. Pair it with a payout desk running against Zcash testnet (taddr/ztestsapling
///         addresses), never mainnet ZEC.
///   KEEPER, PAYOUT_DESK        optional, default to the deployer
///   DESK_ENCRYPTION_KEY        optional desk P-256 public key (0x04...)
contract DeployTestnet is Script {
    function run() external {
        require(block.chainid == 46630, "Robinhood Chain testnet only");
        address keeper = vm.envOr("KEEPER", msg.sender);
        address desk = vm.envOr("PAYOUT_DESK", msg.sender);
        bytes memory deskKey = vm.envOr("DESK_ENCRYPTION_KEY", bytes(""));
        vm.startBroadcast();
        StockpotVault vault = new StockpotVault(msg.sender, desk);
        StockpotLaunchpad pad = new StockpotLaunchpad(msg.sender, IStockpotVault(address(vault)), msg.sender);
        ShieldedAddressRegistry registry = new ShieldedAddressRegistry(msg.sender);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        if (deskKey.length > 0) registry.setEncryptionKey(deskKey);
        vm.stopBroadcast();
        console.log("StockpotVault", address(vault));
        console.log("StockpotLaunchpad", address(pad));
        console.log("ShieldedAddressRegistry", address(registry));
    }
}
