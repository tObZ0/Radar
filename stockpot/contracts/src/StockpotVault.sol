// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ISwapAdapter} from "./interfaces/ISwapAdapter.sol";

/// @title StockpotVault
/// @notice Holds the ETH that trading fees route to each "pot" (one pot per launched token, plus the $POT pot),
///         and once per round converts it into that pot's basket of assets (Stock Tokens, ETH, ...) and pays
///         it out to the pot's top holders.
///
///         Trust model: the keeper chooses recipients and their shares (the top-100 ranking is computed off-chain
///         from Transfer logs and is reproducible by anyone). The keeper can NOT choose assets, weights, amounts
///         or move funds anywhere except to the listed holders: assets and weights are fixed per pot, the whole
///         pot is spent each round, and every payout is an event.
///
///         Stock Tokens can have transfer restrictions (jurisdiction / allowlists). A payout that fails is never
///         lost: it is credited to `claimable[asset][holder]`, and the holder can claim it to any address later.
contract StockpotVault is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @dev address(0) as an asset means native ETH, paid out without a swap.
    address public constant ETH = address(0);
    uint256 public constant MAX_ASSETS = 5;
    uint256 public constant MAX_RECIPIENTS = 100;
    uint16 public constant BPS = 10_000;
    /// @dev Gas forwarded to an ETH recipient; enough for a smart wallet, too little to grief the round.
    uint256 public constant ETH_PAYOUT_GAS = 50_000;

    struct AssetConfig {
        bool enabled;
        ISwapAdapter adapter; // unused for ETH
        bytes adapterData;
        string symbol;
    }

    struct Portfolio {
        address[] assets;
        uint16[] weightsBps;
    }

    address public launchpad;
    uint256 public minRoundInterval = 55 minutes;
    mapping(address => bool) public isKeeper;

    mapping(address asset => AssetConfig) internal _assetConfig;
    address[] public assetList;

    mapping(address pot => Portfolio) internal _portfolio;
    mapping(address pot => uint256) public potBalance;
    mapping(address pot => uint256) public lastRoundAt;
    mapping(address pot => uint256) public roundCount;
    mapping(address pot => uint256) public totalDistributedEth;

    mapping(address asset => mapping(address holder => uint256)) public claimable;
    mapping(address asset => uint256) public totalClaimable;

    event LaunchpadSet(address launchpad);
    event KeeperSet(address keeper, bool allowed);
    event MinRoundIntervalSet(uint256 seconds_);
    event AssetConfigured(address indexed asset, address adapter, bool enabled, string symbol);
    event PortfolioSet(address indexed pot, address[] assets, uint16[] weightsBps);
    event Deposited(address indexed pot, address indexed from, uint256 amount);
    event RoundExecuted(address indexed pot, uint256 indexed round, uint256 ethSpent, uint256 recipients);
    event AssetBought(address indexed pot, uint256 indexed round, address indexed asset, uint256 ethIn, uint256 amountOut);
    event Payout(address indexed pot, uint256 indexed round, address indexed holder, address asset, uint256 amount, bool delivered);
    event Claimed(address indexed holder, address indexed asset, address to, uint256 amount);

    error NotLaunchpad();
    error NotKeeper();
    error BadPortfolio();
    error AssetDisabled(address asset);
    error BadRecipients();
    error TooSoon(uint256 nextAt);
    error EmptyPot();
    error SlippageLengthMismatch();
    error InsufficientOutput(address asset, uint256 got, uint256 min);
    error NothingToClaim();
    error EthTransferFailed();

    modifier onlyKeeper() {
        if (!isKeeper[msg.sender]) revert NotKeeper();
        _;
    }

    constructor(address owner_) Ownable(owner_) {}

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

    /// @notice Allowlist a basket asset. Only liquid assets with a working route should be enabled.
    function configureAsset(address asset, ISwapAdapter adapter, bytes calldata adapterData, bool enabled, string calldata symbol)
        external
        onlyOwner
    {
        if (asset != ETH) require(address(adapter) != address(0), "adapter required");
        AssetConfig storage c = _assetConfig[asset];
        if (bytes(c.symbol).length == 0) assetList.push(asset);
        c.enabled = enabled;
        c.adapter = adapter;
        c.adapterData = adapterData;
        c.symbol = symbol;
        emit AssetConfigured(asset, address(adapter), enabled, symbol);
    }

    /// @notice Owner sets the portfolio of a pot that the launchpad does not manage (the $POT platform pot),
    ///         or replaces a portfolio whose asset was delisted.
    function setPortfolio(address pot, address[] calldata assets, uint16[] calldata weightsBps) external onlyOwner {
        _setPortfolio(pot, assets, weightsBps);
    }

    // ------------------------------------------------------------- launchpad

    function setPortfolioFromLaunchpad(address pot, address[] calldata assets, uint16[] calldata weightsBps) external {
        if (msg.sender != launchpad) revert NotLaunchpad();
        _setPortfolio(pot, assets, weightsBps);
    }

    function validatePortfolio(address[] calldata assets, uint16[] calldata weightsBps) public view {
        uint256 n = assets.length;
        if (n == 0 || n > MAX_ASSETS || n != weightsBps.length) revert BadPortfolio();
        uint256 sum;
        for (uint256 i; i < n; ++i) {
            if (!_assetConfig[assets[i]].enabled) revert AssetDisabled(assets[i]);
            if (weightsBps[i] == 0) revert BadPortfolio();
            for (uint256 j; j < i; ++j) {
                if (assets[j] == assets[i]) revert BadPortfolio();
            }
            sum += weightsBps[i];
        }
        if (sum != BPS) revert BadPortfolio();
    }

    function _setPortfolio(address pot, address[] calldata assets, uint16[] calldata weightsBps) internal {
        validatePortfolio(assets, weightsBps);
        _portfolio[pot] = Portfolio(assets, weightsBps);
        emit PortfolioSet(pot, assets, weightsBps);
    }

    /// @notice Anyone may top up a pot (fees from the launchpad, a project's treasury, a sponsor...).
    function deposit(address pot) external payable {
        require(msg.value > 0, "zero deposit");
        require(_portfolio[pot].assets.length > 0, "unknown pot");
        potBalance[pot] += msg.value;
        emit Deposited(pot, msg.sender, msg.value);
    }

    // ----------------------------------------------------------------- rounds

    /// @notice Spend the whole pot on its basket and pay the basket to `recipients` pro-rata to `shares`.
    /// @param minOuts slippage floor per portfolio asset, in portfolio order (ignored for ETH).
    function executeRound(address pot, address[] calldata recipients, uint256[] calldata shares, uint256[] calldata minOuts)
        external
        onlyKeeper
        nonReentrant
    {
        uint256 n = recipients.length;
        if (n == 0 || n > MAX_RECIPIENTS || n != shares.length) revert BadRecipients();
        uint256 totalShares;
        for (uint256 i; i < n; ++i) {
            if (recipients[i] == address(0) || shares[i] == 0) revert BadRecipients();
            totalShares += shares[i];
        }

        uint256 nextAt = lastRoundAt[pot] + minRoundInterval;
        if (lastRoundAt[pot] != 0 && block.timestamp < nextAt) revert TooSoon(nextAt);

        uint256 amount = potBalance[pot];
        if (amount == 0) revert EmptyPot();
        Portfolio storage p = _portfolio[pot];
        if (minOuts.length != p.assets.length) revert SlippageLengthMismatch();

        potBalance[pot] = 0;
        lastRoundAt[pot] = block.timestamp;
        uint256 round = ++roundCount[pot];
        totalDistributedEth[pot] += amount;

        uint256 spent;
        uint256 len = p.assets.length;
        for (uint256 a; a < len; ++a) {
            address asset = p.assets[a];
            uint256 ethIn = a == len - 1 ? amount - spent : (amount * p.weightsBps[a]) / BPS;
            spent += ethIn;
            if (ethIn == 0) continue;
            uint256 bought = _buy(asset, ethIn, minOuts[a]);
            emit AssetBought(pot, round, asset, ethIn, bought);
            _distribute(pot, round, asset, bought, recipients, shares, totalShares);
        }
        emit RoundExecuted(pot, round, amount, n);
    }

    function _buy(address asset, uint256 ethIn, uint256 minOut) internal returns (uint256 bought) {
        if (asset == ETH) return ethIn;
        AssetConfig storage c = _assetConfig[asset];
        if (!c.enabled) revert AssetDisabled(asset);
        uint256 before = IERC20(asset).balanceOf(address(this));
        c.adapter.swapExactETHForToken{value: ethIn}(asset, c.adapterData, minOut, address(this));
        bought = IERC20(asset).balanceOf(address(this)) - before;
        if (bought < minOut || bought == 0) revert InsufficientOutput(asset, bought, minOut);
    }

    function _distribute(
        address pot,
        uint256 round,
        address asset,
        uint256 amount,
        address[] calldata recipients,
        uint256[] calldata shares,
        uint256 totalShares
    ) internal {
        uint256 paid;
        uint256 n = recipients.length;
        for (uint256 i; i < n; ++i) {
            // the last recipient receives the rounding remainder, so the full amount always leaves the vault
            uint256 part = i == n - 1 ? amount - paid : (amount * shares[i]) / totalShares;
            paid += part;
            if (part == 0) continue;
            bool ok = _send(asset, recipients[i], part);
            if (!ok) {
                claimable[asset][recipients[i]] += part;
                totalClaimable[asset] += part;
            }
            emit Payout(pot, round, recipients[i], asset, part, ok);
        }
    }

    function _send(address asset, address to, uint256 amount) internal returns (bool ok) {
        if (asset == ETH) {
            (ok,) = to.call{value: amount, gas: ETH_PAYOUT_GAS}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = asset.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        ok = ok && (ret.length == 0 ? asset.code.length > 0 : abi.decode(ret, (bool)));
    }

    // ----------------------------------------------------------------- claims

    /// @notice Claim payouts that could not be delivered, to any address (e.g. a wallet the Stock Token allows).
    function claim(address asset, address to) external nonReentrant {
        uint256 amount = claimable[asset][msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[asset][msg.sender] = 0;
        totalClaimable[asset] -= amount;
        if (asset == ETH) {
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert EthTransferFailed();
        } else {
            IERC20(asset).safeTransfer(to, amount);
        }
        emit Claimed(msg.sender, asset, to, amount);
    }

    // ------------------------------------------------------------------ views

    function portfolioOf(address pot) external view returns (address[] memory assets, uint16[] memory weightsBps) {
        Portfolio storage p = _portfolio[pot];
        return (p.assets, p.weightsBps);
    }

    function assetConfig(address asset) external view returns (AssetConfig memory) {
        return _assetConfig[asset];
    }

    function listedAssets() external view returns (address[] memory) {
        return assetList;
    }

    function nextRoundAt(address pot) external view returns (uint256) {
        return lastRoundAt[pot] == 0 ? 0 : lastRoundAt[pot] + minRoundInterval;
    }
}
