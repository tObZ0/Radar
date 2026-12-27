// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {BaseMarket} from "./BaseMarket.sol";

/// @title Fair Launch: fixed-price shares
/// @notice 1,000 shares of 500,000 tokens each (50% of supply). The other 50% goes to the pool, which
///         therefore opens at the same price every buyer paid.
contract FairMarket is BaseMarket {
    using SafeERC20 for IERC20;

    uint256 public constant SALE = 500_000_000e18;
    uint256 public constant TOTAL_SHARES = 1_000;
    uint256 public constant TOKENS_PER_SHARE = SALE / TOTAL_SHARES;

    error WalletLimit();
    error NotEnoughShares();

    constructor(address factory_) BaseMarket(factory_) {}

    function saleSupply() public pure override returns (uint256) {
        return SALE;
    }

    function sharePrice() public view returns (uint256) {
        return target / TOTAL_SHARES;
    }

    function sharesOf(address account) public view returns (uint256) {
        return IERC20(address(token)).balanceOf(account) / TOKENS_PER_SHARE;
    }

    /// @notice Buy whole shares. The 1% fee is added to the share price. Unused quote is refunded.
    function buyShares(uint256 shares, uint256 maxQuoteIn, uint256 deadline)
        external
        payable
        nonReentrant
        trading(deadline)
        returns (uint256 paid)
    {
        if (shares == 0) revert ZeroAmount();
        uint256 tokensOut = shares * TOKENS_PER_SHARE;
        if (tokensOut > SALE - sold) revert NotEnoughShares();
        if (maxSharesPerWallet != 0 && sharesOf(msg.sender) + shares > maxSharesPerWallet) revert WalletLimit();

        uint256 cost = shares * sharePrice();
        uint256 fee = (cost * FEE_BPS) / BPS;
        paid = cost + fee;
        if (paid > maxQuoteIn) revert Slippage();
        // Native payments send maxQuoteIn and are refunded; ERC-20 payments pull the exact amount.
        uint256 received = _takeQuote(msg.value != 0 ? maxQuoteIn : paid);
        if (received < paid) revert Slippage();

        raised += cost;
        sold += tokensOut;
        (uint256 creatorFee, uint256 platformFee) = _bookFee(fee);
        emit Trade(msg.sender, true, paid, tokensOut, creatorFee, platformFee, raised, sold);

        IERC20(address(token)).safeTransfer(msg.sender, tokensOut);
        if (sold == SALE) _graduate();
        _sendQuote(msg.sender, received - paid);
    }

    function sellShares(uint256 shares, uint256 minQuoteOut, uint256 deadline)
        external
        nonReentrant
        trading(deadline)
        returns (uint256 quoteOut)
    {
        if (shares == 0) revert ZeroAmount();
        uint256 tokensIn = shares * TOKENS_PER_SHARE;
        token.marketPull(msg.sender, tokensIn);
        uint256 gross = shares * sharePrice();
        uint256 fee = (gross * FEE_BPS) / BPS;
        quoteOut = gross - fee;
        if (quoteOut < minQuoteOut) revert Slippage();

        raised -= gross;
        sold -= tokensIn;
        (uint256 creatorFee, uint256 platformFee) = _bookFee(fee);
        emit Trade(msg.sender, false, quoteOut, tokensIn, creatorFee, platformFee, raised, sold);
        _sendQuote(msg.sender, quoteOut);
    }
}
