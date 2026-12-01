// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

interface IDarkPoolVault {
    struct Move {
        address user;
        address token;
        uint256 amount;
    }

    event Deposited(address indexed user, address indexed token, uint256 amount);
    event Withdrawn(address indexed user, address indexed token, uint256 amount, address to);
    event TokenAllowed(address indexed token, bool allowed);
    event SettlementSet(address indexed settlement);
    event DepositCapSet(address indexed token, uint256 cap);

    error NotSettlement();
    error TokenNotAllowed(address token);
    error ZeroAmount();
    error ZeroAddress();
    error InsufficientBalance(address user, address token, uint256 balance, uint256 needed);
    error TransferAmountMismatch(uint256 expected, uint256 received);
    error SettlementAlreadySet();
    error UnbalancedMoves(address token);
    error UnknownToken(address token);
    error NativeTransferFailed();
    error DepositCapExceeded(address token, uint256 cap);

    function deposit(address token, uint256 amount) external;
    function depositNative() external payable;
    function withdraw(address token, uint256 amount, address to) external;
    function withdrawNative(uint256 amount, address payable to) external;
    function balanceOf(address user, address token) external view returns (uint256);
    function totalInternal(address token) external view returns (uint256);
    function isTokenAllowed(address token) external view returns (bool);

    /// @notice Apply debits and credits atomically; per token, sum(debits) must equal sum(credits).
    function applyMoves(address[] calldata tokens, Move[] calldata debits, Move[] calldata credits) external;
}
