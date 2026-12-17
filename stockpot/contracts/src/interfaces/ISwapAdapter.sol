// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Converts ETH into one basket asset. Adapters are allowlisted per asset by the vault owner.
interface ISwapAdapter {
    /// @param token  asset to buy
    /// @param data   adapter-specific routing data (e.g. Uniswap v3 fee tier)
    /// @param minOut minimum amount of `token` the caller accepts
    /// @param recipient who receives the bought tokens
    /// @return amountOut amount the adapter reports; callers must still measure balances
    function swapExactETHForToken(address token, bytes calldata data, uint256 minOut, address recipient)
        external
        payable
        returns (uint256 amountOut);
}
