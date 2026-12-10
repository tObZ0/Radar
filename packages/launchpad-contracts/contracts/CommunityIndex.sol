// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IIndexFactory {
    function isSale(address) external view returns (bool);
}

interface IIndexSale {
    function raised() external view returns (uint256);
    function token() external view returns (address);
    function contributed(address) external view returns (uint256);
    function finalized() external view returns (bool);
}

/// @title Elysium Index — the community owns a slice of every launch.
/// @notice Every launch sends a slice of its token supply here when its sale finalizes.
/// Backers of *eligible* launches earn non-transferable shares (each eligible launch adds a fixed
/// number of shares, split pro-rata by contribution). Shares redeem at any time for a pro-rata
/// slice of every token held. Eligibility is curated by the owner so self-funded junk launches
/// cannot mint shares against the vault.
contract CommunityIndex is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_SHARES_PER_LAUNCH = 1_000_000e18;

    IIndexFactory public factory;

    mapping(address => uint256) public eligibleShares; // sale => shares it will add (0 = not eligible)
    mapping(address => uint256) public saleShares; // snapshot at finalize
    mapping(address => uint256) public saleRaised; // snapshot at finalize
    mapping(address => mapping(address => bool)) public sharesClaimed; // sale => user => claimed

    mapping(address => uint256) public sharesOf;
    uint256 public totalShares;

    address[] public holdings;
    mapping(address => bool) public isHolding;

    event FactorySet(address factory);
    event EligibilitySet(address indexed sale, uint256 shares);
    event LaunchIndexed(address indexed sale, address indexed token, uint256 shares, uint256 raised);
    event SharesClaimed(address indexed user, address indexed sale, uint256 shares);
    event Redeemed(address indexed user, uint256 shares);

    constructor(address owner_) Ownable(owner_) {}

    function setFactory(address f) external onlyOwner {
        require(address(factory) == address(0) && f != address(0), "factory");
        factory = IIndexFactory(f);
        emit FactorySet(f);
    }

    /// @notice Mark a launch as Index-eligible before it finalizes. 0 removes eligibility.
    function setEligible(address sale, uint256 shares) external onlyOwner {
        require(factory.isSale(sale), "not a sale");
        require(!IIndexSale(sale).finalized(), "finalized");
        require(shares <= MAX_SHARES_PER_LAUNCH, "shares");
        eligibleShares[sale] = shares;
        emit EligibilitySet(sale, shares);
    }

    /// @notice Called by a sale during finalize (after it transferred its index tokens here).
    function onFinalize() external {
        address sale = msg.sender;
        require(address(factory) != address(0) && factory.isSale(sale), "not a sale");
        require(saleShares[sale] == 0, "indexed");
        uint256 s = eligibleShares[sale];
        uint256 r = IIndexSale(sale).raised();
        if (s == 0 || r == 0) return;
        saleShares[sale] = s;
        saleRaised[sale] = r;
        totalShares += s;
        address t = IIndexSale(sale).token();
        if (!isHolding[t]) {
            isHolding[t] = true;
            holdings.push(t);
        }
        emit LaunchIndexed(sale, t, s, r);
    }

    function claimableShares(address sale, address user) public view returns (uint256) {
        if (saleShares[sale] == 0 || sharesClaimed[sale][user]) return 0;
        return (IIndexSale(sale).contributed(user) * saleShares[sale]) / saleRaised[sale];
    }

    function claimShares(address[] calldata sales) external {
        for (uint256 i; i < sales.length; i++) {
            uint256 s = claimableShares(sales[i], msg.sender);
            if (s == 0) continue;
            sharesClaimed[sales[i]][msg.sender] = true;
            sharesOf[msg.sender] += s;
            emit SharesClaimed(msg.sender, sales[i], s);
        }
    }

    /// @notice Burn `amount` shares for a pro-rata slice of each token in `tokens`.
    /// Tokens must be strictly ascending (no duplicates). Tokens left out are forfeited to remaining holders.
    function redeem(uint256 amount, address[] calldata tokens) external nonReentrant {
        require(amount > 0 && amount <= sharesOf[msg.sender], "amount");
        uint256 ts = totalShares;
        sharesOf[msg.sender] -= amount;
        totalShares = ts - amount;
        for (uint256 i; i < tokens.length; i++) {
            require(i == 0 || tokens[i] > tokens[i - 1], "order");
            uint256 out = (IERC20(tokens[i]).balanceOf(address(this)) * amount) / ts;
            if (out > 0) IERC20(tokens[i]).safeTransfer(msg.sender, out);
        }
        emit Redeemed(msg.sender, amount);
    }

    function holdingsList() external view returns (address[] memory) {
        return holdings;
    }
}
