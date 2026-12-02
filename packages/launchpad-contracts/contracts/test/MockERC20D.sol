// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @dev Test-only token with configurable decimals (e.g. 6 for USDC-like quotes).
contract MockERC20D is ERC20 {
    uint8 private immutable _d;

    constructor(uint8 d) ERC20("Quote", "Q") {
        _d = d;
    }

    function decimals() public view override returns (uint8) {
        return _d;
    }

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
}
