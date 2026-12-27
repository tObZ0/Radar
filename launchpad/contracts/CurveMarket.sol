// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {BaseMarket} from "./BaseMarket.sol";

/// @title Bonding curve for Tax-free and Taxed launches
/// @notice Sells 80% of supply on a constant-product curve with virtual reserves; 20% goes to the pool.
/// @dev    Virtual reserves are target/3 quote and 3200/3 million tokens. With those values the curve
///         raises exactly `target`, and its final price equals the opening pool price
///         (target / 200M). The price rises 16x from first to last token.
contract CurveMarket is BaseMarket {
    using SafeERC20 for IERC20;

    uint256 public constant SALE = 800_000_000e18;
    uint256 public constant VIRTUAL_TOKENS = 3_200_000_000e18 / uint256(3);

    constructor(address factory_) BaseMarket(factory_) {}

    function saleSupply() public pure override returns (uint256) {
        return SALE;
    }

    function _reserves() private view returns (uint256 x, uint256 y) {
        x = target / 3 + raised;
        y = VIRTUAL_TOKENS - sold;
    }

    /// @notice Buy with an exact quote amount, fee included. Overpayment on the final buy is refunded.
    function buy(uint256 quoteIn, uint256 minTokensOut, uint256 deadline)
        external
        payable
        nonReentrant
        trading(deadline)
        returns (uint256 tokensOut)
    {
        uint256 gross = _takeQuote(quoteIn);
        uint256 received = gross;
        uint256 fee = (gross * FEE_BPS) / BPS;
        (uint256 x, uint256 y) = _reserves();
        tokensOut = (y * (gross - fee)) / (x + gross - fee);

        uint256 remaining = SALE - sold;
        if (tokensOut >= remaining) {
            tokensOut = remaining;
            uint256 needed = _ceilDiv(x * remaining, y - remaining);
            uint256 exact = _ceilDiv(needed * BPS, BPS - FEE_BPS);
            if (exact < gross) gross = exact;
            fee = (gross * FEE_BPS) / BPS;
        }
        if (tokensOut == 0) revert ZeroAmount();
        if (tokensOut < minTokensOut) revert Slippage();

        raised += gross - fee;
        sold += tokensOut;
        (uint256 creatorFee, uint256 platformFee) = _bookFee(fee);
        emit Trade(msg.sender, true, gross, tokensOut, creatorFee, platformFee, raised, sold);

        IERC20(address(token)).safeTransfer(msg.sender, tokensOut);
        if (sold == SALE) _graduate();
        _sendQuote(msg.sender, received - gross);
    }

    function sell(uint256 tokensIn, uint256 minQuoteOut, uint256 deadline)
        external
        nonReentrant
        trading(deadline)
        returns (uint256 quoteOut)
    {
        if (tokensIn == 0) revert ZeroAmount();
        token.marketPull(msg.sender, tokensIn);
        (uint256 x, uint256 y) = _reserves();
        uint256 gross = (x * tokensIn) / (y + tokensIn);
        if (gross > raised) gross = raised;
        uint256 fee = (gross * FEE_BPS) / BPS;
        quoteOut = gross - fee;
        if (quoteOut < minQuoteOut) revert Slippage();

        raised -= gross;
        sold -= tokensIn;
        (uint256 creatorFee, uint256 platformFee) = _bookFee(fee);
        emit Trade(msg.sender, false, quoteOut, tokensIn, creatorFee, platformFee, raised, sold);
        _sendQuote(msg.sender, quoteOut);
    }

    function _ceilDiv(uint256 a, uint256 b) private pure returns (uint256) {
        return a == 0 ? 0 : (a - 1) / b + 1;
    }
}
