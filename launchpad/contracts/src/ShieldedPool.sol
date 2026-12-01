// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {InternalLeanIMT, LeanIMTData} from "lean-imt/InternalLeanIMT.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ShieldedPool
/// @notice Fixed-denomination pool of HYPE launch credits.
///
/// A deposit inserts a Semaphore v4 identity commitment into a Lean incremental Merkle tree.
/// A spend proves, in zero knowledge, membership of *some* commitment in the tree (Semaphore
/// circuit), reveals a nullifier = Poseidon(scope, secret) that can only be used once, and binds the
/// proof to an action hash (the `message` public signal). The pool never learns which deposit was spent.
///
/// No cryptography is implemented here. Proof verification is delegated to the audited Semaphore v4
/// Groth16 verifier, and hashing to the canonical PoseidonT3 library through LeanIMT.
///
/// Notes can only be spent through the authorised `spender` (the Launchpad). The pool does not offer
/// arbitrary withdrawals to an address, so it is a launch-funding credit system, not a general mixer.
contract ShieldedPool is ReentrancyGuard {
    using InternalLeanIMT for LeanIMTData;

    /// @dev Semaphore proofs are generated against this fixed maximum depth (supports 2^20 deposits).
    uint256 public constant PROOF_DEPTH = 20;
    /// @dev A historical root stays usable for this long after it is replaced, so a proof built
    ///      against a slightly older tree is not invalidated by a concurrent deposit.
    uint256 public constant ROOT_HISTORY_WINDOW = 1 hours;
    uint256 internal constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    ISemaphoreVerifier public immutable verifier;
    uint256 public immutable denomination;
    address public immutable spender;
    /// @notice Semaphore scope. Nullifiers are Poseidon(scope, secret), so they are unique per pool.
    uint256 public immutable scope;

    LeanIMTData internal tree;
    /// @notice root => timestamp at which it stopped being the current root (0 = never a root / current).
    mapping(uint256 => uint256) public rootExpiredAt;
    mapping(uint256 => bool) public isKnownRoot;
    mapping(uint256 => bool) public nullifierSpent;

    struct SpendProof {
        uint256 merkleTreeRoot;
        uint256 nullifier;
        uint256[8] points;
    }

    event Deposit(uint256 indexed commitment, uint256 leafIndex, uint256 root, uint256 timestamp);
    event Spent(uint256 indexed nullifier, uint256 root, bytes32 indexed actionHash);

    error WrongAmount();
    error InvalidCommitment();
    error TreeFull();
    error NotSpender();
    error UnknownRoot();
    error NullifierAlreadySpent();
    error InvalidProof();
    error TransferFailed();

    constructor(ISemaphoreVerifier _verifier, uint256 _denomination, address _spender) {
        require(address(_verifier) != address(0) && _spender != address(0) && _denomination > 0, "config");
        verifier = _verifier;
        denomination = _denomination;
        spender = _spender;
        scope = uint256(uint160(address(this)));
    }

    /// @notice Deposit exactly `denomination` HYPE against a Semaphore identity commitment.
    function deposit(uint256 commitment) external payable nonReentrant {
        if (msg.value != denomination) revert WrongAmount();
        if (commitment == 0 || commitment >= SNARK_SCALAR_FIELD || tree._has(commitment)) {
            revert InvalidCommitment();
        }
        if (tree.size >= (1 << PROOF_DEPTH)) revert TreeFull();

        uint256 oldRoot = tree._root();
        uint256 newRoot = tree._insert(commitment);
        if (oldRoot != 0) rootExpiredAt[oldRoot] = block.timestamp;
        isKnownRoot[newRoot] = true;

        emit Deposit(commitment, tree.size - 1, newRoot, block.timestamp);
    }

    /// @notice Spend one note. Only the Launchpad can call this; it passes the action hash it computed
    ///         from the exact launch parameters, so a proof cannot be redirected to another action.
    function spend(SpendProof calldata p, bytes32 actionHash) external nonReentrant returns (uint256) {
        if (msg.sender != spender) revert NotSpender();
        if (!isValidRoot(p.merkleTreeRoot)) revert UnknownRoot();
        if (nullifierSpent[p.nullifier]) revert NullifierAlreadySpent();

        uint256[4] memory pub =
            [p.merkleTreeRoot, p.nullifier, _hashToField(uint256(actionHash)), _hashToField(scope)];
        bool ok = verifier.verifyProof(
            [p.points[0], p.points[1]],
            [[p.points[2], p.points[3]], [p.points[4], p.points[5]]],
            [p.points[6], p.points[7]],
            pub,
            PROOF_DEPTH
        );
        if (!ok) revert InvalidProof();

        nullifierSpent[p.nullifier] = true;
        emit Spent(p.nullifier, p.merkleTreeRoot, actionHash);

        (bool sent,) = spender.call{value: denomination}("");
        if (!sent) revert TransferFailed();
        return denomination;
    }

    function isValidRoot(uint256 root) public view returns (bool) {
        if (root == 0 || !isKnownRoot[root]) return false;
        if (root == tree._root()) return true;
        return block.timestamp <= rootExpiredAt[root] + ROOT_HISTORY_WINDOW;
    }

    function currentRoot() external view returns (uint256) {
        return tree._root();
    }

    function size() external view returns (uint256) {
        return tree.size;
    }

    function depth() external view returns (uint256) {
        return tree.depth;
    }

    function hasCommitment(uint256 commitment) external view returns (bool) {
        return tree._has(commitment);
    }

    /// @dev Same mapping Semaphore uses for message and scope public signals.
    function _hashToField(uint256 x) internal pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(x))) >> 8;
    }
}
