// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @title OrderLib
/// @notice EIP-712 struct definitions and hashing for DARKPOOL orders and matcher batches.
/// @dev Every order is "sell `sellAmount` of `sellToken` for at least `minBuyAmount` of `buyToken`".
///      Buy and sell intents are both expressed this way, so on-chain logic never depends on
///      a base/quote convention for limit checks.
library OrderLib {
    struct Order {
        address maker; // signer: EOA or ERC-1271 contract wallet
        address sellToken;
        address buyToken;
        uint128 sellAmount; // total amount the maker is willing to sell
        uint128 minBuyAmount; // limit: net proceeds for the full sellAmount (pro-rata for partial fills)
        uint128 maxBuyAmount; // 0 = unlimited; cap on cumulative gross buyFilled ("buy exactly N" orders)
        uint128 minFillSell; // smallest acceptable partial fill (anti-dust / anti-probing)
        uint128 maxFillPerBatch; // 0 = unlimited; large-order slicing cap
        uint32 minFillInterval; // seconds between fills; TWAP pacing
        uint64 validAfter;
        uint64 expiry;
        uint64 epoch; // must equal the maker's current epoch; bumpEpoch() cancels all
        address counterparty; // 0 = any (batch path); non-zero = OTC-only, restricted to this maker
        bytes32 salt; // 256-bit random; makes the order hash unlinkable and unguessable
    }

    /// @notice A matcher-proposed fill of one order inside a batch.
    struct Fill {
        Order order;
        bytes signature;
        uint128 sellFilled; // gross amount debited from the maker
        uint128 buyFilled; // gross amount credited before protocol fee
    }

    /// @notice A matcher-signed uniform-price batch for one market.
    struct Batch {
        bytes32 marketId;
        uint64 batchId; // strictly increasing per market
        uint256 priceX18; // quote atoms per 1e18 base atoms
        uint64 deadline;
        Fill[] fills;
    }

    bytes32 internal constant ORDER_TYPEHASH = keccak256(
        "Order(address maker,address sellToken,address buyToken,uint128 sellAmount,uint128 minBuyAmount,uint128 maxBuyAmount,uint128 minFillSell,uint128 maxFillPerBatch,uint32 minFillInterval,uint64 validAfter,uint64 expiry,uint64 epoch,address counterparty,bytes32 salt)"
    );

    bytes32 internal constant FILL_COMMIT_TYPEHASH =
        keccak256("FillCommit(bytes32 orderHash,uint128 sellFilled,uint128 buyFilled)");

    bytes32 internal constant BATCH_TYPEHASH = keccak256(
        "Batch(bytes32 marketId,uint64 batchId,uint256 priceX18,uint64 deadline,FillCommit[] fills)FillCommit(bytes32 orderHash,uint128 sellFilled,uint128 buyFilled)"
    );

    function hashOrder(Order calldata o) internal pure returns (bytes32) {
        // Encoded in two halves to stay within the legacy-codegen stack limit.
        bytes memory head = abi.encode(
            ORDER_TYPEHASH, o.maker, o.sellToken, o.buyToken, o.sellAmount, o.minBuyAmount, o.maxBuyAmount
        );
        bytes memory tail = abi.encode(
            o.minFillSell, o.maxFillPerBatch, o.minFillInterval, o.validAfter, o.expiry, o.epoch, o.counterparty, o.salt
        );
        return keccak256(bytes.concat(head, tail));
    }

    function hashFillCommit(bytes32 orderHash, uint128 sellFilled, uint128 buyFilled)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(FILL_COMMIT_TYPEHASH, orderHash, sellFilled, buyFilled));
    }

    /// @dev `fillCommitHashes` must be the hashFillCommit of each fill, in batch order.
    function hashBatch(bytes32 marketId, uint64 batchId, uint256 priceX18, uint64 deadline, bytes32[] memory fillCommitHashes)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(
            abi.encode(BATCH_TYPEHASH, marketId, batchId, priceX18, deadline, keccak256(abi.encodePacked(fillCommitHashes)))
        );
    }
}
