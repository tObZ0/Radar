// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IUniswapV2Router02Like {
    function factory() external view returns (address);
    function WETH() external view returns (address);
    function addLiquidity(address, address, uint256, uint256, uint256, uint256, address, uint256)
        external
        returns (uint256, uint256, uint256);
    function addLiquidityETH(address, uint256, uint256, uint256, address, uint256)
        external
        payable
        returns (uint256, uint256, uint256);
}

interface IUniswapV2FactoryLike {
    function getPair(address, address) external view returns (address);
}

interface ILaunchFactory {
    function owner() external view returns (address);
}

struct SaleParams {
    address quote; // address(0) = native
    uint256 price; // quote base units per 1 whole token
    uint256 softCap;
    uint256 hardCap;
    uint256 minContribution;
    uint256 maxContribution;
    uint64 start;
    uint64 end;
    bytes32 merkleRoot; // 0 = public sale
    uint16 liquidityBps; // share of net raise paired into liquidity
    uint64 lpLockDuration;
    uint16 tgeBps; // share of buyer tokens claimable at finalize
    uint64 vestDuration; // linear vesting for the rest
}
