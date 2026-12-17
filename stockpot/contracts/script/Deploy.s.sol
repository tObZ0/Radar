// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";
import {ISwapAdapter} from "../src/interfaces/ISwapAdapter.sol";
import {UniswapV3SwapAdapter, ISwapRouter02} from "../src/adapters/UniswapV3SwapAdapter.sol";

/// @notice Production deploy. Every external address comes from the environment; nothing is hard-coded.
///   OWNER, KEEPER, PROTOCOL_RECIPIENT      required
///   UNISWAP_V3_ROUTER, WETH               optional: deploys the swap adapter when both are set
///   VIRTUAL_ETH                           optional curve depth (wei), default 1.5 ether
/// Basket assets (Stock Token addresses + fee tiers) are listed afterwards with `vault.configureAsset`,
/// once each address is checked against Robinhood's official Stock Token list.
contract Deploy is Script {
    function run() external {
        address owner = vm.envAddress("OWNER");
        address keeper = vm.envAddress("KEEPER");
        address protocol = vm.envAddress("PROTOCOL_RECIPIENT");
        address router = vm.envOr("UNISWAP_V3_ROUTER", address(0));
        address weth = vm.envOr("WETH", address(0));

        vm.startBroadcast();
        StockpotVault vault = new StockpotVault(msg.sender);
        StockpotLaunchpad pad = new StockpotLaunchpad(msg.sender, IStockpotVault(address(vault)), protocol);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        vault.configureAsset(address(0), ISwapAdapter(address(0)), "", true, "ETH");
        uint256 vEth = vm.envOr("VIRTUAL_ETH", uint256(1.5 ether));
        if (vEth != 1.5 ether) pad.setCurve(vEth, pad.virtualToken());
        if (router != address(0) && weth != address(0)) {
            UniswapV3SwapAdapter adapter = new UniswapV3SwapAdapter(ISwapRouter02(router), weth);
            console.log("UniswapV3SwapAdapter", address(adapter));
        }
        if (owner != msg.sender) {
            vault.transferOwnership(owner); // Ownable2Step: owner must call acceptOwnership()
            pad.transferOwnership(owner);
        }
        vm.stopBroadcast();

        console.log("StockpotVault", address(vault));
        console.log("StockpotLaunchpad", address(pad));
    }
}
