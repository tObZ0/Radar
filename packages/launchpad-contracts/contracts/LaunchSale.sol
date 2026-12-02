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

    mapping(address => uint256) public contributed;
    mapping(address => uint256) public claimed;

    event Contributed(address indexed user, uint256 amount);
    event Finalized(uint256 raised, uint256 fee, uint256 liquidityQuote, uint256 liquidityTokens);
    event Claimed(address indexed user, uint256 amount);
    event Refunded(address indexed user, uint256 amount);
    event Cancelled();
    event PausedSet(bool paused);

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

        if (params.quote == address(0)) {
            require(msg.value == amount, "value");
        } else {
            require(msg.value == 0, "value");
            IERC20(params.quote).safeTransferFrom(msg.sender, address(this), amount);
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
        uint256 lpTokens = tokensFor(lpQuote);
        uint64 unlockAt = uint64(block.timestamp) + params.lpLockDuration;

        if (fee > 0) _sendQuote(feeRecipient, fee);
        if (lpQuote > 0) _provideLiquidity(lpQuote, lpTokens, unlockAt);
        _sendQuote(creator, net - lpQuote);

        // burn unsold sale tokens and unused liquidity reserve
        uint256 keep = tokensFor(raised);
        uint256 bal = IERC20(token).balanceOf(address(this));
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
        LiquidityLocker lk = LiquidityLocker(locker);
        if (router == address(0)) {
            // No verified DEX on this network yet: lock both legs for the creator to seed a pool after unlock.
            IERC20(token).forceApprove(locker, lpTokens);
            lpLockId = lk.lock(token, lpTokens, unlockAt, creator);
            if (params.quote == address(0)) {
                lk.lock{value: lpQuote}(address(0), lpQuote, unlockAt, creator);
            } else {
                IERC20(params.quote).forceApprove(locker, lpQuote);
                lk.lock(params.quote, lpQuote, unlockAt, creator);
            }
            return;
        }
        IUniswapV2Router02Like r = IUniswapV2Router02Like(router);
        IERC20(token).forceApprove(router, lpTokens);
        address pairQuote;
        if (params.quote == address(0)) {
            r.addLiquidityETH{value: lpQuote}(token, lpTokens, 0, 0, address(this), block.timestamp);
            pairQuote = r.WETH();
        } else {
            IERC20(params.quote).forceApprove(router, lpQuote);
            r.addLiquidity(token, params.quote, lpTokens, lpQuote, 0, 0, address(this), block.timestamp);
            pairQuote = params.quote;
        }
        address pair = IUniswapV2FactoryLike(r.factory()).getPair(token, pairQuote);
        uint256 lp = IERC20(pair).balanceOf(address(this));
        IERC20(pair).forceApprove(locker, lp);
        lpLockId = lk.lock(pair, lp, unlockAt, creator);
    }
}
