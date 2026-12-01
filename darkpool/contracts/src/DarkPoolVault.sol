// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

import {IDarkPoolVault} from "./interfaces/IDarkPoolVault.sol";
import {IWHYPE} from "./interfaces/IWHYPE.sol";

/// @title DarkPoolVault
/// @notice Custody for DARKPOOL. Users deposit allowlisted tokens and receive internal balances.
///         Trades settle by moving internal balances, so no external token calls happen during settlement.
/// @dev Security properties:
///      - Withdrawals can never be paused or blocked by the owner. De-allowlisting a token stops deposits only.
///      - Only the settlement contract (set once, immutable afterwards) can move internal balances, and
///        every batch of moves must net to zero per token: settlement cannot mint value.
///      - Deposits are measured by balance delta and must equal the requested amount (fee-on-transfer and
///        rebasing tokens are rejected rather than silently mis-accounted).
///      - Invariant: totalInternal[token] <= token.balanceOf(vault).
contract DarkPoolVault is IDarkPoolVault, Ownable2Step, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;

    IWHYPE public immutable WHYPE;

    address public settlement;

    mapping(address user => mapping(address token => uint256)) private _balances;
    mapping(address token => uint256) public totalInternal;
    mapping(address token => bool) public isTokenAllowed;
    /// @notice Guarded launch: max total internal balance per token (0 = uncapped). Applies to deposits only;
    ///         withdrawals and settlement are never limited by it.
    mapping(address token => uint256) public depositCap;

    modifier onlySettlement() {
        if (msg.sender != settlement) revert NotSettlement();
        _;
    }

    constructor(address owner_, IWHYPE whype_) Ownable(owner_) {
        if (address(whype_) == address(0)) revert ZeroAddress();
        WHYPE = whype_;
    }

    /// @notice One-shot wiring to the settlement contract. Cannot be changed afterwards.
    function setSettlement(address settlement_) external onlyOwner {
        if (settlement != address(0)) revert SettlementAlreadySet();
        if (settlement_ == address(0)) revert ZeroAddress();
        settlement = settlement_;
        emit SettlementSet(settlement_);
    }

    function setTokenAllowed(address token, bool allowed) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        isTokenAllowed[token] = allowed;
        emit TokenAllowed(token, allowed);
    }

    function setDepositCap(address token, uint256 cap) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        depositCap[token] = cap;
        emit DepositCapSet(token, cap);
    }

    // ───────────────────────────── deposits ─────────────────────────────

    function deposit(address token, uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (!isTokenAllowed[token]) revert TokenNotAllowed(token);
        _checkCap(token, amount);
        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - before;
        if (received != amount) revert TransferAmountMismatch(amount, received);
        _credit(msg.sender, token, amount);
        emit Deposited(msg.sender, token, amount);
    }

    /// @notice Deposit native HYPE; it is wrapped to WHYPE and credited as WHYPE.
    function depositNative() external payable nonReentrant {
        if (msg.value == 0) revert ZeroAmount();
        address token = address(WHYPE);
        if (!isTokenAllowed[token]) revert TokenNotAllowed(token);
        _checkCap(token, msg.value);
        uint256 before = WHYPE.balanceOf(address(this));
        WHYPE.deposit{value: msg.value}();
        uint256 received = WHYPE.balanceOf(address(this)) - before;
        if (received != msg.value) revert TransferAmountMismatch(msg.value, received);
        _credit(msg.sender, token, msg.value);
        emit Deposited(msg.sender, token, msg.value);
    }

    // ───────────────────────────── withdrawals (never pausable) ─────────────────────────────

    function withdraw(address token, uint256 amount, address to) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (to == address(0)) revert ZeroAddress();
        _debit(msg.sender, token, amount);
        IERC20(token).safeTransfer(to, amount);
        emit Withdrawn(msg.sender, token, amount, to);
    }

    /// @notice Withdraw WHYPE balance as native HYPE.
    function withdrawNative(uint256 amount, address payable to) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (to == address(0)) revert ZeroAddress();
        address token = address(WHYPE);
        _debit(msg.sender, token, amount);
        WHYPE.withdraw(amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert NativeTransferFailed();
        emit Withdrawn(msg.sender, token, amount, to);
    }

    /// @dev Accept native HYPE only from WHYPE unwraps.
    receive() external payable {
        if (msg.sender != address(WHYPE)) revert NativeTransferFailed();
    }

    // ───────────────────────────── settlement ─────────────────────────────

    /// @inheritdoc IDarkPoolVault
    function applyMoves(address[] calldata tokens, Move[] calldata debits, Move[] calldata credits)
        external
        onlySettlement
        nonReentrant
    {
        uint256 n = tokens.length;
        uint256[] memory debitSum = new uint256[](n);
        uint256[] memory creditSum = new uint256[](n);

        for (uint256 i; i < debits.length; ++i) {
            Move calldata m = debits[i];
            debitSum[_indexOf(tokens, m.token)] += m.amount;
            _debit(m.user, m.token, m.amount);
        }
        for (uint256 i; i < credits.length; ++i) {
            Move calldata m = credits[i];
            creditSum[_indexOf(tokens, m.token)] += m.amount;
            _credit(m.user, m.token, m.amount);
        }
        for (uint256 i; i < n; ++i) {
            if (debitSum[i] != creditSum[i]) revert UnbalancedMoves(tokens[i]);
        }
    }

    // ───────────────────────────── views ─────────────────────────────

    function balanceOf(address user, address token) external view returns (uint256) {
        return _balances[user][token];
    }

    // ───────────────────────────── internals ─────────────────────────────

    function _checkCap(address token, uint256 amount) private view {
        uint256 cap = depositCap[token];
        if (cap != 0 && totalInternal[token] + amount > cap) revert DepositCapExceeded(token, cap);
    }

    function _credit(address user, address token, uint256 amount) private {
        if (user == address(0)) revert ZeroAddress();
        _balances[user][token] += amount;
        totalInternal[token] += amount;
    }

    function _debit(address user, address token, uint256 amount) private {
        uint256 bal = _balances[user][token];
        if (bal < amount) revert InsufficientBalance(user, token, bal, amount);
        unchecked {
            _balances[user][token] = bal - amount;
            totalInternal[token] -= amount; // totalInternal >= any single balance
        }
    }

    function _indexOf(address[] calldata tokens, address token) private pure returns (uint256) {
        for (uint256 i; i < tokens.length; ++i) {
            if (tokens[i] == token) return i;
        }
        revert UnknownToken(token);
    }
}
