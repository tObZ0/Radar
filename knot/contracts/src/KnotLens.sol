// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {SqrtPriceMath} from "v4-core/src/libraries/SqrtPriceMath.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {KnotFactory} from "./KnotFactory.sol";
import {KnotHook} from "./KnotHook.sol";
import {KnotTotals} from "./KnotTypes.sol";

/// @title KnotLens
/// @notice Read-only helper for the website: one call returns everything about a knot.
contract KnotLens {
    using StateLibrary for IPoolManager;

    struct PoolView {
        PoolKey key;
        PoolId id;
        uint160 sqrtPriceX96;
        int24 tick;
        /// Liquidity active at the current price.
        uint128 liquidity;
    }

    struct KnotView {
        address knot;
        address creator;
        address tokenA;
        address tokenB;
        uint16 feeShareBps;
        uint24 swapFee;
        uint24 lpFee;
        uint24 crossFee;
        uint256 createdAt;
        uint256 createdBlock;
        uint256 lastEventBlock;
        PoolView poolA;
        PoolView poolB;
        KnotTotals totals;
        /// Waiting for the next crossing.
        uint256 heldEth;
        uint256 heldTokenB;
        /// What the hook's own pool B positions are worth right now, excluding uncollected LP fees.
        uint256 ownedEth;
        uint256 ownedTokenB;
    }

    KnotFactory public immutable factory;
    IPoolManager public immutable poolManager;

    error NotAKnot(address knot);

    constructor(KnotFactory _factory) {
        factory = _factory;
        poolManager = _factory.poolManager();
    }

    function getKnots(uint256 offset, uint256 limit) external view returns (uint256 count, KnotView[] memory views) {
        count = factory.knotCount();
        address[] memory page = factory.knots(offset, limit);
        views = new KnotView[](page.length);
        for (uint256 i; i < page.length; i++) {
            views[i] = _view(KnotHook(page[i]));
        }
    }

    function getKnot(address knot) external view returns (KnotView memory) {
        if (!factory.isKnot(knot)) revert NotAKnot(knot);
        return _view(KnotHook(knot));
    }

    /// @notice State of the standard (hookless) ETH / token pool for a fee tier. sqrtPrice is 0 if it does not exist.
    function getStandardPool(address token, uint24 fee) external view returns (PoolView memory) {
        return _pool(
            PoolKey(
                Currency.wrap(address(0)), Currency.wrap(token), fee, factory.tickSpacingFor(fee), IHooks(address(0))
            )
        );
    }

    function _pool(PoolKey memory key) internal view returns (PoolView memory p) {
        p.key = key;
        p.id = key.toId();
        (p.sqrtPriceX96, p.tick,,) = poolManager.getSlot0(p.id);
        p.liquidity = poolManager.getLiquidity(p.id);
    }

    function _view(KnotHook k) internal view returns (KnotView memory v) {
        v.knot = address(k);
        v.creator = k.creator();
        v.tokenA = k.tokenA();
        v.tokenB = k.tokenB();
        v.feeShareBps = k.feeShareBps();
        v.swapFee = k.swapFee();
        v.lpFee = k.lpFee();
        v.crossFee = k.crossFee();
        v.createdAt = k.createdAt();
        v.createdBlock = k.createdBlock();
        v.lastEventBlock = k.lastEventBlock();
        v.poolA = _pool(k.poolKeyA());
        v.poolB = _pool(k.poolKeyB());
        v.totals = k.totals();
        (v.heldEth, v.heldTokenB) = k.held();

        int24[] memory ticks = k.positionTicks();
        int24 lower = TickMath.minUsableTick(v.poolB.key.tickSpacing);
        uint160 sqrtLower = TickMath.getSqrtPriceAtTick(lower);
        uint160 price = v.poolB.sqrtPriceX96;
        for (uint256 i; i < ticks.length; i++) {
            (uint128 l,,) = poolManager.getPositionInfo(v.poolB.id, address(k), lower, ticks[i], 0);
            uint160 sqrtUpper = TickMath.getSqrtPriceAtTick(ticks[i]);
            uint160 mid = price < sqrtLower ? sqrtLower : price > sqrtUpper ? sqrtUpper : price;
            v.ownedEth += SqrtPriceMath.getAmount0Delta(mid, sqrtUpper, l, false);
            v.ownedTokenB += SqrtPriceMath.getAmount1Delta(sqrtLower, mid, l, false);
        }
    }
}
