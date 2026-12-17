// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ISwapAdapter} from "../interfaces/ISwapAdapter.sol";

/// @dev Uniswap SwapRouter02 (no deadline field). With tokenIn == WETH9 the router wraps msg.value itself.
interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
}

/// @title UniswapV3SwapAdapter
/// @notice Buys a basket asset with ETH through a Uniswap v3 WETH/asset pool. `data` = abi.encode(uint24 feeTier).
///         Router and WETH addresses are constructor arguments: take them from Uniswap's official deployment
///         list for Robinhood Chain, never from a third-party site.
contract UniswapV3SwapAdapter is ISwapAdapter {
    ISwapRouter02 public immutable router;
    address public immutable weth;

    constructor(ISwapRouter02 router_, address weth_) {
        router = router_;
        weth = weth_;
    }

    function swapExactETHForToken(address token, bytes calldata data, uint256 minOut, address recipient)
        external
        payable
        returns (uint256 amountOut)
    {
        uint24 fee = abi.decode(data, (uint24));
        amountOut = router.exactInputSingle{value: msg.value}(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: weth,
                tokenOut: token,
                fee: fee,
                recipient: recipient,
                amountIn: msg.value,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        );
    }
}
