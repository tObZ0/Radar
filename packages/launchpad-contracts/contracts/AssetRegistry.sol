// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Allow-list of quote assets a launch may raise in. address(0) = native gas token (HYPE on Elysium).
/// Assets are only enabled after their deployment, liquidity and bridge status are verified off-chain.
contract AssetRegistry is Ownable {
    struct Asset {
        bool enabled;
        uint8 decimals;
        string symbol;
    }

    mapping(address => Asset) public assets;
    address[] public assetList;

    event AssetSet(address indexed token, bool enabled, uint8 decimals, string symbol);

    constructor(address owner_) Ownable(owner_) {}

    function setAsset(address token, bool enabled, uint8 decimals, string calldata symbol) external onlyOwner {
        if (bytes(assets[token].symbol).length == 0) assetList.push(token);
        assets[token] = Asset(enabled, decimals, symbol);
        emit AssetSet(token, enabled, decimals, symbol);
    }

    function isEnabled(address token) external view returns (bool) {
        return assets[token].enabled;
    }

    function allAssets() external view returns (address[] memory) {
        return assetList;
    }
}
