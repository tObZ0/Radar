// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {SaleParams, IUniswapV2Router02Like, IUniswapV2FactoryLike, ILaunchFactory} from "./interfaces.sol";
import {LiquidityLocker} from "./LiquidityLocker.sol";

/// @notice One token sale. Deployed as an EIP-1167 clone by LaunchFactory.
/// Lifecycle: contribute -> finalize (soft cap met) -> claim (with TGE + linear vesting)
///                      \-> refund (soft cap missed, or cancelled)
interface ICommunityIndexHook {
    function onFinalize() external;
}

contract LaunchSale is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    address public factory;
    address public token;
    address public creator;
    address public feeRecipient;
    address public router;
    address public locker;
    uint16 public feeBps;
    uint256 public tokenUnit;
    SaleParams public params;

    uint256 public raised;
    uint256 public contributors;
    uint64 public finalizedAt;
    bool public finalized;
    bool public cancelled;
    bool public paused;
    uint256 public lpLockId;
    bool public liquidityPooled; // true if a DEX pool was seeded, false if both legs were locked
    uint256 public creatorProceeds; // pull-based: creator withdraws
    uint256 public feeOwed; // pull-based: anyone can push to feeRecipient
    address public index; // Elysium Index vault (0 = none)
    uint256 public indexTokens; // tokens forwarded to the index at finalize

    mapping(address => uint256) public contributed;
    mapping(address => uint256) public claimed;

    event Contributed(address indexed user, uint256 amount);
    event Finalized(uint256 raised, uint256 fee, uint256 liquidityQuote, uint256 liquidityTokens);
    event Claimed(address indexed user, uint256 amount);
    event Refunded(address indexed user, uint256 amount);
    event Cancelled();
    event PausedSet(bool paused);
    event ProceedsWithdrawn(address indexed to, uint256 amount);
    event FeeWithdrawn(address indexed to, uint256 amount);
    event LiquidityFallback();

    /// @dev Locks the implementation contract; clones start with factory == address(0).
    constructor() {
        factory = address(1);
    }

    function initialize(
        address token_,
        address creator_,
        SaleParams calldata p,
        uint16 feeBps_,
        address feeRecipient_,
        address router_,
        address locker_
    ) external {
        require(factory == address(0), "init");
        factory = msg.sender;
        token = token_;
        creator = creator_;
        params = p;
        feeBps = feeBps_;
        feeRecipient = feeRecipient_;
        router = router_;
        locker = locker_;
        tokenUnit = 10 ** IERC20Metadata(token_).decimals();
    }

    /// @notice Called once by the factory right after initialize.
    function setIndex(address index_, uint256 indexTokens_) external {
        require(msg.sender == factory && index == address(0) && index_ != address(0), "index");
        index = index_;
        indexTokens = indexTokens_;
    }

    modifier onlyGuardian() {
        require(msg.sender == ILaunchFactory(factory).owner(), "guardian");
        _;
    }

    // ---------- views ----------
    function tokensFor(uint256 quoteAmount) public view returns (uint256) {
        return (quoteAmount * tokenUnit) / params.price;
    }

    function status() external view returns (uint8) {
        // 0 upcoming, 1 live, 2 ended-pending, 3 finalized, 4 failed/refunding, 5 cancelled
        if (cancelled) return 5;
        if (finalized) return 3;
        if (block.timestamp < params.start) return 0;
        if (block.timestamp <= params.end && raised < params.hardCap) return 1;
        return raised >= params.softCap ? 2 : 4;
    }

    function claimable(address user) public view returns (uint256) {
        if (!finalized) return 0;
        uint256 ent = tokensFor(contributed[user]);
        uint256 tge = (ent * params.tgeBps) / 10_000;
        uint256 rest = ent - tge;
        uint256 v;
        if (params.vestDuration == 0) {
            v = ent;
        } else {
            uint256 el = block.timestamp - finalizedAt;
            v = tge + (el >= params.vestDuration ? rest : (rest * el) / params.vestDuration);
        }
        return v - claimed[user];
    }

    // ---------- actions ----------
    function contribute(uint256 amount, bytes32[] calldata proof) external payable nonReentrant {
        require(!paused && !cancelled && !finalized, "closed");
        require(block.timestamp >= params.start && block.timestamp <= params.end, "window");
        if (params.merkleRoot != bytes32(0)) {
            require(
                MerkleProof.verifyCalldata(proof, params.merkleRoot, keccak256(bytes.concat(keccak256(abi.encode(msg.sender))))),
                "not whitelisted"
            );
        }
        require(amount >= params.minContribution, "min");
        require(contributed[msg.sender] + amount <= params.maxContribution, "max");
        require(raised + amount <= params.hardCap, "hardcap");

        require(tokensFor(amount) > 0, "dust");

        if (params.quote == address(0)) {
            require(msg.value == amount, "value");
        } else {
            require(msg.value == 0, "value");
            IERC20 q = IERC20(params.quote);
            uint256 before = q.balanceOf(address(this));
            q.safeTransferFrom(msg.sender, address(this), amount);
            require(q.balanceOf(address(this)) - before == amount, "fee-on-transfer");
        }
        if (contributed[msg.sender] == 0) contributors++;
        contributed[msg.sender] += amount;
        raised += amount;
        emit Contributed(msg.sender, amount);
    }

    /// @notice Permissionless once the sale has succeeded.
    function finalize() external nonReentrant {
        require(!paused && !cancelled && !finalized, "state");
        require(raised >= params.hardCap || (block.timestamp > params.end && raised >= params.softCap), "not ready");
        finalized = true;
        finalizedAt = uint64(block.timestamp);

        uint256 fee = (raised * feeBps) / 10_000;
        uint256 net = raised - fee;
        uint256 lpQuote = (net * params.liquidityBps) / 10_000;
        uint256 keep = tokensFor(raised); // owed to buyers
        uint256 bal = IERC20(token).balanceOf(address(this));
        uint256 lpTokens = tokensFor(lpQuote);
        if (lpTokens > bal - keep - indexTokens) lpTokens = bal - keep - indexTokens; // never touch buyer or index tokens
        uint64 unlockAt = uint64(block.timestamp) + params.lpLockDuration;

        feeOwed = fee;
        creatorProceeds = net - lpQuote;
        if (lpQuote > 0) _provideLiquidity(lpQuote, lpTokens, unlockAt);

        // community slice → Elysium Index
        if (indexTokens > 0) {
            IERC20(token).safeTransfer(index, indexTokens);
            ICommunityIndexHook(index).onFinalize();
        }

        // burn unsold sale tokens and unused liquidity reserve
        bal = IERC20(token).balanceOf(address(this));
        if (bal > keep) IERC20(token).safeTransfer(DEAD, bal - keep);

        emit Finalized(raised, fee, lpQuote, lpTokens);
    }

    function claim() external nonReentrant {
        uint256 amount = claimable(msg.sender);
        require(amount > 0, "nothing");
        claimed[msg.sender] += amount;
        IERC20(token).safeTransfer(msg.sender, amount);
        emit Claimed(msg.sender, amount);
    }

    function refund() external nonReentrant {
        require(!finalized, "finalized");
        require(cancelled || (block.timestamp > params.end && raised < params.softCap), "no refund");
        uint256 amount = contributed[msg.sender];
        require(amount > 0, "nothing");
        contributed[msg.sender] = 0;
        _sendQuote(msg.sender, amount);
        emit Refunded(msg.sender, amount);
    }

    function withdrawProceeds() external nonReentrant {
        require(msg.sender == creator, "auth");
        uint256 amount = creatorProceeds;
        require(amount > 0, "nothing");
        creatorProceeds = 0;
        _sendQuote(creator, amount);
        emit ProceedsWithdrawn(creator, amount);
    }

    function withdrawFee() external nonReentrant {
        uint256 amount = feeOwed;
        require(amount > 0, "nothing");
        feeOwed = 0;
        _sendQuote(feeRecipient, amount);
        emit FeeWithdrawn(feeRecipient, amount);
    }

    function cancel() external nonReentrant {
        require(msg.sender == creator || msg.sender == ILaunchFactory(factory).owner(), "auth");
        require(!finalized && !cancelled, "state");
        cancelled = true;
        IERC20(token).safeTransfer(creator, IERC20(token).balanceOf(address(this)));
        emit Cancelled();
    }

    function setPaused(bool p) external onlyGuardian {
        paused = p;
        emit PausedSet(p);
    }

    // ---------- internal ----------
    function _sendQuote(address to, uint256 amount) internal {
        if (amount == 0) return;
        if (params.quote == address(0)) {
            (bool ok,) = to.call{value: amount}("");
            require(ok, "send");
        } else {
            IERC20(params.quote).safeTransfer(to, amount);
        }
    }

    function _provideLiquidity(uint256 lpQuote, uint256 lpTokens, uint64 unlockAt) internal {
        if (router != address(0) && _tryPool(lpQuote, lpTokens, unlockAt)) {
            liquidityPooled = true;
            return;
        }
        if (router != address(0)) emit LiquidityFallback();
        // No verified DEX, pool pre-seeded by someone else, or router failure:
        // lock both legs for the creator so finalize can never be blocked.
        LiquidityLocker lk = LiquidityLocker(locker);
        IERC20(token).forceApprove(locker, lpTokens);
        lpLockId = lk.lock(token, lpTokens, unlockAt, creator);
        if (params.quote == address(0)) {
            lk.lock{value: lpQuote}(address(0), lpQuote, unlockAt, creator);
        } else {
            IERC20(params.quote).forceApprove(locker, lpQuote);
            lk.lock(params.quote, lpQuote, unlockAt, creator);
        }
    }

    /// @dev Seeds a fresh UniswapV2-style pool at the sale price. Returns false (no state change
    /// besides cleared approvals) if the pair already holds liquidity or the router call fails.
    function _tryPool(uint256 lpQuote, uint256 lpTokens, uint64 unlockAt) internal returns (bool) {
        IUniswapV2Router02Like r = IUniswapV2Router02Like(router);
        address pairQuote;
        try r.WETH() returns (address w) {
            pairQuote = params.quote == address(0) ? w : params.quote;
        } catch {
            return false;
        }
        address existing;
        try r.factory() returns (address f) {
            try IUniswapV2FactoryLike(f).getPair(token, pairQuote) returns (address pr) {
                existing = pr;
            } catch {
                return false;
            }
        } catch {
            return false;
        }
        // A pre-existing pair with supply could be priced adversarially; refuse to add to it.
        if (
            existing != address(0)
                && (
                    IERC20(existing).totalSupply() > 0 || IERC20(token).balanceOf(existing) > 0
                        || IERC20(pairQuote).balanceOf(existing) > 0
                )
        ) return false;

        IERC20(token).forceApprove(router, lpTokens);
        bool ok;
        if (params.quote == address(0)) {
            try r.addLiquidityETH{value: lpQuote}(token, lpTokens, lpTokens, lpQuote, address(this), block.timestamp) {
                ok = true;
            } catch {}
        } else {
            IERC20(params.quote).forceApprove(router, lpQuote);
            try r.addLiquidity(token, params.quote, lpTokens, lpQuote, lpTokens, lpQuote, address(this), block.timestamp) {
                ok = true;
            } catch {}
            IERC20(params.quote).forceApprove(router, 0);
        }
        IERC20(token).forceApprove(router, 0);
        if (!ok) return false;

        address pair = IUniswapV2FactoryLike(r.factory()).getPair(token, pairQuote);
        uint256 lp = IERC20(pair).balanceOf(address(this));
        IERC20(pair).forceApprove(locker, lp);
        lpLockId = LiquidityLocker(locker).lock(pair, lp, unlockAt, creator);
        return true;
    }
}
