// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "v4-core/src/interfaces/IHooks.sol";
import {IUnlockCallback} from "v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/src/libraries/TickMath.sol";
import {FullMath} from "v4-core/src/libraries/FullMath.sol";
import {FixedPoint96} from "v4-core/src/libraries/FixedPoint96.sol";
import {SafeCast} from "v4-core/src/libraries/SafeCast.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {PoolId} from "v4-core/src/types/PoolId.sol";
import {Currency, CurrencyLibrary} from "v4-core/src/types/Currency.sol";
import {BalanceDelta} from "v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, BeforeSwapDeltaLibrary, toBeforeSwapDelta} from "v4-core/src/types/BeforeSwapDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "v4-core/src/types/PoolOperation.sol";
import {KnotParameters, KnotTotals, IKnotParameters} from "./KnotTypes.sol";

/// @title KnotHook
/// @notice One hook per knot. It is attached to pool A (ETH / token A) and holds liquidity in
/// pool B (ETH / token B, a standard pool without hooks).
///
/// Fees: a trader in pool A pays `swapFee` in total. The pool's own LP fee is set to
/// `swapFee * (1 - share)`, and this hook collects `swapFee * share`, always in ETH.
///
/// Crossing: inside the same swap, the ETH buys token B in pool B, and all of the token B bought
/// is added to pool B as a one-sided position directly below the current tick. The hook has no
/// withdraw function: that liquidity is permanent.
///
/// If pool B cannot take the crossing (no liquidity, price impact too high, ...), the ETH is held
/// as a PoolManager claim and retried on the next swap. Pool B can never block swaps in pool A.
contract KnotHook is IHooks, IUnlockCallback {
    using StateLibrary for IPoolManager;
    using SafeCast for uint256;

    uint160 public constant FLAGS = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG | Hooks.AFTER_SWAP_FLAG
        | Hooks.BEFORE_SWAP_RETURNS_DELTA_FLAG | Hooks.AFTER_SWAP_RETURNS_DELTA_FLAG;

    uint256 internal constant PIPS = 1_000_000;
    /// @dev A crossing may move pool B's sqrt price by at most 1% (about 2% in price).
    uint256 internal constant MAX_SQRT_PRICE_MOVE_BPS = 100;

    IPoolManager public immutable poolManager;
    address public immutable factory;
    address public immutable creator;
    address public immutable tokenA;
    address public immutable tokenB;
    uint16 public immutable feeShareBps;
    uint24 public immutable swapFee;
    /// @notice Part of the swap fee kept by pool A's liquidity providers, in pips.
    uint24 public immutable lpFee;
    /// @notice Part of the swap fee that crosses to pool B, in pips.
    uint24 public immutable crossFee;
    int24 public immutable tickSpacingA;
    uint24 public immutable poolBFee;
    int24 public immutable tickSpacingB;
    uint256 public immutable createdAt;
    uint256 public immutable createdBlock;

    KnotTotals internal _totals;
    /// @notice Block of the newest `Crossed` or `FeeHeld` event. Each event carries the previous
    /// one's block, so the full history can be walked without scanning a log range.
    uint256 public lastEventBlock;
    /// @notice Upper ticks of the positions this hook owns in pool B. The lower tick is always the
    /// minimum usable tick and the salt is always zero.
    int24[] internal _positionTicks;

    /// @notice A share of the swap fee crossed into pool B.
    event Crossed(
        address indexed sender,
        uint256 time,
        uint256 swapSize,
        uint256 feeTaken,
        uint256 ethSpent,
        uint256 amountBought,
        uint256 liquidityAdded,
        int24 tickUpper,
        uint256 previousEventBlock
    );
    /// @notice The fee was taken but pool B could not absorb it. It will be retried on the next swap.
    event FeeHeld(
        address indexed sender,
        uint256 time,
        uint256 swapSize,
        uint256 feeTaken,
        uint256 totalHeld,
        uint256 previousEventBlock
    );
    /// @notice LP fees earned by a hook-owned position were collected, to be used by the next crossing.
    event PositionFeesCollected(int24 tickUpper, uint256 ethAmount, uint256 tokenBAmount);

    error OnlyPoolManager();
    error OnlyFactory();
    error OnlySelf();
    error HookNotImplemented();
    error PartialFill();
    error CannotCross();
    error NotEnoughGasToCross();
    error UnknownPosition();

    struct Crossing {
        uint256 ethSpent;
        uint256 bought;
        uint256 liquidity;
        int24 tickUpper;
    }

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        _;
    }

    constructor() {
        KnotParameters memory p = IKnotParameters(msg.sender).parameters();
        factory = msg.sender;
        poolManager = p.poolManager;
        creator = p.creator;
        tokenA = p.tokenA;
        tokenB = p.tokenB;
        feeShareBps = p.feeShareBps;
        swapFee = p.swapFee;
        crossFee = uint24(uint256(p.swapFee) * p.feeShareBps / 10_000);
        lpFee = p.swapFee - uint24(uint256(p.swapFee) * p.feeShareBps / 10_000);
        tickSpacingA = p.tickSpacingA;
        poolBFee = p.poolBFee;
        tickSpacingB = p.tickSpacingB;
        createdAt = block.timestamp;
        createdBlock = block.number;

        Hooks.validateHookPermissions(
            this,
            Hooks.Permissions({
                beforeInitialize: true,
                afterInitialize: false,
                beforeAddLiquidity: false,
                afterAddLiquidity: false,
                beforeRemoveLiquidity: false,
                afterRemoveLiquidity: false,
                beforeSwap: true,
                afterSwap: true,
                beforeDonate: false,
                afterDonate: false,
                beforeSwapReturnDelta: true,
                afterSwapReturnDelta: true,
                afterAddLiquidityReturnDelta: false,
                afterRemoveLiquidityReturnDelta: false
            })
        );
    }

    // ---------------------------------------------------------------- views

    /// @notice Pool A: ETH / token A, with this hook.
    function poolKeyA() public view returns (PoolKey memory) {
        return PoolKey(CurrencyLibrary.ADDRESS_ZERO, Currency.wrap(tokenA), lpFee, tickSpacingA, this);
    }

    /// @notice Pool B: ETH / token B, a standard pool with no hook.
    function poolKeyB() public view returns (PoolKey memory) {
        return PoolKey(CurrencyLibrary.ADDRESS_ZERO, Currency.wrap(tokenB), poolBFee, tickSpacingB, IHooks(address(0)));
    }

    function totals() external view returns (KnotTotals memory) {
        return _totals;
    }

    /// @notice ETH and token B held as PoolManager claims, waiting for the next crossing.
    function held() public view returns (uint256 ethAmount, uint256 tokenBAmount) {
        ethAmount = poolManager.balanceOf(address(this), 0);
        tokenBAmount = poolManager.balanceOf(address(this), Currency.wrap(tokenB).toId());
    }

    function positionTicks() external view returns (int24[] memory) {
        return _positionTicks;
    }

    // ---------------------------------------------------------------- hook callbacks

    /// @dev Only the factory may initialize a pool with this hook, and it does so exactly once.
    function beforeInitialize(address sender, PoolKey calldata, uint160)
        external
        view
        onlyPoolManager
        returns (bytes4)
    {
        if (sender != factory) revert OnlyFactory();
        return IHooks.beforeInitialize.selector;
    }

    /// @dev Takes the fee here when ETH is the specified currency, otherwise in `afterSwap`.
    function beforeSwap(address, PoolKey calldata, SwapParams calldata params, bytes calldata)
        external
        view
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        if (!_ethIsSpecified(params)) return (IHooks.beforeSwap.selector, BeforeSwapDeltaLibrary.ZERO_DELTA, 0);
        (, uint256 fee) = _specifiedFee(params.amountSpecified);
        return (IHooks.beforeSwap.selector, toBeforeSwapDelta(fee.toInt128(), 0), 0);
    }

    function afterSwap(address sender, PoolKey calldata, SwapParams calldata params, BalanceDelta delta, bytes calldata)
        external
        onlyPoolManager
        returns (bytes4, int128)
    {
        int256 ethDelta = delta.amount0();
        uint256 swapSize;
        uint256 fee;
        int128 unspecifiedFee;

        if (_ethIsSpecified(params)) {
            (swapSize, fee) = _specifiedFee(params.amountSpecified);
            // The fee was already charged on the full amount, so a price limit may not cut the swap short.
            if (ethDelta != params.amountSpecified + int256(fee)) revert PartialFill();
        } else {
            if (ethDelta > 0) {
                // token A -> ETH, exact input: fee comes out of the ETH received
                swapSize = uint256(ethDelta);
                fee = swapSize * crossFee / PIPS;
            } else {
                // ETH -> token A, exact output: fee is added to the ETH paid
                uint256 poolIn = uint256(-ethDelta);
                fee = poolIn * crossFee / (PIPS - crossFee);
                swapSize = poolIn + fee;
            }
            unspecifiedFee = fee.toInt128();
        }

        _totals.volumeEth += swapSize.toUint128();
        _totals.swaps++;
        if (fee != 0) _cross(sender, swapSize, fee);

        return (IHooks.afterSwap.selector, unspecifiedFee);
    }

    // ---------------------------------------------------------------- crossing

    function _cross(address sender, uint256 swapSize, uint256 fee) internal {
        uint256 previous = lastEventBlock;
        lastEventBlock = block.number;
        _totals.feeTakenEth += fee.toUint128();

        uint256 gasBefore = gasleft();
        try this.executeCrossing(fee) returns (Crossing memory c) {
            _totals.ethMoved += c.ethSpent.toUint128();
            _totals.tokenBBought += c.bought.toUint128();
            _totals.liquidityAdded += c.liquidity.toUint128();
            _totals.crossings++;
            emit Crossed(
                sender, block.timestamp, swapSize, fee, c.ethSpent, c.bought, c.liquidity, c.tickUpper, previous
            );
        } catch {
            // Running out of gas is the caller's problem, not pool B's. Without this check, gas
            // estimation would settle on a limit that starves the crossing and holds every fee.
            if (gasleft() < gasBefore / 16) revert NotEnoughGasToCross();
            poolManager.mint(address(this), 0, fee);
            (uint256 totalHeld,) = held();
            emit FeeHeld(sender, block.timestamp, swapSize, fee, totalHeld, previous);
        }
    }

    /// @dev External only so that `_cross` can roll it back with try/catch.
    function executeCrossing(uint256 fee) external returns (Crossing memory c) {
        if (msg.sender != address(this)) revert OnlySelf();

        PoolKey memory key = poolKeyB();
        PoolId id = key.toId();
        (uint160 sqrtPrice,,,) = poolManager.getSlot0(id);
        if (poolManager.getLiquidity(id) == 0) revert CannotCross();

        // 1. Buy token B with this fee plus anything held from earlier.
        (uint256 heldEth, uint256 heldTokenB) = held();
        uint256 limit = uint256(sqrtPrice) * (10_000 - MAX_SQRT_PRICE_MOVE_BPS) / 10_000;
        if (limit <= TickMath.MIN_SQRT_PRICE) revert CannotCross();
        BalanceDelta swapDelta = poolManager.swap(
            key,
            SwapParams({
                zeroForOne: true, amountSpecified: -(fee + heldEth).toInt256(), sqrtPriceLimitX96: uint160(limit)
            }),
            ""
        );
        c.ethSpent = uint256(-int256(swapDelta.amount0()));
        c.bought = uint256(int256(swapDelta.amount1()));
        if (c.bought == 0) revert CannotCross();

        // 2. Add it as liquidity directly below the current tick, where only token B is needed.
        int24 tick;
        (, tick,,) = poolManager.getSlot0(id);
        int24 lower = TickMath.minUsableTick(tickSpacingB);
        c.tickUpper = _floor(tick, tickSpacingB);
        if (c.tickUpper <= lower) revert CannotCross();
        c.liquidity = FullMath.mulDiv(
            c.bought + heldTokenB,
            FixedPoint96.Q96,
            TickMath.getSqrtPriceAtTick(c.tickUpper) - TickMath.getSqrtPriceAtTick(lower)
        );

        int256 ethChange = int256(fee) + swapDelta.amount0();
        int256 tokenBChange = swapDelta.amount1();
        if (c.liquidity != 0) {
            (uint128 existing,,) = poolManager.getPositionInfo(id, address(this), lower, c.tickUpper, 0);
            if (existing == 0) _positionTicks.push(c.tickUpper);
            (BalanceDelta added,) = poolManager.modifyLiquidity(
                key,
                ModifyLiquidityParams({
                    tickLower: lower,
                    tickUpper: c.tickUpper,
                    liquidityDelta: int256(uint256(c.liquidity.toUint128())),
                    salt: 0
                }),
                ""
            );
            ethChange += added.amount0();
            tokenBChange += added.amount1();
        }

        // 3. Keep whatever is left over as claims for the next crossing.
        _updateClaim(0, ethChange);
        _updateClaim(Currency.wrap(tokenB).toId(), tokenBChange);
    }

    function _updateClaim(uint256 id, int256 change) internal {
        if (change > 0) poolManager.mint(address(this), id, uint256(change));
        else if (change < 0) poolManager.burn(address(this), id, uint256(-change));
    }

    /// @notice Collect LP fees earned by one of the hook's positions so the next crossing uses them.
    /// Anyone can call it; nothing leaves the hook.
    function collectPositionFees(int24 tickUpper) external {
        poolManager.unlock(abi.encode(tickUpper));
    }

    function unlockCallback(bytes calldata data) external onlyPoolManager returns (bytes memory) {
        int24 tickUpper = abi.decode(data, (int24));
        PoolKey memory key = poolKeyB();
        int24 lower = TickMath.minUsableTick(tickSpacingB);
        (uint128 existing,,) = poolManager.getPositionInfo(key.toId(), address(this), lower, tickUpper, 0);
        if (existing == 0) revert UnknownPosition();
        (, BalanceDelta fees) = poolManager.modifyLiquidity(
            key, ModifyLiquidityParams({tickLower: lower, tickUpper: tickUpper, liquidityDelta: 0, salt: 0}), ""
        );
        _updateClaim(0, fees.amount0());
        _updateClaim(Currency.wrap(tokenB).toId(), fees.amount1());
        emit PositionFeesCollected(tickUpper, uint128(fees.amount0()), uint128(fees.amount1()));
        return "";
    }

    // ---------------------------------------------------------------- helpers

    /// @dev ETH is currency0. It is the specified currency for exact-in buys and exact-out sells.
    function _ethIsSpecified(SwapParams calldata params) internal pure returns (bool) {
        return params.zeroForOne == (params.amountSpecified < 0);
    }

    /// @return gross ETH size of the swap including the fee
    function _specifiedFee(int256 amountSpecified) internal view returns (uint256 gross, uint256 fee) {
        if (amountSpecified < 0) {
            gross = uint256(-amountSpecified);
            fee = gross * crossFee / PIPS;
        } else {
            fee = uint256(amountSpecified) * crossFee / (PIPS - crossFee);
            gross = uint256(amountSpecified) + fee;
        }
    }

    function _floor(int24 tick, int24 spacing) internal pure returns (int24 t) {
        t = tick / spacing;
        if (tick < 0 && tick % spacing != 0) t--;
        t *= spacing;
    }

    // ---------------------------------------------------------------- unused callbacks

    function afterInitialize(address, PoolKey calldata, uint160, int24) external pure returns (bytes4) {
        revert HookNotImplemented();
    }

    function beforeAddLiquidity(address, PoolKey calldata, ModifyLiquidityParams calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterAddLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function beforeRemoveLiquidity(address, PoolKey calldata, ModifyLiquidityParams calldata, bytes calldata)
        external
        pure
        returns (bytes4)
    {
        revert HookNotImplemented();
    }

    function afterRemoveLiquidity(
        address,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        BalanceDelta,
        BalanceDelta,
        bytes calldata
    ) external pure returns (bytes4, BalanceDelta) {
        revert HookNotImplemented();
    }

    function beforeDonate(address, PoolKey calldata, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        revert HookNotImplemented();
    }

    function afterDonate(address, PoolKey calldata, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        revert HookNotImplemented();
    }
}
