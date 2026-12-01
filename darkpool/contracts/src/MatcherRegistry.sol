// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

import {IMatcherRegistry} from "./interfaces/IMatcherRegistry.sol";

/// @title MatcherRegistry
/// @notice On-chain source of truth for the Sealed Matcher's keys.
///         - Clients read `encryptionKey` from here (never from the API) before encrypting an order,
///           so a compromised API cannot substitute its own key.
///         - Settlement accepts only batches signed by `signer`.
///         - `mode` publicly states the trust model: OperatorTrusted (S1) or Attested (S2).
/// @dev Rotations are two-step with an immutable delay, so users can observe a proposed key change
///      and cancel orders / withdraw before it takes effect. The guardian can revoke immediately,
///      which only halts settlement (the safe direction).
contract MatcherRegistry is IMatcherRegistry, Ownable2Step {
    error ZeroAddress();
    error InvalidMode();
    error NoPendingRotation();
    error RotationNotReady(uint64 activatableAt);
    error NotGuardian();
    error MeasurementRequired();

    uint64 public immutable ROTATION_DELAY;

    address public guardian;

    MatcherConfig private _current;
    MatcherConfig private _pending;
    uint64 public pendingActivatableAt;

    constructor(address owner_, address guardian_, uint64 rotationDelay) Ownable(owner_) {
        if (guardian_ == address(0)) revert ZeroAddress();
        guardian = guardian_;
        ROTATION_DELAY = rotationDelay;
        emit GuardianSet(guardian_);
    }

    function setGuardian(address guardian_) external onlyOwner {
        if (guardian_ == address(0)) revert ZeroAddress();
        guardian = guardian_;
        emit GuardianSet(guardian_);
    }

    /// @notice Propose a new matcher. Becomes activatable after ROTATION_DELAY.
    function proposeMatcher(address signer_, bytes32 encryptionKey, bytes32 measurement, TrustMode mode)
        external
        onlyOwner
    {
        if (signer_ == address(0) || encryptionKey == bytes32(0)) revert ZeroAddress();
        if (mode == TrustMode.None) revert InvalidMode();
        if (mode == TrustMode.Attested && measurement == bytes32(0)) revert MeasurementRequired();
        if (mode == TrustMode.OperatorTrusted && measurement != bytes32(0)) revert InvalidMode();

        uint64 at = uint64(block.timestamp) + ROTATION_DELAY;
        _pending = MatcherConfig({
            signer: signer_, encryptionKey: encryptionKey, measurement: measurement, mode: mode, activatedAt: 0
        });
        pendingActivatableAt = at;
        emit MatcherProposed(signer_, encryptionKey, measurement, mode, at);
    }

    /// @notice Anyone can activate a matured proposal.
    function activateMatcher() external {
        uint64 at = pendingActivatableAt;
        if (at == 0) revert NoPendingRotation();
        if (block.timestamp < at) revert RotationNotReady(at);
        MatcherConfig memory p = _pending;
        p.activatedAt = uint64(block.timestamp);
        _current = p;
        delete _pending;
        pendingActivatableAt = 0;
        emit MatcherActivated(p.signer, p.encryptionKey, p.measurement, p.mode);
    }

    /// @notice Emergency: immediately remove the matcher (halts settlement; funds stay withdrawable).
    function revokeMatcher() external {
        if (msg.sender != guardian && msg.sender != owner()) revert NotGuardian();
        address prev = _current.signer;
        delete _current;
        delete _pending;
        pendingActivatableAt = 0;
        emit MatcherRevoked(prev, msg.sender);
    }

    function current() external view returns (MatcherConfig memory) {
        return _current;
    }

    function pending() external view returns (MatcherConfig memory config, uint64 activatableAt) {
        return (_pending, pendingActivatableAt);
    }

    function signer() external view returns (address) {
        return _current.signer;
    }
}
