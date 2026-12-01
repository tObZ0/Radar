// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IMatcherRegistry {
    enum TrustMode {
        None, // no matcher: settlement halted
        OperatorTrusted, // S1: isolated process, operator can read orders
        Attested // S2: key generated inside an attested TEE with the recorded measurement
    }

    struct MatcherConfig {
        address signer; // secp256k1 key that signs batches
        bytes32 encryptionKey; // X25519 public key for HPKE order envelopes
        bytes32 measurement; // TEE code measurement hash (zero for OperatorTrusted)
        TrustMode mode;
        uint64 activatedAt;
    }

    event MatcherProposed(address indexed signer, bytes32 encryptionKey, bytes32 measurement, TrustMode mode, uint64 activatableAt);
    event MatcherActivated(address indexed signer, bytes32 encryptionKey, bytes32 measurement, TrustMode mode);
    event MatcherRevoked(address indexed previousSigner, address indexed by);
    event GuardianSet(address indexed guardian);

    function current() external view returns (MatcherConfig memory);
    function signer() external view returns (address);
}
