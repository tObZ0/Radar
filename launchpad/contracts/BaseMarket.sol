// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {ILaunchFactory, ILaunchToken, IMarket, MarketInit} from "./interfaces/ILaunch.sol";
import {IWOKB, IUniswapV2Pair} from "./interfaces/IExternal.sol";

/// @title Shared pre-graduation accounting: quote handling, the 1% fee split and graduation
abstract contract BaseMarket is Initializable, ReentrancyGuardTransient, IMarket {
    using SafeERC20 for IERC20;

    uint256 internal constant SUPPLY = 1_000_000_000e18;
    uint256 internal constant BPS = 10_000;
    uint256 public constant FEE_BPS = 100;
    /// @dev Creator part of the fee: 0.30 of the 1.00 percentage point.
    uint256 public constant CREATOR_SHARE_BPS = 3_000;
    address internal constant DEAD = 0x000000000000000000000000000000000000dEaD;

    ILaunchFactory public immutable factory;

    ILaunchToken public token;
    address public quote;
    address public pair;
    address public creator;
    address public distributor;
    uint256 public target;
    uint32 public maxSharesPerWallet;
    bool public graduated;

    /// @notice Quote held for the pool (fees excluded).
    uint256 public raised;
    /// @notice Tokens sold so far.
    uint256 public sold;
    uint256 public creatorFeesOwed;
    uint256 public creatorFeesTotal;
    uint256 public platformFeesOwed;

    /// @dev quoteAmount is what the trader paid (buy, fee included) or received (sell, fee deducted).
    event Trade(
        address indexed trader,
        bool indexed isBuy,
        uint256 quoteAmount,
        uint256 tokenAmount,
        uint256 creatorFee,
        uint256 platformFee,
        uint256 raisedAfter,
        uint256 soldAfter
    );
    event Graduated(address indexed pair, uint256 quoteAmount, uint256 tokenAmount, uint256 liquidityBurned);
    event CreatorFeesClaimed(address indexed creator, uint256 amount);
    event PlatformFeesPaid(uint256 amount);

    error AlreadyGraduated();
    error Expired();
    error ZeroAmount();
    error WrongNativeAmount();
    error Slippage();
    error OnlyCreator();
    error NativeTransferFailed();

    constructor(address factory_) {
        factory = ILaunchFactory(factory_);
        _disableInitializers();
    }

    receive() external payable {}

    function initialize(MarketInit calldata init) external initializer {
        token = ILaunchToken(init.token);
        quote = init.quote;
        pair = init.pair;
        creator = init.creator;
        distributor = init.distributor;
        target = init.target;
        maxSharesPerWallet = init.maxSharesPerWallet;
    }

    modifier trading(uint256 deadline) {
        if (graduated) revert AlreadyGraduated();
        if (block.timestamp > deadline) revert Expired();
        _;
    }

    function saleSupply() public pure virtual returns (uint256);

    function claimCreatorFees() external nonReentrant returns (uint256 amount) {
        if (msg.sender != creator) revert OnlyCreator();
        amount = creatorFeesOwed;
        if (amount == 0) revert ZeroAmount();
        creatorFeesOwed = 0;
        emit CreatorFeesClaimed(msg.sender, amount);
        _sendQuote(msg.sender, amount);
    }

    /// @notice Send accrued platform fees to the treasury. Anyone may call this.
    function payPlatform() external nonReentrant {
        uint256 amount = platformFeesOwed;
        platformFeesOwed = 0;
        emit PlatformFeesPaid(amount);
        IERC20(quote).safeTransfer(factory.treasury(), amount);
    }

    /// @dev Pulls `amount` of quote in. Native OKB is wrapped on arrival. Returns what actually arrived.
    function _takeQuote(uint256 amount) internal returns (uint256) {
        if (amount == 0) revert ZeroAmount();
        if (msg.value != 0) {
            if (quote != factory.wokb() || msg.value != amount) revert WrongNativeAmount();
            IWOKB(quote).deposit{value: amount}();
            return amount;
        }
        IERC20 q = IERC20(quote);
        uint256 before = q.balanceOf(address(this));
        q.safeTransferFrom(msg.sender, address(this), amount);
        return q.balanceOf(address(this)) - before;
    }

    function _sendQuote(address to, uint256 amount) internal {
        if (amount == 0) return;
        if (quote == factory.wokb()) {
            IWOKB(quote).withdraw(amount);
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(quote).safeTransfer(to, amount);
        }
    }

    function _bookFee(uint256 fee) internal returns (uint256 creatorFee, uint256 platformFee) {
        creatorFee = (fee * CREATOR_SHARE_BPS) / BPS;
        platformFee = fee - creatorFee;
        creatorFeesOwed += creatorFee;
        creatorFeesTotal += creatorFee;
        platformFeesOwed += platformFee;
    }

    /// @dev Moves raised quote and the reserved tokens into the pool and burns the LP tokens.
    ///      Mints on the pair directly: a router would revert if someone had donated quote to the
    ///      empty pair. Tokens cannot reach the pair before this point (see LaunchToken).
    function _graduate() internal {
        graduated = true;
        uint256 quoteAmount = raised;
        uint256 tokenAmount = SUPPLY - saleSupply();
        IERC20(quote).safeTransfer(pair, quoteAmount);
        IERC20(address(token)).safeTransfer(pair, tokenAmount);
        uint256 liquidity = IUniswapV2Pair(pair).mint(DEAD);
        token.openTrading();
        emit Graduated(pair, quoteAmount, tokenAmount, liquidity);
    }
}
