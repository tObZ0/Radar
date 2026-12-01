// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice WETH9-style wrapper for native HYPE (canonical WHYPE on Elysium: 0xbA876237B0F021A6c6D852d6c26E107997cC5E81).
interface IWHYPE is IERC20 {
    function deposit() external payable;
    function withdraw(uint256 amount) external;
}
