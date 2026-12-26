// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";

/// @notice Everything a hook needs at construction. Read back from the factory so that the hook's
/// init code is constant and its CREATE2 address depends only on the salt.
struct KnotParameters {
    IPoolManager poolManager;
    address creator;
    address tokenA;
    address tokenB;
    /// Share of the swap fee that crosses to pool B, in basis points (2000 = 20%).
    uint16 feeShareBps;
    /// Total fee a trader pays in pool A, in pips (3000 = 0.30%).
    uint24 swapFee;
    int24 tickSpacingA;
    /// Fee tier of the paired ETH/token B pool, in pips.
    uint24 poolBFee;
    int24 tickSpacingB;
}

/// @notice Running totals for a knot. ETH amounts are wei.
struct KnotTotals {
    uint128 volumeEth;
    uint128 feeTakenEth;
    uint128 ethMoved;
    uint128 tokenBBought;
    uint128 liquidityAdded;
    uint64 crossings;
    uint64 swaps;
}

interface IKnotParameters {
    function parameters() external view returns (KnotParameters memory);
}
