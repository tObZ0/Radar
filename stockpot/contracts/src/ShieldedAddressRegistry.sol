// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";

/// @title ShieldedAddressRegistry
/// @notice Where a holder tells the ZEC payout desk which Zcash shielded address to pay.
///
///         The address is never stored in the clear. The website encrypts it in the holder's browser to the desk's
///         public key (ECDH P-256 + AES-256-GCM, a fresh key for every submission), and only the ciphertext is stored
///         here. Anyone can see that a wallet registered; nobody but the desk can read the Zcash address, and the
///         same address encrypts differently every time, so two wallets using one address cannot be linked.
///
///         Registering needs only a normal transaction from the holder's wallet. No seed phrase, no private key and
///         no viewing key is ever requested.
contract ShieldedAddressRegistry is Ownable2Step {
    /// @dev version byte + 65-byte public key + 12-byte IV + ciphertext (>= 78-byte Sapling address) + 16-byte tag
    uint256 public constant MIN_SEALED_LENGTH = 1 + 65 + 12 + 78 + 16;
    uint256 public constant MAX_SEALED_LENGTH = 1024;

    struct Entry {
        bytes sealedAddress;
        uint32 keyVersion;
        uint64 updatedAt;
    }

    /// @notice The payout desk's encryption key: an uncompressed P-256 public key (0x04 || x || y).
    bytes public encryptionKey;
    uint32 public keyVersion;
    mapping(address holder => Entry) internal _entries;

    event EncryptionKeySet(uint32 indexed version, bytes key);
    event ShieldedAddressSet(address indexed holder, uint32 keyVersion, bytes sealedAddress);
    event ShieldedAddressCleared(address indexed holder);

    error NoEncryptionKey();
    error BadKey();
    error BadSealedAddress();

    constructor(address owner_) Ownable(owner_) {}

    /// @notice Rotate the desk key. Entries sealed to an older version stay readable by the desk, which keeps old keys.
    function setEncryptionKey(bytes calldata key) external onlyOwner {
        if (key.length != 65 || key[0] != 0x04) revert BadKey();
        encryptionKey = key;
        emit EncryptionKeySet(++keyVersion, key);
    }

    function setShieldedAddress(bytes calldata sealedAddress) external {
        if (keyVersion == 0) revert NoEncryptionKey();
        uint256 n = sealedAddress.length;
        if (n < MIN_SEALED_LENGTH || n > MAX_SEALED_LENGTH || sealedAddress[0] != 0x01) revert BadSealedAddress();
        _entries[msg.sender] = Entry(sealedAddress, keyVersion, uint64(block.timestamp));
        emit ShieldedAddressSet(msg.sender, keyVersion, sealedAddress);
    }

    function clearShieldedAddress() external {
        delete _entries[msg.sender];
        emit ShieldedAddressCleared(msg.sender);
    }

    function entryOf(address holder) external view returns (Entry memory) {
        return _entries[holder];
    }

    function isRegistered(address holder) external view returns (bool) {
        return _entries[holder].updatedAt != 0;
    }
}
