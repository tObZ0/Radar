// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "v4-core/src/interfaces/IPoolManager.sol";
import {Hooks} from "v4-core/src/libraries/Hooks.sol";
import {StateLibrary} from "v4-core/src/libraries/StateLibrary.sol";
import {PoolKey} from "v4-core/src/types/PoolKey.sol";
import {KnotHook} from "./KnotHook.sol";
import {KnotParameters, IKnotParameters} from "./KnotTypes.sol";

/// @title KnotFactory
/// @notice Deploys a KnotHook for a pair of tokens, opens pool A with it, and opens pool B if it
/// does not exist yet. There is no owner and there are no admin functions.
contract KnotFactory is IKnotParameters {
    using StateLibrary for IPoolManager;

    uint16 public constant MIN_FEE_SHARE_BPS = 100; // 1%
    uint16 public constant MAX_FEE_SHARE_BPS = 5000; // 50%

    struct CreateParams {
        address tokenA;
        address tokenB;
        /// Whole percents only, in basis points: 100 to 5000.
        uint16 feeShareBps;
        /// Total swap fee of pool A in pips: 500, 3000 or 10000.
        uint24 swapFee;
        /// Fee tier of pool B in pips: 100, 500, 3000 or 10000.
        uint24 poolBFee;
        /// Opening price of pool A, sqrt(token A per ETH) * 2^96.
        uint160 sqrtPriceAX96;
        /// Opening price of pool B. Ignored if pool B already exists.
        uint160 sqrtPriceBX96;
    }

    IPoolManager public immutable poolManager;
    bytes32 public immutable hookInitCodeHash;

    KnotParameters internal _parameters;
    address[] internal _knots;
    mapping(address => bool) public isKnot;

    event KnotCreated(
        address indexed knot,
        address indexed tokenA,
        address indexed tokenB,
        address creator,
        uint16 feeShareBps,
        uint24 swapFee,
        uint24 poolBFee,
        bool poolBOpened
    );

    error InvalidToken(address token);
    error SameToken();
    error FeeShareOutOfRange(uint16 feeShareBps);
    error UnsupportedFeeTier(uint24 fee);
    error PoolBPriceRequired();

    constructor(IPoolManager _poolManager) {
        poolManager = _poolManager;
        hookInitCodeHash = keccak256(type(KnotHook).creationCode);
    }

    /// @param salt A salt from `mineSalt`. It is bound to msg.sender, so nobody else can use it up.
    function createKnot(CreateParams calldata p, bytes32 salt) external returns (KnotHook knot) {
        _checkToken(p.tokenA);
        _checkToken(p.tokenB);
        if (p.tokenA == p.tokenB) revert SameToken();
        if (p.feeShareBps < MIN_FEE_SHARE_BPS || p.feeShareBps > MAX_FEE_SHARE_BPS || p.feeShareBps % 100 != 0) {
            revert FeeShareOutOfRange(p.feeShareBps);
        }
        if (p.swapFee == 100) revert UnsupportedFeeTier(p.swapFee);

        _parameters = KnotParameters({
            poolManager: poolManager,
            creator: msg.sender,
            tokenA: p.tokenA,
            tokenB: p.tokenB,
            feeShareBps: p.feeShareBps,
            swapFee: p.swapFee,
            tickSpacingA: tickSpacingFor(p.swapFee),
            poolBFee: p.poolBFee,
            tickSpacingB: tickSpacingFor(p.poolBFee)
        });
        knot = new KnotHook{salt: _boundSalt(msg.sender, salt)}();
        delete _parameters;

        poolManager.initialize(knot.poolKeyA(), p.sqrtPriceAX96);

        PoolKey memory keyB = knot.poolKeyB();
        (uint160 currentB,,,) = poolManager.getSlot0(keyB.toId());
        bool open = currentB == 0;
        if (open) {
            if (p.sqrtPriceBX96 == 0) revert PoolBPriceRequired();
            poolManager.initialize(keyB, p.sqrtPriceBX96);
        }

        _knots.push(address(knot));
        isKnot[address(knot)] = true;
        emit KnotCreated(address(knot), p.tokenA, p.tokenB, msg.sender, p.feeShareBps, p.swapFee, p.poolBFee, open);
    }

    /// @notice Search for a salt that gives the hook an address with the permission bits v4 needs.
    /// Call it off-chain with eth_call; on average 1 in 16,384 salts works.
    function mineSalt(address creator, uint256 start, uint256 iterations)
        external
        view
        returns (bool found, bytes32 salt, address knot)
    {
        uint160 flags = Hooks.BEFORE_INITIALIZE_FLAG | Hooks.BEFORE_SWAP_FLAG | Hooks.AFTER_SWAP_FLAG
            | Hooks.BEFORE_SWAP_RETURNS_DELTA_FLAG | Hooks.AFTER_SWAP_RETURNS_DELTA_FLAG;
        bytes32 codeHash = hookInitCodeHash;
        for (uint256 i = start; i < start + iterations; i++) {
            salt = bytes32(i);
            bytes32 bound = _boundSalt(creator, salt);
            assembly ("memory-safe") {
                let ptr := mload(0x40)
                mstore(add(ptr, 0x40), codeHash)
                mstore(add(ptr, 0x20), bound)
                mstore(ptr, address())
                mstore8(add(ptr, 0x0b), 0xff)
                knot := and(keccak256(add(ptr, 0x0b), 85), 0xffffffffffffffffffffffffffffffffffffffff)
            }
            if (uint160(knot) & Hooks.ALL_HOOK_MASK == flags && knot.code.length == 0) return (true, salt, knot);
        }
        return (false, 0, address(0));
    }

    function parameters() external view returns (KnotParameters memory) {
        return _parameters;
    }

    function knotCount() external view returns (uint256) {
        return _knots.length;
    }

    /// @notice Knots from newest to oldest.
    function knots(uint256 offset, uint256 limit) external view returns (address[] memory page) {
        uint256 n = _knots.length;
        if (offset >= n) return new address[](0);
        uint256 size = n - offset < limit ? n - offset : limit;
        page = new address[](size);
        for (uint256 i; i < size; i++) {
            page[i] = _knots[n - 1 - offset - i];
        }
    }

    function tickSpacingFor(uint24 fee) public pure returns (int24) {
        if (fee == 100) return 1;
        if (fee == 500) return 10;
        if (fee == 3000) return 60;
        if (fee == 10_000) return 200;
        revert UnsupportedFeeTier(fee);
    }

    function _checkToken(address token) internal view {
        if (token.code.length == 0) revert InvalidToken(token);
    }

    function _boundSalt(address creator, bytes32 salt) internal pure returns (bytes32 result) {
        assembly ("memory-safe") {
            mstore(0x00, creator)
            mstore(0x20, salt)
            result := keccak256(0x00, 0x40)
        }
    }
}
