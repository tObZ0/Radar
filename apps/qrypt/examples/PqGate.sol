// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IQryptVerifier {
    function verify(uint8 algorithm, bytes calldata publicKey, bytes calldata message, bytes calldata signature)
        external
        view
        returns (bool);
}

/// @notice Example: an action that only the holder of one ML-DSA-65 key can approve.
///         Unaudited teaching code.
contract PqGate {
    uint8 private constant ML_DSA_65 = 1;

    IQryptVerifier public immutable verifier;
    bytes32 public immutable publicKeyHash; // store a hash, not 1,952 bytes
    uint256 public nonce;

    event Approved(uint256 indexed nonce, bytes32 action);

    error WrongKey();
    error BadSignature();

    constructor(IQryptVerifier verifier_, bytes32 publicKeyHash_) {
        verifier = verifier_;
        publicKeyHash = publicKeyHash_;
    }

    /// @notice The 32 bytes to sign. The chain, contract and nonce prevent replay.
    function messageFor(bytes32 action) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), nonce, action));
    }

    function approve(bytes32 action, bytes calldata publicKey, bytes calldata signature) external {
        if (keccak256(publicKey) != publicKeyHash) revert WrongKey();
        if (!verifier.verify(ML_DSA_65, publicKey, abi.encodePacked(messageFor(action)), signature)) {
            revert BadSignature();
        }
        emit Approved(nonce++, action);
    }
}
