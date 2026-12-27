// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {
    ILaunchFactory,
    ILaunchToken,
    IMarket,
    IDividendDistributor,
    LaunchKind,
    LaunchTerms,
    MarketInit,
    Permit
} from "./interfaces/ILaunch.sol";
import {IUniswapV2Factory} from "./interfaces/IExternal.sol";
import {PermitGate} from "./pq/PermitGate.sol";

/// @title Issues launches against single-use ML-DSA-65 permits
/// @notice The owner can list pricing tokens and change the treasury. It has no control over
///         launched tokens, raised funds or burned liquidity.
contract LaunchFactory is Ownable2Step, ILaunchFactory {
    /// @notice Every token issued here has an address ending in these two bytes.
    uint16 public constant ADDRESS_SUFFIX = 0xD565;
    uint256 public constant MIN_TAX_BPS = 100;
    uint256 public constant MAX_TAX_BPS = 500;
    uint256 public constant FAIR_SHARES = 1_000;
    uint256 public constant MAX_PLATFORM_TAX_SHARE_BPS = 3_000;

    PermitGate public immutable gate;
    IUniswapV2Factory public immutable v2Factory;
    address public immutable wokb;
    address public treasury;
    /// @notice Platform part of post-graduation tax, fixed per launch at issue time.
    uint16 public platformTaxShareBps;

    address public tokenImpl;
    address public curveImpl;
    address public fairImpl;
    address public distributorImpl;

    /// @notice Sell-out target for each listed pricing token. 0 = not listed.
    mapping(address quote => uint256 target) public quoteTarget;
    mapping(address token => address market) public marketOf;
    address[] public allTokens;

    event LaunchCreated(
        address indexed token,
        address indexed creator,
        bytes32 indexed permitId,
        address market,
        address distributor,
        address pair,
        LaunchTerms terms
    );
    event QuoteSet(address indexed quote, uint256 target);
    event TreasurySet(address treasury);
    event PlatformTaxShareSet(uint16 bps);

    error AlreadyConfigured();
    error NotConfigured();
    error OnlyCreator();
    error QuoteNotListed();
    error TargetMismatch();
    error BadText();
    error BadTax();
    error BadWalletLimit();
    error BadSuffix();
    error BadAddress();

    constructor(
        address owner_,
        PermitGate gate_,
        IUniswapV2Factory v2Factory_,
        address wokb_,
        address treasury_,
        uint16 platformTaxShareBps_
    ) Ownable(owner_) {
        gate = gate_;
        v2Factory = v2Factory_;
        wokb = wokb_;
        _setTreasury(treasury_);
        _setPlatformTaxShare(platformTaxShareBps_);
    }

    /// @notice One-time wiring of the clone templates, which need this contract's address.
    function setImplementations(address token_, address curve_, address fair_, address distributor_) external onlyOwner {
        if (tokenImpl != address(0)) revert AlreadyConfigured();
        if (token_ == address(0) || curve_ == address(0) || fair_ == address(0) || distributor_ == address(0)) {
            revert BadAddress();
        }
        (tokenImpl, curveImpl, fairImpl, distributorImpl) = (token_, curve_, fair_, distributor_);
    }

    function setQuote(address quote, uint256 target) external onlyOwner {
        if (target % FAIR_SHARES != 0) revert TargetMismatch();
        quoteTarget[quote] = target;
        emit QuoteSet(quote, target);
    }

    function setTreasury(address treasury_) external onlyOwner {
        _setTreasury(treasury_);
    }

    function setPlatformTaxShare(uint16 bps) external onlyOwner {
        _setPlatformTaxShare(bps);
    }

    function hashTerms(LaunchTerms calldata terms) public pure returns (bytes32) {
        return keccak256(abi.encode(terms));
    }

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    /// @notice Address a creator will get for a salt. Salts are bound to the creator.
    function predictToken(address creator, bytes32 salt) public view returns (address) {
        return Clones.predictDeterministicAddress(tokenImpl, keccak256(abi.encode(creator, salt)));
    }

    /// @notice Issue a launch. Reverts unless the permit is valid for exactly these terms.
    function createLaunch(LaunchTerms calldata terms, Permit calldata permit)
        external
        returns (address token, address market)
    {
        if (tokenImpl == address(0)) revert NotConfigured();
        if (msg.sender != terms.creator) revert OnlyCreator();
        _validate(terms);
        gate.consume(hashTerms(terms), permit.permitId, permit.expiresAt, permit.signature);

        token = Clones.cloneDeterministic(tokenImpl, keccak256(abi.encode(terms.creator, terms.salt)));
        if (uint16(uint160(token)) != ADDRESS_SUFFIX) revert BadSuffix();
        market = Clones.clone(terms.kind == LaunchKind.Fair ? fairImpl : curveImpl);

        address pair = v2Factory.getPair(token, terms.quote);
        if (pair == address(0)) pair = v2Factory.createPair(token, terms.quote);

        address distributor;
        if (terms.kind == LaunchKind.Taxed) {
            distributor = Clones.clone(distributorImpl);
            IDividendDistributor(distributor).initialize(token, terms.quote, pair, market, platformTaxShareBps);
        }
        IMarket(market).initialize(
            MarketInit({
                token: token,
                quote: terms.quote,
                pair: pair,
                creator: terms.creator,
                distributor: distributor,
                target: terms.target,
                maxSharesPerWallet: terms.maxSharesPerWallet
            })
        );
        ILaunchToken(token).initialize(
            terms.name, terms.symbol, market, pair, distributor, terms.buyTaxBps, terms.sellTaxBps
        );

        marketOf[token] = market;
        allTokens.push(token);
        emit LaunchCreated(token, terms.creator, permit.permitId, market, distributor, pair, terms);
    }

    function _validate(LaunchTerms calldata t) private view {
        uint256 nameLen = bytes(t.name).length;
        uint256 symbolLen = bytes(t.symbol).length;
        if (nameLen == 0 || nameLen > 32 || symbolLen < 2 || symbolLen > 10) revert BadText();
        uint256 listed = quoteTarget[t.quote];
        if (listed == 0) revert QuoteNotListed();
        if (listed != t.target) revert TargetMismatch();
        if (t.kind == LaunchKind.Taxed) {
            if (
                t.buyTaxBps < MIN_TAX_BPS || t.buyTaxBps > MAX_TAX_BPS || t.sellTaxBps < MIN_TAX_BPS
                    || t.sellTaxBps > MAX_TAX_BPS
            ) revert BadTax();
        } else if (t.buyTaxBps != 0 || t.sellTaxBps != 0) {
            revert BadTax();
        }
        if (t.maxSharesPerWallet != 0 && (t.kind != LaunchKind.Fair || t.maxSharesPerWallet > FAIR_SHARES)) {
            revert BadWalletLimit();
        }
    }

    function _setTreasury(address treasury_) private {
        if (treasury_ == address(0)) revert BadAddress();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }

    function _setPlatformTaxShare(uint16 bps) private {
        if (bps > MAX_PLATFORM_TAX_SHARE_BPS) revert BadTax();
        platformTaxShareBps = bps;
        emit PlatformTaxShareSet(bps);
    }
}
