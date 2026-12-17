// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Moves a graduated token's curve ETH and reserved tokens into permanent DEX liquidity.
interface IGraduator {
    /// @dev The launchpad has already transferred `tokenAmount` of `token` to the graduator and sends ETH as value.
    /// @return pool address of the pool that now holds the liquidity
    function graduate(address token, uint256 tokenAmount) external payable returns (address pool);
}
