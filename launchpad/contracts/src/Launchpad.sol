// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ShieldedPool} from "./ShieldedPool.sol";
import {LaunchPair} from "./LaunchPair.sol";
import {ILaunchDeployer} from "./LaunchDeployer.sol";

/// @title Launchpad
/// @notice Privately funded token launches with an enforceable developer bond.
///
/// Flow: a developer deposits into a ShieldedPool from any wallet. Later, from a separate pseudonymous
/// identity key that holds no funds, they sign a launch authorization (EIP-712) and produce a Semaphore
/// proof whose `message` is the same EIP-712 digest. A relayer submits `launch`. The pool releases one
/// note to this contract, which splits it into bond, initial liquidity and relayer fee, deploys a
/// fixed-supply token and a protocol-owned pair, and keeps custody of:
///   - the bond (HYPE),
///   - 100% of the LP shares,
///   - the developer token allocation.
/// Because it holds all of these, the lock and the penalty are enforced by code, not by promise.
///
/// There is no owner, no admin, no pause and no upgrade path.
contract Launchpad is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ------------------------------------------------------------------ types

    enum Status {
        None,
        Active, // liquidity, bond and dev allocation locked
        Released, // lock ended normally; everything returned to payout
        Slashed // developer exited early; bond paid to holders
    }

    struct LaunchConfig {
        string name;
        string symbol;
        uint256 totalSupply;
        uint16 devAllocationBps; // share of supply vested to the developer at unlock (max 10%)
        uint256 bondAmount; // HYPE, taken from the spent note
        uint64 lockDuration; // seconds
        address payout; // receives bond, LP and dev allocation after unlock (use a fresh address)
    }

    struct Authorization {
        address identity; // pseudonymous launch identity (signing key only, never needs gas)
        uint256 identityNonce;
        address pool; // ShieldedPool whose note funds the launch
        address relayer; // only this address may submit, and it receives the fee
        uint256 relayerFee; // HYPE, taken from the note
        uint256 deadline;
    }

    struct Launch {
        address token;
        address pair;
        address identity;
        address payout;
        address pool;
        uint256 nullifier;
        uint256 bondAmount;
        uint256 liquidityNative;
        uint256 liquidityTokens;
        uint256 lpShares;
        uint256 devAllocation;
        uint64 createdAt;
        uint64 unlockAt;
        Status status;
    }

    struct Compensation {
        uint256 pool; // HYPE available to holders (slashed bond)
        uint256 eligibleSupply; // circulating supply snapshot at slash time
        uint256 paid;
    }

    // ------------------------------------------------------------------ constants

    bytes32 public constant LAUNCH_TYPEHASH = keccak256(
        "Launch(string name,string symbol,uint256 totalSupply,uint16 devAllocationBps,uint256 bondAmount,uint64 lockDuration,address payout,address identity,uint256 identityNonce,address pool,address relayer,uint256 relayerFee,uint256 deadline)"
    );
    bytes32 public constant EARLY_EXIT_TYPEHASH = keccak256(
        "EarlyExit(uint256 launchId,uint256 identityNonce,address relayer,uint256 relayerFee,uint256 deadline)"
    );

    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint16 public constant MAX_DEV_ALLOCATION_BPS = 1000;
    /// @notice Slash policy: 100% of a slashed bond goes to token holders, pro rata, by burning tokens.
    uint16 public constant SLASH_TO_HOLDERS_BPS = 10_000;

    uint16 public immutable minBondBps; // bond >= note * minBondBps / 1e4
    uint16 public immutable minLiquidityBps; // initial HYPE liquidity >= note * minLiquidityBps / 1e4
    uint64 public immutable minLockDuration;
    uint64 public immutable maxLockDuration;
    ILaunchDeployer public immutable deployer;

    // ------------------------------------------------------------------ state

    mapping(address => bool) public isPool;
    address[] public pools;
    mapping(address => bool) public isPair;
    mapping(address => uint256) public identityNonce;
    mapping(address => uint256[]) internal _launchesByIdentity;
    mapping(address => uint256) public launchIdByToken; // id + 1, 0 = not a launch token

    Launch[] internal _launches;
    mapping(uint256 => Compensation) public compensation;

    // ------------------------------------------------------------------ events

    event LaunchCreated(
        uint256 indexed launchId,
        address indexed token,
        address indexed identity,
        address pair,
        address pool,
        uint256 nullifier,
        uint256 bondAmount,
        uint256 liquidityNative,
        uint256 liquidityTokens,
        uint256 devAllocation,
        uint64 unlockAt
    );
    event BondReleased(uint256 indexed launchId, address payout, uint256 bondAmount, uint256 lpShares);
    event BondSlashed(uint256 indexed launchId, uint256 bondToHolders, uint256 nativeReturned, uint256 tokensBurned);
    event CompensationClaimed(uint256 indexed launchId, address indexed holder, uint256 tokensBurned, uint256 paid);

    // ------------------------------------------------------------------ errors

    error InvalidConfig();
    error NotRelayer();
    error Expired();
    error UnknownPool();
    error BadNonce();
    error BadSignature();
    error InsufficientNote();
    error NotActive();
    error StillLocked();
    error AlreadyUnlocked();
    error NotSlashed();
    error TransferFailed();
    error UnexpectedSender();

    constructor(
        ILaunchDeployer deployer_,
        address[] memory pools_,
        uint16 minBondBps_,
        uint16 minLiquidityBps_,
        uint64 minLock_,
        uint64 maxLock_
    ) EIP712("NocturneLaunchpad", "1") {
        if (minBondBps_ + minLiquidityBps_ > 10_000 || minLock_ == 0 || maxLock_ < minLock_) revert InvalidConfig();
        deployer = deployer_;
        minBondBps = minBondBps_;
        minLiquidityBps = minLiquidityBps_;
        minLockDuration = minLock_;
        maxLockDuration = maxLock_;
        for (uint256 i; i < pools_.length; ++i) {
            // A pool is only accepted if it can only ever be spent by this contract.
            if (ShieldedPool(pools_[i]).spender() != address(this) || isPool[pools_[i]]) revert InvalidConfig();
            isPool[pools_[i]] = true;
            pools.push(pools_[i]);
        }
    }

    /// @dev HYPE only arrives from pools (note spends) and pairs (liquidity removal on slash).
    receive() external payable {
        if (!isPool[msg.sender] && !isPair[msg.sender]) revert UnexpectedSender();
    }

    // ------------------------------------------------------------------ hashing

    /// @notice EIP-712 digest that the identity signs and that the Semaphore proof commits to as `message`.
    function launchDigest(LaunchConfig calldata c, Authorization calldata a) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                bytes.concat(
                    abi.encode(
                        LAUNCH_TYPEHASH,
                        keccak256(bytes(c.name)),
                        keccak256(bytes(c.symbol)),
                        c.totalSupply,
                        c.devAllocationBps,
                        c.bondAmount,
                        c.lockDuration,
                        c.payout
                    ),
                    abi.encode(a.identity, a.identityNonce, a.pool, a.relayer, a.relayerFee, a.deadline)
                )
            )
        );
    }

    function earlyExitDigest(uint256 launchId, uint256 nonce, address relayer, uint256 relayerFee, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(EARLY_EXIT_TYPEHASH, launchId, nonce, relayer, relayerFee, deadline))
        );
    }

    // ------------------------------------------------------------------ launch

    function validateConfig(LaunchConfig calldata c, Authorization calldata a) public view returns (uint256 liquidity) {
        uint256 nameLen = bytes(c.name).length;
        uint256 symLen = bytes(c.symbol).length;
        if (nameLen == 0 || nameLen > 32 || symLen == 0 || symLen > 11) revert InvalidConfig();
        if (c.totalSupply < 1e18 || c.totalSupply > 1e36) revert InvalidConfig();
        if (c.devAllocationBps > MAX_DEV_ALLOCATION_BPS) revert InvalidConfig();
        if (c.lockDuration < minLockDuration || c.lockDuration > maxLockDuration) revert InvalidConfig();
        if (c.payout == address(0) || a.identity == address(0) || a.relayer == address(0)) revert InvalidConfig();
        if (!isPool[a.pool]) revert UnknownPool();

        uint256 note = ShieldedPool(a.pool).denomination();
        if (c.bondAmount < note * minBondBps / 10_000) revert InsufficientNote();
        if (c.bondAmount + a.relayerFee >= note) revert InsufficientNote();
        liquidity = note - c.bondAmount - a.relayerFee;
        if (liquidity < note * minLiquidityBps / 10_000) revert InsufficientNote();
    }

    function launch(
        LaunchConfig calldata c,
        Authorization calldata a,
        ShieldedPool.SpendProof calldata proof,
        bytes calldata identitySignature
    ) external nonReentrant returns (uint256 launchId) {
        if (msg.sender != a.relayer) revert NotRelayer();
        if (block.timestamp > a.deadline) revert Expired();
        uint256 liquidity = validateConfig(c, a);

        if (a.identityNonce != identityNonce[a.identity]) revert BadNonce();
        bytes32 digest = launchDigest(c, a);
        if (ECDSA.recover(digest, identitySignature) != a.identity) revert BadSignature();
        identityNonce[a.identity] = a.identityNonce + 1;

        // Spend the note. The pool checks the proof, the nullifier and that `message` == digest.
        ShieldedPool(a.pool).spend(proof, digest);

        launchId = _launches.length;
        uint256 devAlloc = c.totalSupply * c.devAllocationBps / 10_000;
        uint256 poolTokens = c.totalSupply - devAlloc;

        (address token, address pair) = deployer.deploy(c.name, c.symbol, c.totalSupply, bytes32(proof.nullifier));
        isPair[pair] = true;
        launchIdByToken[token] = launchId + 1;

        IERC20(token).forceApprove(pair, poolTokens);
        uint256 shares =
            LaunchPair(pair).addLiquidity{value: liquidity}(poolTokens, address(this), 0, block.timestamp);

        uint64 unlockAt = uint64(block.timestamp) + c.lockDuration;
        _launches.push(
            Launch({
                token: token,
                pair: pair,
                identity: a.identity,
                payout: c.payout,
                pool: a.pool,
                nullifier: proof.nullifier,
                bondAmount: c.bondAmount,
                liquidityNative: liquidity,
                liquidityTokens: poolTokens,
                lpShares: shares,
                devAllocation: devAlloc,
                createdAt: uint64(block.timestamp),
                unlockAt: unlockAt,
                status: Status.Active
            })
        );
        _launchesByIdentity[a.identity].push(launchId);

        emit LaunchCreated(
            launchId, token, a.identity, pair, a.pool, proof.nullifier, c.bondAmount, liquidity, poolTokens, devAlloc, unlockAt
        );

        if (a.relayerFee > 0) _send(a.relayer, a.relayerFee);
    }

    // ------------------------------------------------------------------ bond resolution

    /// @notice After the lock, anyone may release. Bond, LP shares and dev allocation go to the payout
    ///         address committed at launch, so the developer never needs gas from a linked wallet.
    function release(uint256 launchId) external nonReentrant {
        Launch storage l = _launches[launchId];
        if (l.status != Status.Active) revert NotActive();
        if (block.timestamp < l.unlockAt) revert StillLocked();
        l.status = Status.Released;

        IERC20(l.pair).safeTransfer(l.payout, l.lpShares);
        if (l.devAllocation > 0) IERC20(l.token).safeTransfer(l.payout, l.devAllocation);
        _send(l.payout, l.bondAmount);
        emit BondReleased(launchId, l.payout, l.bondAmount, l.lpShares);
    }

    /// @notice The only way to pull liquidity before the lock ends. Authorised by the launch identity,
    ///         and it triggers the penalty:
    ///           - the bond is slashed and becomes a pro-rata redemption pool for holders,
    ///           - the token side of the liquidity and the dev allocation are burned,
    ///           - only the HYPE side of the liquidity (minus relayer fee) returns to the payout address.
    function earlyExit(uint256 launchId, address relayer, uint256 relayerFee, uint256 deadline, bytes calldata sig)
        external
        nonReentrant
    {
        Launch storage l = _launches[launchId];
        if (l.status != Status.Active) revert NotActive();
        if (block.timestamp >= l.unlockAt) revert AlreadyUnlocked();
        if (block.timestamp > deadline) revert Expired();
        if (msg.sender != relayer) revert NotRelayer();
        uint256 nonce = identityNonce[l.identity];
        if (ECDSA.recover(earlyExitDigest(launchId, nonce, relayer, relayerFee, deadline), sig) != l.identity) {
            revert BadSignature();
        }
        identityNonce[l.identity] = nonce + 1;
        l.status = Status.Slashed;

        (uint256 tokenOut, uint256 nativeOut) =
            LaunchPair(l.pair).removeLiquidity(l.lpShares, address(this), 0, 0, block.timestamp);
        uint256 burned = tokenOut + l.devAllocation;
        IERC20(l.token).safeTransfer(DEAD, burned);

        IERC20 t = IERC20(l.token);
        uint256 eligible = t.totalSupply() - t.balanceOf(DEAD) - t.balanceOf(l.pair);
        uint256 toHolders = l.bondAmount * SLASH_TO_HOLDERS_BPS / 10_000;
        compensation[launchId] = Compensation({pool: toHolders, eligibleSupply: eligible, paid: 0});
        emit BondSlashed(launchId, toHolders, nativeOut, burned);

        if (relayerFee > nativeOut) relayerFee = nativeOut;
        if (relayerFee > 0) _send(relayer, relayerFee);
        if (nativeOut - relayerFee > 0) _send(l.payout, nativeOut - relayerFee);
    }

    /// @notice Holders of a slashed launch burn tokens for a pro-rata share of the slashed bond.
    function claimCompensation(uint256 launchId, uint256 amount) external nonReentrant returns (uint256 paid) {
        Launch storage l = _launches[launchId];
        if (l.status != Status.Slashed) revert NotSlashed();
        Compensation storage comp = compensation[launchId];
        IERC20(l.token).safeTransferFrom(msg.sender, DEAD, amount);
        paid = comp.eligibleSupply == 0 ? 0 : amount * comp.pool / comp.eligibleSupply;
        uint256 remaining = comp.pool - comp.paid;
        if (paid > remaining) paid = remaining;
        comp.paid += paid;
        emit CompensationClaimed(launchId, msg.sender, amount, paid);
        if (paid > 0) _send(msg.sender, paid);
    }

    // ------------------------------------------------------------------ views

    function launchCount() external view returns (uint256) {
        return _launches.length;
    }

    function getLaunch(uint256 launchId) external view returns (Launch memory) {
        return _launches[launchId];
    }

    function launchesByIdentity(address identity) external view returns (uint256[] memory) {
        return _launchesByIdentity[identity];
    }

    function poolList() external view returns (address[] memory) {
        return pools;
    }

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
