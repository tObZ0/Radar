// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title LaunchPair
/// @notice Minimal constant-product (x*y=k) market between a LaunchToken and native HYPE, 0.30% fee.
///         The pair is its own LP token. Reserves are tracked internally (not from balances), so direct
///         donations cannot move the price. The protocol owns this pool so the liquidity lock is enforced
///         by custody of the LP shares, without relying on an external DEX whose LP it does not control.
contract LaunchPair is ERC20, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant FEE_BPS = 30;
    uint256 public constant MINIMUM_LIQUIDITY = 1000;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;

    IERC20 public immutable token;
    uint256 public reserveToken;
    uint256 public reserveNative;

    event Mint(address indexed sender, address indexed to, uint256 tokenAmount, uint256 nativeAmount, uint256 shares);
    event Burn(address indexed sender, address indexed to, uint256 tokenAmount, uint256 nativeAmount, uint256 shares);
    event Swap(address indexed sender, address indexed to, bool nativeIn, uint256 amountIn, uint256 amountOut);
    event Sync(uint256 reserveToken, uint256 reserveNative);

    error Expired();
    error InsufficientOutput();
    error InsufficientLiquidity();
    error ZeroAmount();
    error TransferFailed();

    constructor(IERC20 token_) ERC20("Nocturne Launch LP", "NLP") {
        token = token_;
    }

    modifier beforeDeadline(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        _;
    }

    // ---------------------------------------------------------------- liquidity

    /// @notice Add liquidity. `tokenAmount` is pulled with transferFrom; HYPE is msg.value.
    ///         After the first deposit, amounts must respect the current ratio; any excess of either side
    ///         is not refunded automatically, so callers should quote with `quoteAdd` first.
    function addLiquidity(uint256 tokenAmount, address to, uint256 minShares, uint256 deadline)
        external
        payable
        nonReentrant
        beforeDeadline(deadline)
        returns (uint256 shares)
    {
        if (tokenAmount == 0 || msg.value == 0) revert ZeroAmount();
        token.safeTransferFrom(msg.sender, address(this), tokenAmount);

        uint256 supply = totalSupply();
        if (supply == 0) {
            shares = Math.sqrt(tokenAmount * msg.value) - MINIMUM_LIQUIDITY;
            _mint(DEAD, MINIMUM_LIQUIDITY);
        } else {
            shares = Math.min(tokenAmount * supply / reserveToken, msg.value * supply / reserveNative);
        }
        if (shares == 0 || shares < minShares) revert InsufficientLiquidity();
        _mint(to, shares);
        reserveToken += tokenAmount;
        reserveNative += msg.value;
        emit Mint(msg.sender, to, tokenAmount, msg.value, shares);
        emit Sync(reserveToken, reserveNative);
    }

    function removeLiquidity(uint256 shares, address to, uint256 minToken, uint256 minNative, uint256 deadline)
        external
        nonReentrant
        beforeDeadline(deadline)
        returns (uint256 tokenOut, uint256 nativeOut)
    {
        if (shares == 0) revert ZeroAmount();
        uint256 supply = totalSupply();
        tokenOut = shares * reserveToken / supply;
        nativeOut = shares * reserveNative / supply;
        if (tokenOut < minToken || nativeOut < minNative) revert InsufficientOutput();
        _burn(msg.sender, shares);
        reserveToken -= tokenOut;
        reserveNative -= nativeOut;
        token.safeTransfer(to, tokenOut);
        _sendNative(to, nativeOut);
        emit Burn(msg.sender, to, tokenOut, nativeOut, shares);
        emit Sync(reserveToken, reserveNative);
    }

    // ---------------------------------------------------------------- swaps

    function swapExactNativeForTokens(uint256 minOut, address to, uint256 deadline)
        external
        payable
        nonReentrant
        beforeDeadline(deadline)
        returns (uint256 out)
    {
        if (msg.value == 0) revert ZeroAmount();
        out = getAmountOut(msg.value, reserveNative, reserveToken);
        if (out == 0 || out < minOut) revert InsufficientOutput();
        reserveNative += msg.value;
        reserveToken -= out;
        token.safeTransfer(to, out);
        emit Swap(msg.sender, to, true, msg.value, out);
        emit Sync(reserveToken, reserveNative);
    }

    function swapExactTokensForNative(uint256 amountIn, uint256 minOut, address to, uint256 deadline)
        external
        nonReentrant
        beforeDeadline(deadline)
        returns (uint256 out)
    {
        if (amountIn == 0) revert ZeroAmount();
        // Measure the amount actually received; LaunchTokens have no transfer fee, but stay defensive.
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amountIn);
        uint256 received = token.balanceOf(address(this)) - before;
        out = getAmountOut(received, reserveToken, reserveNative);
        if (out == 0 || out < minOut) revert InsufficientOutput();
        reserveToken += received;
        reserveNative -= out;
        _sendNative(to, out);
        emit Swap(msg.sender, to, false, received, out);
        emit Sync(reserveToken, reserveNative);
    }

    // ---------------------------------------------------------------- views

    function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut) public pure returns (uint256) {
        if (reserveIn == 0 || reserveOut == 0) revert InsufficientLiquidity();
        uint256 inWithFee = amountIn * (10_000 - FEE_BPS);
        return inWithFee * reserveOut / (reserveIn * 10_000 + inWithFee);
    }

    function quoteNativeIn(uint256 nativeIn) external view returns (uint256) {
        return getAmountOut(nativeIn, reserveNative, reserveToken);
    }

    function quoteTokenIn(uint256 tokenIn) external view returns (uint256) {
        return getAmountOut(tokenIn, reserveToken, reserveNative);
    }

    function _sendNative(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
