// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {StockpotVault} from "../src/StockpotVault.sol";
import {StockpotLaunchpad} from "../src/StockpotLaunchpad.sol";
import {IStockpotVault} from "../src/interfaces/IStockpotVault.sol";
import {ISwapAdapter} from "../src/interfaces/ISwapAdapter.sol";
import {MockStockToken, MockSwapAdapter} from "../test/mocks/Mocks.sol";

/// @notice Local/anvil demo: mock Stock Tokens with a fixed-price swap adapter, so the full
///         launch -> trade -> hourly round loop can be exercised without a live DEX.
///         Never deploy this to a public network.
contract DeployLocal is Script {
    function run() external {
        require(block.chainid == 31337, "local only");
        address keeper = vm.envOr("KEEPER", msg.sender);
        vm.startBroadcast();
        StockpotVault vault = new StockpotVault(msg.sender);
        StockpotLaunchpad pad = new StockpotLaunchpad(msg.sender, IStockpotVault(address(vault)), msg.sender);
        vault.setLaunchpad(address(pad));
        vault.setKeeper(keeper, true);
        MockSwapAdapter adapter = new MockSwapAdapter();

        string[5] memory syms = ["NVDA", "TSLA", "AAPL", "MSFT", "SPY"];
        uint256[5] memory perEth = [uint256(20e18), 10e18, 15e18, 7e18, 5e18];
        for (uint256 i; i < syms.length; ++i) {
            MockStockToken t = new MockStockToken(syms[i]);
            adapter.setRate(address(t), perEth[i]);
            vault.configureAsset(address(t), ISwapAdapter(address(adapter)), "", true, syms[i]);
            console.log(syms[i], address(t));
        }
        vault.configureAsset(address(0), ISwapAdapter(address(0)), "", true, "ETH");
        vm.stopBroadcast();

        console.log("StockpotVault", address(vault));
        console.log("StockpotLaunchpad", address(pad));
    }
}
