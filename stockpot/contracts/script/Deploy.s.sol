// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {ShieldedAddressRegistry} from "../src/ShieldedAddressRegistry.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";

/// @notice Production deploy. Every external address comes from the environment; nothing is hard-coded.
///   OWNER, KEEPER, PROTOCOL_RECIPIENT     required
///   PAYOUT_DESK                           required: the ZEC payout desk's Robinhood Chain address (receives
///                                         each round's ETH and converts it to shielded ZEC payouts)
///   DESK_ENCRYPTION_KEY                   optional: the desk's P-256 public key (65 bytes hex, 0x04...), so
///                                         holders can register shielded addresses right away
///   VIRTUAL_ETH                           optional curve depth (wei), default 1.5 ether
contract Deploy is Script {
    function run() external {
        address owner = vm.envAddress("OWNER");
        address keeper = vm.envAddress("KEEPER");
        address protocol = vm.envAddress("PROTOCOL_RECIPIENT");
        address desk = vm.envAddress("PAYOUT_DESK");
        bytes memory deskKey = vm.envOr("DESK_ENCRYPTION_KEY", bytes(""));

        vm.startBroadcast();
        StockpotVault vault = new StockpotVault(msg.sender, desk);
        StockpotLaunchpad pad = new StockpotLaunchpad(msg.sender, IStockpotVault(address(vault)), protocol);
        ShieldedAddressRegistry registry = new ShieldedAddressRegistry(msg.sender);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        if (deskKey.length > 0) registry.setEncryptionKey(deskKey);
        uint256 vEth = vm.envOr("VIRTUAL_ETH", uint256(1.5 ether));
        if (vEth != 1.5 ether) pad.setCurve(vEth, pad.virtualToken());
        if (owner != msg.sender) {
            // Ownable2Step: the owner must call acceptOwnership() on each contract
            vault.transferOwnership(owner);
            pad.transferOwnership(owner);
            registry.transferOwnership(owner);
        }
        vm.stopBroadcast();

        console.log("StockpotVault", address(vault));
        console.log("StockpotLaunchpad", address(pad));
        console.log("ShieldedAddressRegistry", address(registry));
    }
}
