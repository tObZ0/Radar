// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {StockpotToken} from "./StockpotToken.sol";
import {TeamVesting} from "./TeamVesting.sol";
import {IStockpotVault} from "./interfaces/IStockpotVault.sol";
import {IGraduator} from "./interfaces/IGraduator.sol";

/// @title StockpotLaunchpad
/// @notice Launches utility tokens on a bonding curve. Every trade pays a fee in ETH that is split between:
///           - the token's own stockpot (bought into the token's basket and paid to its top holders),
///           - the project's treasury (funds the product being built),
///           - the platform stockpot ($POT holders),
///           - the protocol.
///         When the curve sells out the token graduates: curve ETH and the reserved tokens become DEX liquidity.
///
///         Projects ship with on-chain trust signals: a capped team allocation locked in a vesting contract
///         (cliff + linear), a treasury address, and a metadata URI describing the product.
contract StockpotLaunchpad is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200; // 2%
    uint16 public constant MAX_TEAM_BPS = 1_000; // 10% of supply
    uint64 public constant MIN_TEAM_VEST = 180 days;
    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;
    uint256 public constant LP_RESERVE = 200_000_000 ether;

    struct FeeSplit {
        uint16 holdersBps; // token's own stockpot
        uint16 treasuryBps; // project treasury
        uint16 platformBps; // $POT stockpot
        uint16 protocolBps; // protocol
    }

    struct Launch {
        address creator;
        address treasury;
        address vesting; // zero when no team allocation
        uint64 createdAt;
        bool migrated;
        uint256 virtualEth;
        uint256 virtualToken;
        uint256 curveSupply; // tokens sellable on the curve
        uint256 tokensSold;
        uint256 realEth; // ETH held by the curve for this token
    }

    struct LaunchParams {
        string name;
        string symbol;
        string metadataURI;
        address treasury;
        uint16 teamBps;
        address teamBeneficiary;
        uint64 teamCliff;
        uint64 teamDuration;
        address[] basketAssets;
        uint16[] basketWeightsBps;
    }

    IStockpotVault public immutable vault;
    IGraduator public graduator;
    address public protocolRecipient;
    address public platformPot; // the $POT token, once launched

    uint16 public feeBps = 100; // 1%
    FeeSplit public feeSplit = FeeSplit({holdersBps: 5_000, treasuryBps: 2_000, platformBps: 2_000, protocolBps: 1_000});
    uint256 public virtualEth = 1.5 ether;
    uint256 public virtualToken = 1_073_000_000 ether;

    mapping(address token => Launch) internal _launches;
    address[] public allTokens;
    mapping(address => uint256) public pendingWithdrawal;

    event TokenLaunched(
        address indexed token,
        address indexed creator,
        string name,
        string symbol,
        string metadataURI,
        address treasury,
        address vesting,
        uint256 teamAmount
    );
    event Trade(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 ethAmount,
        uint256 tokenAmount,
        uint256 fee,
        uint256 tokensSold,
        uint256 realEth
    );
    event FeesRouted(address indexed token, uint256 holders, uint256 treasury, uint256 platform, uint256 protocol);
    event Graduated(address indexed token, address pool, uint256 eth, uint256 tokens);
    event Withdrawn(address indexed to, uint256 amount);
    event ConfigUpdated();

    error UnknownToken();
    error AlreadyMigrated();
    error SoldOut();
    error Slippage(uint256 got, uint256 min);
    error ZeroAmount();
    error BadParams();
    error NotReady();
    error EthTransferFailed();

    constructor(address owner_, IStockpotVault vault_, address protocolRecipient_) Ownable(owner_) {
        vault = vault_;
        protocolRecipient = protocolRecipient_;
    }

    // ------------------------------------------------------------------ admin

    function setFees(uint16 feeBps_, FeeSplit calldata split) external onlyOwner {
        if (feeBps_ > MAX_FEE_BPS) revert BadParams();
        if (uint256(split.holdersBps) + split.treasuryBps + split.platformBps + split.protocolBps != BPS) revert BadParams();
        // holders must always get the largest share: that is the product
        if (split.holdersBps < split.treasuryBps || split.holdersBps < split.protocolBps) revert BadParams();
        feeBps = feeBps_;
        feeSplit = split;
        emit ConfigUpdated();
    }

    /// @notice Curve shape for future launches only; live curves keep the values they launched with.
    function setCurve(uint256 virtualEth_, uint256 virtualToken_) external onlyOwner {
        if (virtualEth_ == 0 || virtualToken_ <= TOTAL_SUPPLY - LP_RESERVE) revert BadParams();
        virtualEth = virtualEth_;
        virtualToken = virtualToken_;
        emit ConfigUpdated();
    }

    function setGraduator(IGraduator graduator_) external onlyOwner {
        graduator = graduator_;
        emit ConfigUpdated();
    }

    function setProtocolRecipient(address to) external onlyOwner {
        protocolRecipient = to;
        emit ConfigUpdated();
    }

    /// @notice Points the platform share at the $POT stockpot. The vault must know the pot's basket.
    function setPlatformPot(address pot) external onlyOwner {
        platformPot = pot;
        emit ConfigUpdated();
    }

    // ----------------------------------------------------------------- launch

    function launch(LaunchParams calldata p, uint256 minTokensOut) external payable nonReentrant returns (address token) {
        if (bytes(p.name).length == 0 || bytes(p.symbol).length == 0 || p.treasury == address(0)) revert BadParams();
        if (p.teamBps > MAX_TEAM_BPS) revert BadParams();
        if (p.teamBps > 0) {
            if (p.teamBeneficiary == address(0) || p.teamDuration < MIN_TEAM_VEST || p.teamCliff > p.teamDuration) {
                revert BadParams();
            }
        }
        vault.validatePortfolio(p.basketAssets, p.basketWeightsBps);

        token = address(new StockpotToken(p.name, p.symbol, p.metadataURI, TOTAL_SUPPLY, address(this)));
        vault.setPortfolioFromLaunchpad(token, p.basketAssets, p.basketWeightsBps);

        uint256 teamAmount = (TOTAL_SUPPLY * p.teamBps) / BPS;
        address vesting;
        if (teamAmount > 0) {
            vesting = address(new TeamVesting(p.teamBeneficiary, uint64(block.timestamp), p.teamDuration, p.teamCliff));
            IERC20(token).safeTransfer(vesting, teamAmount);
        }

        Launch storage l = _launches[token];
        l.creator = msg.sender;
        l.treasury = p.treasury;
        l.vesting = vesting;
        l.createdAt = uint64(block.timestamp);
        l.virtualEth = virtualEth;
        l.virtualToken = virtualToken;
        l.curveSupply = TOTAL_SUPPLY - LP_RESERVE - teamAmount;
        allTokens.push(token);

        emit TokenLaunched(token, msg.sender, p.name, p.symbol, p.metadataURI, p.treasury, vesting, teamAmount);

        if (msg.value > 0) _buy(token, msg.sender, msg.value, minTokensOut);
    }

    // ----------------------------------------------------------------- trade

    function buy(address token, uint256 minTokensOut) external payable nonReentrant returns (uint256 out) {
        return _buy(token, msg.sender, msg.value, minTokensOut);
    }

    function sell(address token, uint256 amount, uint256 minEthOut) external nonReentrant returns (uint256 net) {
        Launch storage l = _live(token);
        if (amount == 0) revert ZeroAmount();
        if (amount > l.tokensSold) revert BadParams();

        (uint256 ethR, uint256 tokR, uint256 k) = _reserves(l);
        uint256 gross = ethR - _ceilDiv(k, tokR + amount);
        if (gross > l.realEth) gross = l.realEth;
        uint256 fee = (gross * feeBps) / BPS;
        net = gross - fee;
        if (net < minEthOut || net == 0) revert Slippage(net, minEthOut);

        l.tokensSold -= amount;
        l.realEth -= gross;
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        _routeFee(token, l, fee);
        _sendEth(msg.sender, net);
        emit Trade(token, msg.sender, false, net, amount, fee, l.tokensSold, l.realEth);
    }

    function _buy(address token, address buyer, uint256 value, uint256 minTokensOut) internal returns (uint256 out) {
        Launch storage l = _live(token);
        if (value == 0) revert ZeroAmount();
        uint256 remaining = l.curveSupply - l.tokensSold;
        if (remaining == 0) revert SoldOut();

        uint256 fee = (value * feeBps) / BPS;
        uint256 ethIn = value - fee;
        (uint256 ethR, uint256 tokR, uint256 k) = _reserves(l);
        out = tokR - _ceilDiv(k, ethR + ethIn);

        uint256 refund;
        if (out >= remaining) {
            // last buyer takes exactly the rest of the curve and gets the unused ETH back
            out = remaining;
            ethIn = _ceilDiv(k, tokR - out) - ethR;
            fee = _ceilDiv(ethIn * feeBps, BPS - feeBps);
            if (ethIn + fee > value) fee = value - ethIn; // rounding guard, at most a few wei
            refund = value - ethIn - fee;
        }
        if (out < minTokensOut || out == 0) revert Slippage(out, minTokensOut);

        l.tokensSold += out;
        l.realEth += ethIn;
        IERC20(token).safeTransfer(buyer, out);
        _routeFee(token, l, fee);
        emit Trade(token, buyer, true, ethIn, out, fee, l.tokensSold, l.realEth);
        if (refund > 0) _sendEth(buyer, refund);

        if (l.tokensSold == l.curveSupply && address(graduator) != address(0)) _migrate(token, l);
    }

    // -------------------------------------------------------------- graduate

    /// @notice Graduate a sold-out curve whose graduator was configured after it sold out.
    function migrate(address token) external nonReentrant {
        Launch storage l = _live(token);
        if (l.tokensSold != l.curveSupply || address(graduator) == address(0)) revert NotReady();
        _migrate(token, l);
    }

    function _migrate(address token, Launch storage l) internal {
        l.migrated = true;
        uint256 eth = l.realEth;
        l.realEth = 0;
        IERC20(token).safeTransfer(address(graduator), LP_RESERVE);
        address pool = graduator.graduate{value: eth}(token, LP_RESERVE);
        emit Graduated(token, pool, eth, LP_RESERVE);
    }

    // ------------------------------------------------------------------ fees

    function _routeFee(address token, Launch storage l, uint256 fee) internal {
        if (fee == 0) return;
        FeeSplit memory s = feeSplit;
        uint256 treasury = (fee * s.treasuryBps) / BPS;
        uint256 protocol = (fee * s.protocolBps) / BPS;
        uint256 platform = platformPot == address(0) || platformPot == token ? 0 : (fee * s.platformBps) / BPS;
        uint256 holders = fee - treasury - protocol - platform;

        pendingWithdrawal[l.treasury] += treasury;
        pendingWithdrawal[protocolRecipient] += protocol;
        if (platform > 0) vault.deposit{value: platform}(platformPot);
        if (holders > 0) vault.deposit{value: holders}(token);
        emit FeesRouted(token, holders, treasury, platform, protocol);
    }

    /// @notice Treasuries and the protocol pull their fee share (trades never block on a recipient).
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawal[msg.sender];
        if (amount == 0) revert ZeroAmount();
        pendingWithdrawal[msg.sender] = 0;
        _sendEth(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    // ----------------------------------------------------------------- views

    function launchOf(address token) external view returns (Launch memory) {
        return _launches[token];
    }

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function tokensPage(uint256 offset, uint256 limit) external view returns (address[] memory page) {
        uint256 n = allTokens.length;
        if (offset >= n) return page;
        uint256 end = offset + limit > n ? n : offset + limit;
        page = new address[](end - offset);
        for (uint256 i = offset; i < end; ++i) page[i - offset] = allTokens[n - 1 - i]; // newest first
    }

    /// @notice Spot price in wei per whole token (1e18 units).
    function priceOf(address token) external view returns (uint256) {
        Launch storage l = _launches[token];
        if (l.creator == address(0)) revert UnknownToken();
        (uint256 ethR, uint256 tokR,) = _reserves(l);
        return (ethR * 1 ether) / tokR;
    }

    function quoteBuy(address token, uint256 value) external view returns (uint256 out, uint256 fee) {
        Launch storage l = _launches[token];
        if (l.creator == address(0)) revert UnknownToken();
        fee = (value * feeBps) / BPS;
        (uint256 ethR, uint256 tokR, uint256 k) = _reserves(l);
        out = tokR - _ceilDiv(k, ethR + value - fee);
        uint256 remaining = l.curveSupply - l.tokensSold;
        if (out > remaining) out = remaining;
    }

    function quoteSell(address token, uint256 amount) external view returns (uint256 net, uint256 fee) {
        Launch storage l = _launches[token];
        if (l.creator == address(0)) revert UnknownToken();
        (uint256 ethR, uint256 tokR, uint256 k) = _reserves(l);
        uint256 gross = ethR - _ceilDiv(k, tokR + amount);
        if (gross > l.realEth) gross = l.realEth;
        fee = (gross * feeBps) / BPS;
        net = gross - fee;
    }

    // --------------------------------------------------------------- helpers

    function _live(address token) internal view returns (Launch storage l) {
        l = _launches[token];
        if (l.creator == address(0)) revert UnknownToken();
        if (l.migrated) revert AlreadyMigrated();
    }

    function _reserves(Launch storage l) internal view returns (uint256 ethR, uint256 tokR, uint256 k) {
        ethR = l.virtualEth + l.realEth;
        tokR = l.virtualToken - l.tokensSold;
        k = l.virtualEth * l.virtualToken;
    }

    function _ceilDiv(uint256 a, uint256 b) internal pure returns (uint256) {
        return a == 0 ? 0 : (a - 1) / b + 1;
    }

    function _sendEth(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }
}
