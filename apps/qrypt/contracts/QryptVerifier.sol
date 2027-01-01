// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title QryptVerifier
/// @notice Verifies ML-DSA-65 and SLH-DSA-SHA2-128s signatures with X Layer's native
///         precompiles and, on success, emits a public record. Stateless, ownerless,
///         holds no funds and cannot be upgraded.
/// @dev Precompile addresses and byte layouts come from okx/xlayer-sdk (pqc/js,
///      commit 3116195). Neither precompile is ABI-encoded: both take packed bytes, and
///      the field order differs between them.
contract QryptVerifier {
    /// @dev Input: pk(1952) || sig(3309) || msg(any length).
    address public constant ML_DSA_PRECOMPILE = 0x786C617965720000000000000000000000000100;
    /// @dev Input: pk(32) || msg(32) || sig(7856).
    address public constant SLH_DSA_PRECOMPILE = 0x786C617965720000000000000000000000000101;

    uint8 public constant ALG_ML_DSA_65 = 1;
    uint8 public constant ALG_SLH_DSA_SHA2_128S = 2;

    /// @notice Emitted only after the precompile has accepted the signature.
    /// @param submitter     Account that sent the transaction. This is NOT proof that the
    ///                      submitter owns the post-quantum key: anyone may submit a valid triple.
    /// @param algorithm     ALG_ML_DSA_65 or ALG_SLH_DSA_SHA2_128S.
    /// @param messageHash   keccak256 of the exact bytes that were signed.
    /// @param publicKeyHash keccak256 of the raw public key.
    event SignatureVerified(
        address indexed submitter, uint8 indexed algorithm, bytes32 indexed messageHash, bytes32 publicKeyHash
    );

    error UnsupportedAlgorithm(uint8 algorithm);
    error InvalidPublicKeyLength(uint256 expected, uint256 actual);
    error InvalidSignatureLength(uint256 expected, uint256 actual);
    error InvalidMessageLength(uint256 expected, uint256 actual);
    /// @notice The precompile ran and rejected the signature.
    error SignatureRejected();
    /// @notice The precompile call failed or did not return a 0/1 word, e.g. it is not active here.
    error PrecompileUnavailable(address precompile);

    /// @notice Checks a signature without recording anything.
    /// @return valid True if the precompile accepted the signature.
    function verify(uint8 algorithm, bytes calldata publicKey, bytes calldata message, bytes calldata signature)
        public
        view
        returns (bool valid)
    {
        address precompile;
        bytes memory input;

        if (algorithm == ALG_ML_DSA_65) {
            if (publicKey.length != 1952) revert InvalidPublicKeyLength(1952, publicKey.length);
            if (signature.length != 3309) revert InvalidSignatureLength(3309, signature.length);
            precompile = ML_DSA_PRECOMPILE;
            input = bytes.concat(publicKey, signature, message);
        } else if (algorithm == ALG_SLH_DSA_SHA2_128S) {
            if (publicKey.length != 32) revert InvalidPublicKeyLength(32, publicKey.length);
            if (message.length != 32) revert InvalidMessageLength(32, message.length);
            if (signature.length != 7856) revert InvalidSignatureLength(7856, signature.length);
            precompile = SLH_DSA_PRECOMPILE;
            input = bytes.concat(publicKey, message, signature);
        } else {
            revert UnsupportedAlgorithm(algorithm);
        }

        (bool ok, bytes memory output) = precompile.staticcall(input);
        // A call to an address with no precompile succeeds with empty output, so the length
        // check is what stops this contract from treating "nothing there" as an answer.
        if (!ok || output.length != 32) revert PrecompileUnavailable(precompile);
        uint256 word = abi.decode(output, (uint256));
        if (word > 1) revert PrecompileUnavailable(precompile);
        return word == 1;
    }

    /// @notice Verifies a signature and emits SignatureVerified. Reverts if it is not valid.
    function verifyAndRecord(
        uint8 algorithm,
        bytes calldata publicKey,
        bytes calldata message,
        bytes calldata signature
    ) external {
        if (!verify(algorithm, publicKey, message, signature)) revert SignatureRejected();
        emit SignatureVerified(msg.sender, algorithm, keccak256(message), keccak256(publicKey));
    }
}
