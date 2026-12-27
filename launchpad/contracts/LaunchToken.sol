// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ILaunchToken, IDividendDistributor} from "./interfaces/ILaunch.sol";

/// @title Fixed-supply launch token
/// @notice 1 billion tokens, minted once to the market. No owner, no mint, no pause, no blocklist.
/// @dev    Until graduation, tokens only move to and from the market. That keeps the Fair Launch
///         wallet limit meaningful and stops anyone seeding the pool early at a false price.
///         Taxed tokens charge transfers to and from the canonical pool after graduation.
contract LaunchToken is ERC20, Initializable, ILaunchToken {
    uint256 public constant SUPPLY = 1_000_000_000e18;
    uint256 private constant BPS = 10_000;

    string private _tokenName;
    string private _tokenSymbol;

    address public market;
    bool public tradingOpen;
    uint16 public buyTaxBps;
    uint16 public sellTaxBps;
    address public pair;
    /// @dev Zero for untaxed launches.
    IDividendDistributor public distributor;

    event TradingOpened();
    event TaxCollected(address indexed payer, uint256 amount);

    error OnlyMarket();
    error TradingNotOpen();

    constructor() ERC20("", "") {
        _disableInitializers();
    }

    function initialize(
        string calldata name_,
        string calldata symbol_,
        address market_,
        address pair_,
        address distributor_,
        uint16 buyTaxBps_,
        uint16 sellTaxBps_
    ) external initializer {
        _tokenName = name_;
        _tokenSymbol = symbol_;
        market = market_;
        pair = pair_;
        distributor = IDividendDistributor(distributor_);
        buyTaxBps = buyTaxBps_;
        sellTaxBps = sellTaxBps_;
        _mint(market_, SUPPLY);
    }

    function name() public view override returns (string memory) {
        return _tokenName;
    }

    function symbol() public view override returns (string memory) {
        return _tokenSymbol;
    }

    /// @notice Lets the market take tokens a holder is selling, so curve sells need no approval.
    /// @dev    The market only ever passes its own msg.sender as `from`.
    function marketPull(address from, uint256 amount) external {
        if (msg.sender != market) revert OnlyMarket();
        _transfer(from, market, amount);
    }

    function openTrading() external {
        if (msg.sender != market) revert OnlyMarket();
        tradingOpen = true;
        emit TradingOpened();
    }

    function _update(address from, address to, uint256 value) internal override {
        IDividendDistributor d = distributor;
        if (!tradingOpen) {
            if (from != address(0) && from != market && to != market) revert TradingNotOpen();
        } else if (address(d) != address(0) && from != address(d) && to != address(d)) {
            uint256 tax;
            if (from == pair) {
                tax = (value * buyTaxBps) / BPS;
            } else if (to == pair) {
                tax = (value * sellTaxBps) / BPS;
                // Convert earlier tax before this sell. A failure here must never block a sell.
                try d.process() {} catch {}
            }
            if (tax != 0) {
                super._update(from, address(d), tax);
                emit TaxCollected(from == pair ? to : from, tax);
                value -= tax;
            }
        }
        super._update(from, to, value);

        if (address(d) != address(0)) {
            if (from != address(0)) d.sync(from, balanceOf(from));
            if (to != address(0)) d.sync(to, balanceOf(to));
        }
    }
}
