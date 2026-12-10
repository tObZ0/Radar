// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SaleParams} from "./interfaces.sol";
import {LaunchToken} from "./LaunchToken.sol";
import {LaunchSale} from "./LaunchSale.sol";
import {AssetRegistry} from "./AssetRegistry.sol";
import {TokenVesting} from "./TokenVesting.sol";

/// @notice Token factory + launch factory. Deploys a fixed-supply token, a sale clone,
/// funds the sale, vests the creator allocation and distributes treasury/community allocations.
contract LaunchFactory is Ownable, Pausable {
    using SafeERC20 for IERC20;

    struct TokenConfig {
        string name;
        string symbol;
        uint8 decimals;
        uint256 totalSupply;
    }

    struct Allocation {
        uint16 creatorBps;
        uint16 treasuryBps;
        address treasury;
        address community; // receives the remainder of supply
        uint64 creatorCliff;
        uint64 creatorVesting;
    }

    struct Launch {
        address token;
        address sale;
        address creator;
        address quote;
        uint64 createdAt;
    }

    uint16 public constant MAX_FEE_BPS = 500;

    address public immutable saleImplementation;
    AssetRegistry public immutable registry;
    TokenVesting public immutable vesting;
    address public immutable locker;

    address public router; // UniswapV2-compatible; 0 until a DEX on the network is verified
    address public feeRecipient;
    uint16 public feeBps;
    uint256 public creationFee; // native, flat
    /// @notice Per-quote-asset ceiling on a sale's hard cap (guarded launch). 0 = quote asset not capped.
    mapping(address => uint256) public maxHardCap;

    Launch[] public launches;
    mapping(address => bool) public isSale;

    /// @notice Elysium Index vault and the share of each new launch's supply sent to it.
    address public index;
    uint16 public indexBps;
    uint16 public constant MAX_INDEX_BPS = 500;

    event LaunchCreated(uint256 indexed id, address indexed token, address indexed sale, address creator, address quote);
    event ConfigUpdated(address router, address feeRecipient, uint16 feeBps, uint256 creationFee);
    event MaxHardCapSet(address indexed quote, uint256 cap);
    event IndexSet(address index, uint16 bps);

    constructor(address owner_, AssetRegistry registry_, TokenVesting vesting_, address locker_, address feeRecipient_)
        Ownable(owner_)
    {
        require(
            address(registry_) != address(0) && address(vesting_) != address(0) && locker_ != address(0)
                && feeRecipient_ != address(0),
            "zero address"
        );
        saleImplementation = address(new LaunchSale());
        registry = registry_;
        vesting = vesting_;
        locker = locker_;
        feeRecipient = feeRecipient_;
        feeBps = 200;
    }

    function setConfig(address router_, address feeRecipient_, uint16 feeBps_, uint256 creationFee_) external onlyOwner {
        require(feeBps_ <= MAX_FEE_BPS, "fee");
        require(feeRecipient_ != address(0), "recipient");
        router = router_;
        feeRecipient = feeRecipient_;
        feeBps = feeBps_;
        creationFee = creationFee_;
        emit ConfigUpdated(router_, feeRecipient_, feeBps_, creationFee_);
    }

    /// @notice Applies to launches created after this call.
    function setIndex(address index_, uint16 bps) external onlyOwner {
        require(bps <= MAX_INDEX_BPS && (bps == 0 || index_ != address(0)), "index");
        index = index_;
        indexBps = bps;
        emit IndexSet(index_, bps);
    }

    function setMaxHardCap(address quote, uint256 cap) external onlyOwner {
        maxHardCap[quote] = cap;
        emit MaxHardCapSet(quote, cap);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function createLaunch(TokenConfig calldata t, SaleParams calldata p, Allocation calldata a)
        external
        payable
        whenNotPaused
        returns (uint256 id, address token, address sale)
    {
        require(msg.value == creationFee, "creation fee");
        require(registry.isEnabled(p.quote), "quote asset not enabled");
        uint256 cap = maxHardCap[p.quote];
        require(cap == 0 || p.hardCap <= cap, "hard cap above platform limit");
        require(bytes(t.name).length > 0 && bytes(t.symbol).length > 0 && t.decimals <= 18, "token");
        require(p.price > 0 && p.softCap > 0 && p.softCap <= p.hardCap, "caps");
        require(p.minContribution <= p.maxContribution && p.maxContribution > 0, "contribution");
        require(p.start >= block.timestamp && p.end > p.start, "window");
        require(p.liquidityBps >= 5_000 && p.liquidityBps <= 10_000 && p.tgeBps <= 10_000, "bps");
        require(a.treasury != address(0) && a.community != address(0), "wallets");

        token = address(new LaunchToken(t.name, t.symbol, t.decimals, t.totalSupply, address(this)));
        sale = Clones.clone(saleImplementation);
        LaunchSale(sale).initialize(token, msg.sender, p, feeBps, feeRecipient, router, locker);

        uint256 unit = 10 ** t.decimals;
        // Same rounding as LaunchSale.finalize so the reserve always covers the liquidity leg.
        uint256 saleTokens = (p.hardCap * unit) / p.price;
        uint256 lpReserve = (((p.hardCap * p.liquidityBps) / 10_000) * unit) / p.price;
        uint256 creatorAmt = (t.totalSupply * a.creatorBps) / 10_000;
        uint256 treasuryAmt = (t.totalSupply * a.treasuryBps) / 10_000;
        // reverts on underflow if allocations exceed supply
        uint256 indexAmt = indexBps == 0 ? 0 : (t.totalSupply * indexBps) / 10_000;
        uint256 communityAmt = t.totalSupply - saleTokens - lpReserve - creatorAmt - treasuryAmt - indexAmt;

        IERC20 tk = IERC20(token);
        tk.safeTransfer(sale, saleTokens + lpReserve + indexAmt);
        if (indexAmt > 0) LaunchSale(sale).setIndex(index, indexAmt);
        if (creatorAmt > 0) {
            tk.forceApprove(address(vesting), creatorAmt);
            vesting.create(token, msg.sender, creatorAmt, p.end, a.creatorCliff, a.creatorVesting == 0 ? 1 : a.creatorVesting);
        }
        if (treasuryAmt > 0) tk.safeTransfer(a.treasury, treasuryAmt);
        if (communityAmt > 0) tk.safeTransfer(a.community, communityAmt);

        if (msg.value > 0) {
            (bool ok,) = feeRecipient.call{value: msg.value}("");
            require(ok, "fee send");
        }

        id = launches.length;
        isSale[sale] = true;
        launches.push(Launch(token, sale, msg.sender, p.quote, uint64(block.timestamp)));
        emit LaunchCreated(id, token, sale, msg.sender, p.quote);
    }

    function launchCount() external view returns (uint256) {
        return launches.length;
    }

    function getLaunches(uint256 offset, uint256 limit) external view returns (Launch[] memory out) {
        uint256 n = launches.length;
        if (offset >= n) return out;
        uint256 end = offset + limit > n ? n : offset + limit;
        out = new Launch[](end - offset);
        for (uint256 i = offset; i < end; i++) out[i - offset] = launches[i];
    }
}
