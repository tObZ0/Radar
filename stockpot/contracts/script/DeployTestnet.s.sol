// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";
import {ISwapAdapter} from "../src/interfaces/ISwapAdapter.sol";
import {MockStockToken, MockSwapAdapter} from "../test/mocks/Mocks.sol";

/// @notice Robinhood Chain TESTNET only. Deploys the real launchpad and vault, plus clearly labelled
///         mock basket assets ("mNVDA" ...) filled by a fixed-price adapter, because verified testnet
///         Stock Token / Uniswap addresses are not configured. ETH is a real basket asset.
///         Real assets can be listed later with vault.configureAsset.
contract DeployTestnet is Script {
    function run() external {
        require(block.chainid == 46630, "Robinhood Chain testnet only");
        address keeper = vm.envOr("KEEPER", msg.sender);
        vm.startBroadcast();
        StockpotVault vault = new StockpotVault(msg.sender);
        StockpotLaunchpad pad = new StockpotLaunchpad(msg.sender, IStockpotVault(address(vault)), msg.sender);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        vault.configureAsset(address(0), ISwapAdapter(address(0)), "", true, "ETH");
        MockSwapAdapter adapter = new MockSwapAdapter();
        string[5] memory syms = ["mNVDA", "mTSLA", "mAAPL", "mMSFT", "mSPY"];
        uint256[5] memory perEth = [uint256(20e18), 10e18, 15e18, 7e18, 5e18];
        for (uint256 i; i < syms.length; ++i) {
            MockStockToken t = new MockStockToken(syms[i]);
            adapter.setRate(address(t), perEth[i]);
            vault.configureAsset(address(t), ISwapAdapter(address(adapter)), "", true, syms[i]);
            console.log(syms[i], address(t));
        }
        vm.stopBroadcast();
        console.log("StockpotVault", address(vault));
        console.log("StockpotLaunchpad", address(pad));
        console.log("MockSwapAdapter", address(adapter));
    }
}
