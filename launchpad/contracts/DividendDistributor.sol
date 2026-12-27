// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {IDividendDistributor, ILaunchFactory} from "./interfaces/ILaunch.sol";
import {IWOKB, IUniswapV2Pair} from "./interfaces/IExternal.sol";

/// @title Pays pool tax to holders in the launch's pricing token
/// @notice Collected tax tokens are swapped through the pool. The platform takes its part and the
///         rest accrues to holders in proportion to their balance.
contract DividendDistributor is Initializable, IDividendDistributor {
    using SafeERC20 for IERC20;

    uint256 private constant BPS = 10_000;
    uint256 private constant PRECISION = 2 ** 128;
    /// @dev Each conversion sells at most 0.5% of the pool's tokens, limiting price impact.
    uint256 private constant MAX_CONVERSION_BPS = 50;
    uint256 private constant MIN_CONVERSION = 1e18;
    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    ILaunchFactory public immutable factory;

    address public token;
    address public quote;
    address public pair;
    address public market;
    uint16 public platformBps;
    bool private _busy;

    uint256 public totalShares;
    uint256 public accPerShare;
    /// @dev Holder part received while nobody was eligible; paid out with the next conversion.
    uint256 public carry;
    uint256 public platformOwed;
    uint256 public totalDistributed;
    uint256 public totalClaimed;

    mapping(address => uint256) public shares;
    mapping(address => uint256) private _checkpoint;
    mapping(address => uint256) private _credit;
    mapping(address => uint256) public claimedBy;

    event DividendsDistributed(uint256 toHolders, uint256 toPlatform, uint256 taxTokensSold);
    event DividendClaimed(address indexed account, uint256 amount);
    event PlatformPaid(uint256 amount);

    error OnlyToken();
    error Busy();
    error NothingToClaim();
    error NativeTransferFailed();

    constructor(address factory_) {
        factory = ILaunchFactory(factory_);
        _disableInitializers();
    }

    modifier lock() {
        if (_busy) revert Busy();
        _busy = true;
        _;
        _busy = false;
    }

    receive() external payable {}

    function initialize(address token_, address quote_, address pair_, address market_, uint16 platformBps_)
        external
        initializer
    {
        token = token_;
        quote = quote_;
        pair = pair_;
        market = market_;
        platformBps = platformBps_;
    }

    function sync(address account, uint256 balance) external {
        if (msg.sender != token) revert OnlyToken();
        if (account == pair || account == market || account == address(this) || account == DEAD || account == token) return;
        uint256 old = shares[account];
        if (old == balance) return;
        _settle(account, old);
        shares[account] = balance;
        totalShares = totalShares - old + balance;
    }

    /// @notice Convert collected tax into the pricing token and credit holders. Anyone may call this.
    function process() external lock {
        uint256 held = IERC20(token).balanceOf(address(this));
        IUniswapV2Pair p = IUniswapV2Pair(pair);
        (uint256 r0, uint256 r1,) = p.getReserves();
        bool tokenIs0 = p.token0() == token;
        (uint256 rToken, uint256 rQuote) = tokenIs0 ? (r0, r1) : (r1, r0);
        uint256 cap = (rToken * MAX_CONVERSION_BPS) / BPS;
        uint256 amount = held < cap ? held : cap;
        if (amount < MIN_CONVERSION) return;

        uint256 inWithFee = amount * 997;
        uint256 out = (inWithFee * rQuote) / (rToken * 1000 + inWithFee);
        if (out == 0) return;

        IERC20 q = IERC20(quote);
        uint256 before = q.balanceOf(address(this));
        IERC20(token).safeTransfer(pair, amount);
        p.swap(tokenIs0 ? 0 : out, tokenIs0 ? out : 0, address(this), "");
        uint256 received = q.balanceOf(address(this)) - before;

        uint256 platformPart = (received * platformBps) / BPS;
        platformOwed += platformPart;
        uint256 toHolders = received - platformPart + carry;
        if (totalShares == 0) {
            carry = toHolders;
            toHolders = 0;
        } else {
            carry = 0;
            accPerShare += (toHolders * PRECISION) / totalShares;
            totalDistributed += toHolders;
        }
        emit DividendsDistributed(toHolders, platformPart, amount);
    }

    function claimable(address account) public view returns (uint256) {
        return _credit[account] + (shares[account] * (accPerShare - _checkpoint[account])) / PRECISION;
    }

    function claim() external lock returns (uint256 amount) {
        _settle(msg.sender, shares[msg.sender]);
        amount = _credit[msg.sender];
        if (amount == 0) revert NothingToClaim();
        _credit[msg.sender] = 0;
        claimedBy[msg.sender] += amount;
        totalClaimed += amount;
        emit DividendClaimed(msg.sender, amount);
        if (quote == factory.wokb()) {
            IWOKB(quote).withdraw(amount);
            (bool ok,) = msg.sender.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(quote).safeTransfer(msg.sender, amount);
        }
    }

    /// @notice Send the platform's accrued part to the treasury. Anyone may call this.
    function payPlatform() external lock {
        uint256 amount = platformOwed;
        platformOwed = 0;
        IERC20(quote).safeTransfer(factory.treasury(), amount);
        emit PlatformPaid(amount);
    }

    function _settle(address account, uint256 share) private {
        _credit[account] += (share * (accPerShare - _checkpoint[account])) / PRECISION;
        _checkpoint[account] = accPerShare;
    }
}
