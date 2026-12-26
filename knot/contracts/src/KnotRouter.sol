// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {FullMath} from "v4-core/src/libraries/FullMath.sol";
import {FixedPoint96} from "v4-core/src/libraries/FixedPoint96.sol";
import {SafeCast} from "v4-core/src/libraries/SafeCast.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import {Currency} from "v4-core/src/types/Currency.sol";
import {BalanceDelta} from "v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {SafeTransferLib} from "solmate/src/utils/SafeTransferLib.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @title KnotRouter
/// @notice Minimal exact-input swaps and full-range liquidity for ETH / token v4 pools.
/// It keeps no balances between calls. Liquidity positions are recorded per user inside the
/// PoolManager, using the user's address as the position salt.
contract KnotRouter is IUnlockCallback {
    using StateLibrary for IPoolManager;
    using SafeCast for uint256;

    IPoolManager public immutable poolManager;

    enum Action {
        Swap,
        Quote,
        ModifyLiquidity
    }

    event LiquidityChanged(PoolId indexed poolId, address indexed provider, int256 liquidityDelta);

    error OnlyPoolManager();
    error Expired();
    error NotEthPool();
    error WrongEthValue();
    error ZeroAmount();
    error NotEnoughLiquidity();
    error TooLittleReceived(uint256 received, uint256 minimum);
    error SlippageExceeded(uint256 ethAmount, uint256 tokenAmount);
    error PoolNotInitialized();
    error QuoteResult(uint256 amountOut);

    constructor(IPoolManager _poolManager) {
        poolManager = _poolManager;
    }

    modifier checked(PoolKey calldata key, uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        if (!key.currency0.isAddressZero()) revert NotEthPool();
        _;
    }

    /// @param buyToken true for ETH -> token, false for token -> ETH
    function swapExactIn(PoolKey calldata key, bool buyToken, uint256 amountIn, uint256 minAmountOut, uint256 deadline)
        external
        payable
        checked(key, deadline)
        returns (uint256 amountOut)
    {
        if (amountIn == 0) revert ZeroAmount();
        if (msg.value != (buyToken ? amountIn : 0)) revert WrongEthValue();
        amountOut = abi.decode(
            poolManager.unlock(abi.encode(Action.Swap, msg.sender, abi.encode(key, buyToken, amountIn))), (uint256)
        );
        if (amountOut < minAmountOut) revert TooLittleReceived(amountOut, minAmountOut);
    }

    /// @notice Exact result of `swapExactIn` at the current state. Not a view because it simulates
    /// the swap and reverts it; call it with eth_call. Needs no balance or approval.
    function quoteExactIn(PoolKey calldata key, bool buyToken, uint256 amountIn) external returns (uint256 amountOut) {
        if (amountIn == 0) revert ZeroAmount();
        try poolManager.unlock(abi.encode(Action.Quote, msg.sender, abi.encode(key, buyToken, amountIn))) {
            assert(false);
        } catch (bytes memory reason) {
            if (reason.length == 36 && bytes4(reason) == QuoteResult.selector) {
                assembly ("memory-safe") {
                    amountOut := mload(add(reason, 0x24))
                }
            } else {
                assembly ("memory-safe") {
                    revert(add(reason, 0x20), mload(reason))
                }
            }
        }
    }

    /// @notice Add full-range liquidity. Uses as much of msg.value and `tokenMax` as the pool's
    /// price allows, and refunds the rest of the ETH.
    function addLiquidity(PoolKey calldata key, uint256 tokenMax, uint256 ethMin, uint256 tokenMin, uint256 deadline)
        external
        payable
        checked(key, deadline)
        returns (uint128 liquidity, uint256 ethUsed, uint256 tokenUsed)
    {
        (uint160 sqrtPrice,,,) = poolManager.getSlot0(key.toId());
        if (sqrtPrice == 0) revert PoolNotInitialized();
        liquidity = liquidityForAmounts(key.tickSpacing, sqrtPrice, msg.value, tokenMax);
        if (liquidity == 0) revert ZeroAmount();

        (BalanceDelta delta, BalanceDelta fees) = _modify(key, int256(uint256(liquidity)));
        // Fees already earned by this position come back in the same call. Slippage is checked on
        // the deposit itself, and only the net amount is charged.
        ethUsed = uint256(int256(fees.amount0()) - delta.amount0());
        tokenUsed = uint256(int256(fees.amount1()) - delta.amount1());
        if (ethUsed < ethMin || tokenUsed < tokenMin) revert SlippageExceeded(ethUsed, tokenUsed);
        uint256 ethPaid = delta.amount0() < 0 ? uint256(-int256(delta.amount0())) : 0;
        if (msg.value > ethPaid) SafeTransferLib.safeTransferETH(msg.sender, msg.value - ethPaid);
    }

    /// @notice Remove liquidity (or pass 0 to only collect fees). Pays out principal plus fees.
    function removeLiquidity(
        PoolKey calldata key,
        uint128 liquidity,
        uint256 ethMin,
        uint256 tokenMin,
        uint256 deadline
    ) external checked(key, deadline) returns (uint256 ethOut, uint256 tokenOut) {
        (BalanceDelta delta,) = _modify(key, -int256(uint256(liquidity)));
        ethOut = uint256(int256(delta.amount0()));
        tokenOut = uint256(int256(delta.amount1()));
        if (ethOut < ethMin || tokenOut < tokenMin) revert SlippageExceeded(ethOut, tokenOut);
    }

    /// @notice A user's full-range liquidity in a pool, as added through this router.
    function liquidityOf(PoolKey calldata key, address user) external view returns (uint128 liquidity) {
        (liquidity,,) = poolManager.getPositionInfo(
            key.toId(),
            address(this),
            TickMath.minUsableTick(key.tickSpacing),
            TickMath.maxUsableTick(key.tickSpacing),
            bytes32(uint256(uint160(user)))
        );
    }

    function liquidityForAmounts(int24 tickSpacing, uint160 sqrtPrice, uint256 ethAmount, uint256 tokenAmount)
        public
        pure
        returns (uint128)
    {
        uint160 lower = TickMath.getSqrtPriceAtTick(TickMath.minUsableTick(tickSpacing));
        uint160 upper = TickMath.getSqrtPriceAtTick(TickMath.maxUsableTick(tickSpacing));
        if (sqrtPrice <= lower || sqrtPrice >= upper) return 0;
        uint256 l0 = FullMath.mulDiv(ethAmount, FullMath.mulDiv(sqrtPrice, upper, FixedPoint96.Q96), upper - sqrtPrice);
        uint256 l1 = FullMath.mulDiv(tokenAmount, FixedPoint96.Q96, sqrtPrice - lower);
        return (l0 < l1 ? l0 : l1).toUint128();
    }

    // ---------------------------------------------------------------- internals

    function _modify(PoolKey calldata key, int256 liquidityDelta) internal returns (BalanceDelta, BalanceDelta) {
        emit LiquidityChanged(key.toId(), msg.sender, liquidityDelta);
        return abi.decode(
            poolManager.unlock(abi.encode(Action.ModifyLiquidity, msg.sender, abi.encode(key, liquidityDelta))),
            (BalanceDelta, BalanceDelta)
        );
    }

    function unlockCallback(bytes calldata raw) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        (Action action, address user, bytes memory data) = abi.decode(raw, (Action, address, bytes));

        if (action == Action.ModifyLiquidity) {
            (PoolKey memory k, int256 liquidityDelta) = abi.decode(data, (PoolKey, int256));
            (BalanceDelta d, BalanceDelta fees) = poolManager.modifyLiquidity(
                k,
                ModifyLiquidityParams({
                    tickLower: TickMath.minUsableTick(k.tickSpacing),
                    tickUpper: TickMath.maxUsableTick(k.tickSpacing),
                    liquidityDelta: liquidityDelta,
                    salt: bytes32(uint256(uint160(user)))
                }),
                ""
            );
            _resolve(k, user, d);
            return abi.encode(d, fees);
        }

        (PoolKey memory key, bool buyToken, uint256 amountIn) = abi.decode(data, (PoolKey, bool, uint256));
        BalanceDelta delta = poolManager.swap(
            key,
            SwapParams({
                zeroForOne: buyToken,
                amountSpecified: -amountIn.toInt256(),
                sqrtPriceLimitX96: buyToken ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            }),
            ""
        );
        int256 inDelta = buyToken ? delta.amount0() : delta.amount1();
        int256 outDelta = buyToken ? delta.amount1() : delta.amount0();
        if (inDelta != -int256(amountIn) || outDelta <= 0) revert NotEnoughLiquidity();
        if (action == Action.Quote) revert QuoteResult(uint256(outDelta));
        _resolve(key, user, delta);
        return abi.encode(uint256(outDelta));
    }

    function _resolve(PoolKey memory key, address user, BalanceDelta delta) internal {
        _resolveOne(key.currency0, user, delta.amount0());
        _resolveOne(key.currency1, user, delta.amount1());
    }

    function _resolveOne(Currency currency, address user, int256 amount) internal {
        if (amount > 0) {
            poolManager.take(currency, user, uint256(amount));
        } else if (amount < 0) {
            uint256 owed = uint256(-amount);
            if (currency.isAddressZero()) {
                poolManager.settle{value: owed}();
            } else {
                poolManager.sync(currency);
                SafeTransferLib.safeTransferFrom(ERC20(Currency.unwrap(currency)), user, address(poolManager), owed);
                poolManager.settle();
            }
        }
    }
}
