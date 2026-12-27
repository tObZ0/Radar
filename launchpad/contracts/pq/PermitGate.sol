// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @title Launch permit verification (separate module)
/// @notice Checks ML-DSA-65 (FIPS 204) signatures over launch terms and burns each permit id.
/// @dev    `verifier` is either the X Layer native precompile
///         (0x786c617965720000000000000000000000000100) or MLDSA65Verifier, which shares its ABI:
///         input = publicKey || signature || message, output = 32-byte boolean.
///         The message is the 32-byte permit digest, signed with an empty context string.
///
///         Trust note: the owner of this contract is an ordinary ECDSA account and can rotate the
///         platform key. Permits are post-quantum; contract administration and wallet transactions
///         are not.
contract PermitGate is Ownable2Step {
    uint256 public constant PUBLIC_KEY_LENGTH = 1952;
    uint256 public constant SIGNATURE_LENGTH = 3309;
    bytes32 public constant PERMIT_TYPEHASH =
        keccak256("LaunchPermit(uint256 chainId,address gate,address factory,bytes32 termsHash,bytes32 permitId,uint64 expiresAt)");

    address public immutable verifier;
    address public factory;
    /// @dev Contract whose bytecode is 0x00 || public key.
    address public keyStore;

    mapping(bytes32 permitId => bool) public used;

    event KeyRotated(bytes32 indexed keyHash);
    event PermitConsumed(bytes32 indexed permitId, bytes32 indexed digest);

    error NotFactory();
    error FactoryAlreadySet();
    error BadKeyLength();
    error KeyStoreFailed();
    error PermitExpired();
    error PermitAlreadyUsed();
    error InvalidPermit();

    constructor(address owner_, address verifier_, bytes memory publicKey) Ownable(owner_) {
        verifier = verifier_;
        _setKey(publicKey);
    }

    function setFactory(address factory_) external onlyOwner {
        if (factory != address(0)) revert FactoryAlreadySet();
        factory = factory_;
    }

    function rotateKey(bytes calldata publicKey) external onlyOwner {
        _setKey(publicKey);
    }

    function digestOf(bytes32 termsHash, bytes32 permitId, uint64 expiresAt) public view returns (bytes32) {
        return keccak256(abi.encode(PERMIT_TYPEHASH, block.chainid, address(this), factory, termsHash, permitId, expiresAt));
    }

    /// @notice Read-only check, used by the app before the wallet is asked to sign.
    function check(bytes32 termsHash, bytes32 permitId, uint64 expiresAt, bytes calldata signature)
        external
        view
        returns (bool)
    {
        if (block.timestamp > expiresAt || used[permitId]) return false;
        return _verify(digestOf(termsHash, permitId, expiresAt), signature);
    }

    /// @notice Verifies a permit and marks it used. Reverts unless the signature is valid.
    function consume(bytes32 termsHash, bytes32 permitId, uint64 expiresAt, bytes calldata signature) external {
        if (msg.sender != factory) revert NotFactory();
        if (block.timestamp > expiresAt) revert PermitExpired();
        if (used[permitId]) revert PermitAlreadyUsed();
        used[permitId] = true;
        bytes32 digest = digestOf(termsHash, permitId, expiresAt);
        if (!_verify(digest, signature)) revert InvalidPermit();
        emit PermitConsumed(permitId, digest);
    }

    function platformKey() public view returns (bytes memory key) {
        address store = keyStore;
        key = new bytes(PUBLIC_KEY_LENGTH);
        assembly ("memory-safe") {
            extcodecopy(store, add(key, 32), 1, PUBLIC_KEY_LENGTH)
        }
    }

    function _verify(bytes32 digest, bytes calldata signature) private view returns (bool) {
        if (signature.length != SIGNATURE_LENGTH) return false;
        (bool ok, bytes memory out) = verifier.staticcall(abi.encodePacked(platformKey(), signature, digest));
        // Fails closed: an address without a verifier returns empty data, not 32 bytes.
        return ok && out.length == 32 && abi.decode(out, (uint256)) == 1;
    }

    function _setKey(bytes memory publicKey) private {
        if (publicKey.length != PUBLIC_KEY_LENGTH) revert BadKeyLength();
        // Init code: return everything after the 11-byte prefix. The leading 0x00 (STOP) makes the store uncallable.
        bytes memory init = abi.encodePacked(hex"600b5981380380925939f3", bytes1(0), publicKey);
        address store;
        assembly ("memory-safe") {
            store := create(0, add(init, 32), mload(init))
        }
        if (store == address(0) || store.code.length != PUBLIC_KEY_LENGTH + 1) revert KeyStoreFailed();
        keyStore = store;
        emit KeyRotated(keccak256(publicKey));
    }
}
