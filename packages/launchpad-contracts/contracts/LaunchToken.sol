// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Fixed-supply ERC20 minted once to the factory. No owner, no mint, no tax.
contract LaunchToken is ERC20 {
    uint8 private immutable _dec;

    constructor(string memory name_, string memory symbol_, uint8 decimals_, uint256 supply, address to)
        ERC20(name_, symbol_)
    {
        _dec = decimals_;
        _mint(to, supply);
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }
}
