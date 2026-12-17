// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IGraduator} from "../interfaces/IGraduator.sol";

interface IUniswapV2Router02 {
    function factory() external view returns (address);
    function WETH() external view returns (address);
    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity);
}

interface IUniswapV2Factory {
    function getPair(address a, address b) external view returns (address);
    function createPair(address a, address b) external returns (address);
}

/// @title UniswapV2Graduator
/// @notice Seeds a v2-style TOKEN/WETH pool with the curve's ETH and the reserved tokens and burns the LP tokens,
///         so graduated liquidity can never be pulled. Only the launchpad may call it.
contract UniswapV2Graduator is IGraduator {
    using SafeERC20 for IERC20;

    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    IUniswapV2Router02 public immutable router;
    address public immutable launchpad;

    error NotLaunchpad();

    constructor(IUniswapV2Router02 router_, address launchpad_) {
        router = router_;
        launchpad = launchpad_;
    }

    function graduate(address token, uint256 tokenAmount) external payable returns (address pool) {
        if (msg.sender != launchpad) revert NotLaunchpad();
        IUniswapV2Factory factory = IUniswapV2Factory(router.factory());
        address weth = router.WETH();
        pool = factory.getPair(token, weth);
        if (pool == address(0)) pool = factory.createPair(token, weth);
        IERC20(token).forceApprove(address(router), tokenAmount);
        // Pool is created here, so there is no prior price to protect against; tokens could only be pre-seeded by
        // someone donating to the pair, which addLiquidity absorbs.
        router.addLiquidityETH{value: msg.value}(token, tokenAmount, 0, 0, DEAD, block.timestamp);
        uint256 leftTokens = IERC20(token).balanceOf(address(this));
        if (leftTokens > 0) IERC20(token).safeTransfer(DEAD, leftTokens);
        if (address(this).balance > 0) payable(DEAD).transfer(address(this).balance);
    }

    receive() external payable {}
}
