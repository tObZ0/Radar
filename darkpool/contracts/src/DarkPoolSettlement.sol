// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

import {OrderLib} from "./libraries/OrderLib.sol";
import {IDarkPoolVault} from "./interfaces/IDarkPoolVault.sol";
import {IMatcherRegistry} from "./interfaces/IMatcherRegistry.sol";

/// @title DarkPoolSettlement
/// @notice Verifies and executes DARKPOOL trades against internal vault balances.
///
///         Batch path: the Sealed Matcher signs a uniform-price batch for one market. Anyone may submit it
///         (the relayer normally does), and the contract re-checks every user signature and constraint.
///
///         OTC path: two makers sign orders that name each other as `counterparty`; either maker submits.
///
///         Guarantees that hold even against a malicious matcher (see docs/02-ARCHITECTURE.md §2.4):
///         no fill below the signed limit (net of fees); no fill outside [validAfter, expiry]; no fill after
///         cancel or epoch bump; no overfill; no duplicate fill of one order in one batch; one price per batch;
///         per-batch size cap and minimum fill interval; per-token conservation (enforced again by the vault).
contract DarkPoolSettlement is EIP712, Ownable2Step, Pausable, ReentrancyGuardTransient {
    using OrderLib for OrderLib.Order;

    // ───────────────────────────── types ─────────────────────────────

    struct Market {
        address base;
        address quote;
        bool enabled;
    }

    struct OrderState {
        uint128 sold; // cumulative sellFilled
        uint64 lastFillAt; // timestamp of last fill (0 = never)
        uint64 lastBatchId; // last batch this order was filled in
        uint128 bought; // cumulative gross buyFilled
    }

    // ───────────────────────────── errors ─────────────────────────────

    error ZeroAddress();
    error NotGuardian();
    error FeeTooHigh(uint16 bps);
    error MarketDisabled(bytes32 marketId);
    error InvalidMarket();
    error StaleBatch(uint64 batchId, uint64 lastBatchId);
    error BatchExpired(uint64 deadline);
    error EmptyBatch();
    error ZeroPrice();
    error NoMatcher();
    error InvalidMatcherSignature();
    error InvalidOrderSignature(bytes32 orderHash);
    error OrderNotYetValid(bytes32 orderHash);
    error OrderExpired(bytes32 orderHash);
    error OrderCancelled(bytes32 orderHash);
    error StaleEpoch(bytes32 orderHash);
    error WrongMarket(bytes32 orderHash);
    error CounterpartyRestricted(bytes32 orderHash);
    error ZeroFill(bytes32 orderHash);
    error Overfill(bytes32 orderHash);
    error FillBelowMinimum(bytes32 orderHash);
    error FillAboveBatchCap(bytes32 orderHash);
    error FillTooSoon(bytes32 orderHash);
    error DuplicateFillInBatch(bytes32 orderHash);
    error LimitPriceViolated(bytes32 orderHash);
    error NonUniformPrice(bytes32 orderHash);
    error NotOtcParty();
    error OtcMismatch();
    error SelfTrade();

    // ───────────────────────────── events ─────────────────────────────

    event MarketSet(bytes32 indexed marketId, address indexed base, address indexed quote, bool enabled);
    event FeeSet(uint16 bps, address recipient);
    event GuardianSet(address guardian);
    /// @dev The maker is intentionally not indexed; it is still derivable from calldata (documented leakage).
    event OrderFilled(bytes32 indexed orderHash, uint128 sellFilled, uint128 buyFilled, uint128 fee);
    event BatchSettled(
        bytes32 indexed marketId, uint64 indexed batchId, uint256 priceX18, uint256 baseVolume, uint256 fills
    );
    event OtcSettled(bytes32 indexed orderHashA, bytes32 indexed orderHashB);
    event OrdersCancelled(address indexed maker, bytes32[] orderHashes);
    event EpochBumped(address indexed maker, uint64 newEpoch);

    // ───────────────────────────── storage ─────────────────────────────

    uint16 public constant MAX_FEE_BPS = 30;
    uint256 private constant PRICE_ONE = 1e18;

    IDarkPoolVault public immutable VAULT;
    IMatcherRegistry public immutable REGISTRY;

    address public guardian;
    uint16 public feeBps;
    address public feeRecipient;

    mapping(bytes32 marketId => Market) public markets;
    mapping(bytes32 marketId => uint64) public lastBatchId;
    mapping(bytes32 orderHash => OrderState) public orderState;
    mapping(address maker => mapping(bytes32 orderHash => bool)) public cancelled;
    mapping(address maker => uint64) public makerEpoch;

    constructor(address owner_, address guardian_, IDarkPoolVault vault_, IMatcherRegistry registry_)
        EIP712("DARKPOOL", "1")
        Ownable(owner_)
    {
        if (guardian_ == address(0) || address(vault_) == address(0) || address(registry_) == address(0)) {
            revert ZeroAddress();
        }
        guardian = guardian_;
        VAULT = vault_;
        REGISTRY = registry_;
        feeRecipient = owner_;
        emit GuardianSet(guardian_);
    }

    // ───────────────────────────── admin ─────────────────────────────

    function marketIdOf(address base, address quote) public pure returns (bytes32) {
        return keccak256(abi.encode(base, quote));
    }

    function setMarket(address base, address quote, bool enabled) external onlyOwner {
        if (base == address(0) || quote == address(0)) revert ZeroAddress();
        if (base == quote) revert InvalidMarket();
        bytes32 id = marketIdOf(base, quote);
        markets[id] = Market({base: base, quote: quote, enabled: enabled});
        emit MarketSet(id, base, quote, enabled);
    }

    function setFee(uint16 bps, address recipient) external onlyOwner {
        if (bps > MAX_FEE_BPS) revert FeeTooHigh(bps);
        if (recipient == address(0)) revert ZeroAddress();
        feeBps = bps;
        feeRecipient = recipient;
        emit FeeSet(bps, recipient);
    }

    function setGuardian(address guardian_) external onlyOwner {
        if (guardian_ == address(0)) revert ZeroAddress();
        guardian = guardian_;
        emit GuardianSet(guardian_);
    }

    /// @notice Pauses settlement only. Vault withdrawals are unaffected.
    function pause() external {
        if (msg.sender != guardian && msg.sender != owner()) revert NotGuardian();
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ───────────────────────────── user actions ─────────────────────────────

    /// @notice Cancel specific orders by hash. Reveals only opaque hashes.
    function cancel(bytes32[] calldata orderHashes) external {
        for (uint256 i; i < orderHashes.length; ++i) {
            cancelled[msg.sender][orderHashes[i]] = true;
        }
        emit OrdersCancelled(msg.sender, orderHashes);
    }

    /// @notice Cancel every open order signed under the current epoch.
    function bumpEpoch() external {
        uint64 e = ++makerEpoch[msg.sender];
        emit EpochBumped(msg.sender, e);
    }

    // ───────────────────────────── batch settlement ─────────────────────────────

    function settleBatch(OrderLib.Batch calldata b, bytes calldata matcherSig) external whenNotPaused nonReentrant {
        Market memory m = markets[b.marketId];
        if (!m.enabled) revert MarketDisabled(b.marketId);
        uint64 last = lastBatchId[b.marketId];
        if (b.batchId <= last) revert StaleBatch(b.batchId, last);
        if (block.timestamp > b.deadline) revert BatchExpired(b.deadline);
        uint256 n = b.fills.length;
        if (n == 0) revert EmptyBatch();
        if (b.priceX18 == 0) revert ZeroPrice();

        bytes32[] memory orderHashes = new bytes32[](n);
        bytes32[] memory commits = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            OrderLib.Fill calldata f = b.fills[i];
            bytes32 h = f.order.hashOrder();
            orderHashes[i] = h;
            commits[i] = OrderLib.hashFillCommit(h, f.sellFilled, f.buyFilled);
        }
        _verifyMatcher(OrderLib.hashBatch(b.marketId, b.batchId, b.priceX18, b.deadline, commits), matcherSig);

        lastBatchId[b.marketId] = b.batchId;

        IDarkPoolVault.Move[] memory debits = new IDarkPoolVault.Move[](n);
        IDarkPoolVault.Move[] memory credits = new IDarkPoolVault.Move[](2 * n);
        uint256 baseVolume = 0;
        for (uint256 i; i < n; ++i) {
            OrderLib.Fill calldata f = b.fills[i];
            bytes32 h = orderHashes[i];
            if (f.order.counterparty != address(0)) revert CounterpartyRestricted(h);

            bool sellsBase = f.order.sellToken == m.base && f.order.buyToken == m.quote;
            if (!sellsBase && !(f.order.sellToken == m.quote && f.order.buyToken == m.base)) revert WrongMarket(h);

            // Uniform price: quote == floor(base * price / 1e18) or one atom above (rounding slack).
            uint256 baseAmt = sellsBase ? f.sellFilled : f.buyFilled;
            uint256 quoteAmt = sellsBase ? f.buyFilled : f.sellFilled;
            uint256 expected = Math.mulDiv(baseAmt, b.priceX18, PRICE_ONE);
            if (quoteAmt != expected && quoteAmt != expected + 1) revert NonUniformPrice(h);
            if (sellsBase) baseVolume += baseAmt;

            OrderState storage s = orderState[h];
            if (s.lastBatchId >= b.batchId) revert DuplicateFillInBatch(h);
            uint128 fee = _validateAndRecord(f, h, s);
            s.lastBatchId = b.batchId;

            debits[i] = IDarkPoolVault.Move(f.order.maker, f.order.sellToken, f.sellFilled);
            credits[2 * i] = IDarkPoolVault.Move(f.order.maker, f.order.buyToken, f.buyFilled - fee);
            credits[2 * i + 1] = IDarkPoolVault.Move(feeRecipient, f.order.buyToken, fee);
        }

        address[] memory tokens = new address[](2);
        tokens[0] = m.base;
        tokens[1] = m.quote;
        VAULT.applyMoves(tokens, debits, credits); // reverts unless per-token debits == credits

        emit BatchSettled(b.marketId, b.batchId, b.priceX18, baseVolume, n);
    }

    // ───────────────────────────── OTC settlement ─────────────────────────────

    function settleOtc(OrderLib.Fill calldata a, OrderLib.Fill calldata b) external whenNotPaused nonReentrant {
        address makerA = a.order.maker;
        address makerB = b.order.maker;
        if (makerA == makerB) revert SelfTrade();
        if (msg.sender != makerA && msg.sender != makerB) revert NotOtcParty();
        if (a.order.counterparty != makerB || b.order.counterparty != makerA) revert OtcMismatch();
        if (a.order.sellToken != b.order.buyToken || a.order.buyToken != b.order.sellToken) revert OtcMismatch();
        if (a.sellFilled != b.buyFilled || b.sellFilled != a.buyFilled) revert OtcMismatch();

        bytes32 ha = a.order.hashOrder();
        bytes32 hb = b.order.hashOrder();
        uint128 feeA = _validateAndRecord(a, ha, orderState[ha]);
        uint128 feeB = _validateAndRecord(b, hb, orderState[hb]);

        address[] memory tokens = new address[](2);
        tokens[0] = a.order.sellToken;
        tokens[1] = b.order.sellToken;
        IDarkPoolVault.Move[] memory debits = new IDarkPoolVault.Move[](2);
        debits[0] = IDarkPoolVault.Move(makerA, a.order.sellToken, a.sellFilled);
        debits[1] = IDarkPoolVault.Move(makerB, b.order.sellToken, b.sellFilled);
        IDarkPoolVault.Move[] memory credits = new IDarkPoolVault.Move[](4);
        credits[0] = IDarkPoolVault.Move(makerA, a.order.buyToken, a.buyFilled - feeA);
        credits[1] = IDarkPoolVault.Move(feeRecipient, a.order.buyToken, feeA);
        credits[2] = IDarkPoolVault.Move(makerB, b.order.buyToken, b.buyFilled - feeB);
        credits[3] = IDarkPoolVault.Move(feeRecipient, b.order.buyToken, feeB);
        VAULT.applyMoves(tokens, debits, credits);

        emit OtcSettled(ha, hb);
    }

    // ───────────────────────────── views ─────────────────────────────

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function orderDigest(OrderLib.Order calldata o) external view returns (bytes32) {
        return _hashTypedDataV4(o.hashOrder());
    }

    function batchDigest(bytes32 marketId, uint64 batchId, uint256 priceX18, uint64 deadline, bytes32[] calldata commits)
        external
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(OrderLib.hashBatch(marketId, batchId, priceX18, deadline, commits));
    }

    function remaining(OrderLib.Order calldata o) external view returns (uint128) {
        OrderState storage st = orderState[o.hashOrder()];
        if (o.maxBuyAmount != 0 && st.bought >= o.maxBuyAmount) return 0;
        return o.sellAmount - st.sold;
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _verifyMatcher(bytes32 structHash, bytes calldata sig) private view {
        address signer = REGISTRY.signer();
        if (signer == address(0)) revert NoMatcher();
        if (!SignatureChecker.isValidSignatureNow(signer, _hashTypedDataV4(structHash), sig)) {
            revert InvalidMatcherSignature();
        }
    }

    /// @dev Checks one order + fill against every user-signed constraint, records the fill and returns the fee.
    function _validateAndRecord(OrderLib.Fill calldata f, bytes32 h, OrderState storage s)
        private
        returns (uint128 fee)
    {
        OrderLib.Order calldata o = f.order;

        if (!SignatureChecker.isValidSignatureNow(o.maker, _hashTypedDataV4(h), f.signature)) {
            revert InvalidOrderSignature(h);
        }
        if (block.timestamp < o.validAfter) revert OrderNotYetValid(h);
        if (block.timestamp > o.expiry) revert OrderExpired(h);
        if (cancelled[o.maker][h]) revert OrderCancelled(h);
        if (o.epoch != makerEpoch[o.maker]) revert StaleEpoch(h);
        if (f.sellFilled == 0 || f.buyFilled == 0) revert ZeroFill(h);

        uint128 sold = s.sold;
        uint128 rem = o.sellAmount - sold; // o.sellAmount >= sold by construction
        if (f.sellFilled > rem) revert Overfill(h);
        uint256 boughtAfter = uint256(s.bought) + f.buyFilled;
        if (o.maxBuyAmount != 0 && boughtAfter > o.maxBuyAmount) revert Overfill(h);
        // Partial fills must respect the minimum, except a fill that completes the order (either cap).
        bool completes = f.sellFilled == rem || (o.maxBuyAmount != 0 && boughtAfter == o.maxBuyAmount);
        if (f.sellFilled < o.minFillSell && !completes) revert FillBelowMinimum(h);
        if (o.maxFillPerBatch != 0 && f.sellFilled > o.maxFillPerBatch) revert FillAboveBatchCap(h);
        if (s.lastFillAt != 0 && block.timestamp < uint256(s.lastFillAt) + o.minFillInterval) revert FillTooSoon(h);

        fee = uint128((uint256(f.buyFilled) * feeBps) / 10_000);
        // Limit, net of fee: net / sellFilled >= minBuyAmount / sellAmount (cross-multiplied, exact in uint256).
        if (uint256(f.buyFilled - fee) * o.sellAmount < uint256(o.minBuyAmount) * f.sellFilled) {
            revert LimitPriceViolated(h);
        }

        s.sold = sold + f.sellFilled;
        s.bought = uint128(boughtAfter);
        s.lastFillAt = uint64(block.timestamp);
        emit OrderFilled(h, f.sellFilled, f.buyFilled, fee);
    }
}
