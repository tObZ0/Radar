// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title StockpotVault
/// @notice Holds the ETH that trading fees route to each pot (one pot per launched token, plus the $POT pot) and,
///         once per round, settles the whole pot to the ZEC payout desk, which pays it to the pot's top 100 holders
///         in shielded ZEC.
///
///         Why a desk: Robinhood Chain cannot send shielded Zcash. Each round, this contract sends the pot's ETH to the
///         payout desk and publishes only the round total, the number of holders paid and a Merkle root of the
///         per-holder allocations. Per-holder amounts are not written on-chain. The desk converts the ETH to ZEC and
///         pays every allocation as a shielded Zcash payment to the address the holder registered (encrypted) in the
///         ShieldedAddressRegistry. It then posts a receipt here: the ZEC total and a commitment to the payments.
///         A holder can check their own payment in their Zcash wallet, and the Zcash ledger shows neither who was paid
///         nor how much.
///
///         Trust model, stated plainly:
///           - The keeper picks recipients and weights off-chain (top 100 by lowest balance held over the last hour,
///             reproducible by anyone from the token's Transfer logs) and commits to them with `allocationRoot`.
///           - The payout desk custodies the ETH between settlement and the ZEC payment. Every round's ETH and every
///             ZEC receipt is an event, so a desk that stops paying is visible to everyone.
///           - Changing the desk takes DESK_CHANGE_DELAY, so holders see a new desk before it can receive any ETH.
contract StockpotVault is Ownable2Step, ReentrancyGuard {
    uint256 public constant MAX_RECIPIENTS = 100;
    uint256 public constant DESK_CHANGE_DELAY = 2 days;

    struct Round {
        uint256 eth; // ETH settled to the payout desk for conversion to ZEC
        bytes32 allocationRoot; // Merkle root of (pot, round, holder, weight, ethWei, salt) leaves
        uint32 recipients; // holders allocated in this round (at most 100)
        uint64 settledAt;
        uint64 lastPaidAt; // last time the desk posted a ZEC receipt for this round
        uint64 zecPaidZat; // shielded ZEC paid so far for this round, in zatoshi (1 ZEC = 1e8)
        uint32 receipts; // number of receipts posted (late registrants are paid in later batches)
    }

    address public launchpad;
    address public payoutDesk;
    address public pendingPayoutDesk;
    uint256 public pendingPayoutDeskAt;
    uint256 public minRoundInterval = 55 minutes;
    mapping(address => bool) public isKeeper;

    mapping(address pot => bool) public isPot;
    mapping(address pot => uint256) public potBalance;
    mapping(address pot => uint256) public lastRoundAt;
    mapping(address pot => uint256) public roundCount;
    mapping(address pot => uint256) public totalSettledEth;
    mapping(address pot => uint256) public totalZecPaidZat;
    mapping(address pot => mapping(uint256 round => Round)) internal _rounds;

    event LaunchpadSet(address launchpad);
    event KeeperSet(address keeper, bool allowed);
    event MinRoundIntervalSet(uint256 seconds_);
    event PayoutDeskProposed(address desk, uint256 activeAt);
    event PayoutDeskSet(address desk);
    event PotRegistered(address indexed pot, bool enabled);
    event Deposited(address indexed pot, address indexed from, uint256 amount);
    event RoundSettled(address indexed pot, uint256 indexed round, uint256 eth, uint32 recipients, bytes32 allocationRoot, address desk);
    event ZecPaid(address indexed pot, uint256 indexed round, uint64 zecPaidZat, uint32 payments, bytes32 paymentsRoot);

    error NotLaunchpad();
    error NotKeeper();
    error NotDesk();
    error UnknownPot();
    error BadRound();
    error TooSoon(uint256 nextAt);
    error EmptyPot();
    error NoDesk();
    error DeskNotReady(uint256 activeAt);
    error EthTransferFailed();

    modifier onlyKeeper() {
        if (!isKeeper[msg.sender]) revert NotKeeper();
        _;
    }

    constructor(address owner_, address payoutDesk_) Ownable(owner_) {
        payoutDesk = payoutDesk_;
        emit PayoutDeskSet(payoutDesk_);
    }

    // ---------------------------------------------------------------- admin

    function setLaunchpad(address launchpad_) external onlyOwner {
        launchpad = launchpad_;
        emit LaunchpadSet(launchpad_);
    }

    function setKeeper(address keeper, bool allowed) external onlyOwner {
        isKeeper[keeper] = allowed;
        emit KeeperSet(keeper, allowed);
    }

    function setMinRoundInterval(uint256 seconds_) external onlyOwner {
        require(seconds_ <= 1 days, "interval too long");
        minRoundInterval = seconds_;
        emit MinRoundIntervalSet(seconds_);
    }

    /// @notice Start a desk change. It can be applied after DESK_CHANGE_DELAY, giving holders time to see it.
    function proposePayoutDesk(address desk) external onlyOwner {
        pendingPayoutDesk = desk;
        pendingPayoutDeskAt = block.timestamp + DESK_CHANGE_DELAY;
        emit PayoutDeskProposed(desk, pendingPayoutDeskAt);
    }

    function applyPayoutDesk() external onlyOwner {
        if (pendingPayoutDeskAt == 0 || block.timestamp < pendingPayoutDeskAt) revert DeskNotReady(pendingPayoutDeskAt);
        payoutDesk = pendingPayoutDesk;
        pendingPayoutDesk = address(0);
        pendingPayoutDeskAt = 0;
        emit PayoutDeskSet(payoutDesk);
    }

    /// @notice Owner enables a pot the launchpad does not manage (the $POT platform pot).
    function setPot(address pot, bool enabled) external onlyOwner {
        isPot[pot] = enabled;
        emit PotRegistered(pot, enabled);
    }

    // ------------------------------------------------------------- launchpad

    function registerPot(address pot) external {
        if (msg.sender != launchpad) revert NotLaunchpad();
        isPot[pot] = true;
        emit PotRegistered(pot, true);
    }

    /// @notice Anyone may top up a pot (fees from the launchpad, a project's treasury, a sponsor...).
    function deposit(address pot) external payable {
        require(msg.value > 0, "zero deposit");
        if (!isPot[pot]) revert UnknownPot();
        potBalance[pot] += msg.value;
        emit Deposited(pot, msg.sender, msg.value);
    }

    // ----------------------------------------------------------------- rounds

    /// @notice Settle the whole pot to the payout desk for this round's shielded ZEC payout.
    /// @param allocationRoot Merkle root of the round's allocations; each holder can fetch their own leaf and proof.
    /// @param recipients number of holders allocated (1 to 100).
    function executeRound(address pot, bytes32 allocationRoot, uint32 recipients) external onlyKeeper nonReentrant {
        if (recipients == 0 || recipients > MAX_RECIPIENTS || allocationRoot == bytes32(0)) revert BadRound();
        address desk = payoutDesk;
        if (desk == address(0)) revert NoDesk();

        uint256 nextAt = lastRoundAt[pot] + minRoundInterval;
        if (lastRoundAt[pot] != 0 && block.timestamp < nextAt) revert TooSoon(nextAt);

        uint256 amount = potBalance[pot];
        if (amount == 0) revert EmptyPot();

        potBalance[pot] = 0;
        lastRoundAt[pot] = block.timestamp;
        uint256 round = ++roundCount[pot];
        totalSettledEth[pot] += amount;
        Round storage r = _rounds[pot][round];
        r.eth = amount;
        r.allocationRoot = allocationRoot;
        r.recipients = recipients;
        r.settledAt = uint64(block.timestamp);

        (bool ok,) = desk.call{value: amount}("");
        if (!ok) revert EthTransferFailed();
        emit RoundSettled(pot, round, amount, recipients, allocationRoot, desk);
    }

    /// @notice The desk (or a keeper) posts a receipt for shielded ZEC paid against a round. It moves no funds.
    /// @param zecPaidZat ZEC paid in this batch, in zatoshi.
    /// @param payments number of shielded payments in this batch.
    /// @param paymentsRoot commitment to the batch: (holder, zatoshi, Zcash txid, salt) leaves. It reveals nothing on
    ///        its own; a holder can be given their leaf to check against it.
    function confirmZecPayout(address pot, uint256 round, uint64 zecPaidZat, uint32 payments, bytes32 paymentsRoot) external {
        if (msg.sender != payoutDesk && !isKeeper[msg.sender]) revert NotDesk();
        Round storage r = _rounds[pot][round];
        if (r.settledAt == 0 || payments == 0 || paymentsRoot == bytes32(0)) revert BadRound();
        r.zecPaidZat += zecPaidZat;
        r.receipts += 1;
        r.lastPaidAt = uint64(block.timestamp);
        totalZecPaidZat[pot] += zecPaidZat;
        emit ZecPaid(pot, round, zecPaidZat, payments, paymentsRoot);
    }

    // ------------------------------------------------------------------ views

    function roundOf(address pot, uint256 round) external view returns (Round memory) {
        return _rounds[pot][round];
    }

    function nextRoundAt(address pot) external view returns (uint256) {
        return lastRoundAt[pot] == 0 ? 0 : lastRoundAt[pot] + minRoundInterval;
    }
}
