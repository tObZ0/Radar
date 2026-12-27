// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Stand-in for a tokenized stock on local chains and testnets. It has no value and no
///         connection to any real issuer. Anyone can mint test units.
contract MockStock is ERC20 {
    uint256 public constant FAUCET_AMOUNT = 100e18;

    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    function faucet() external {
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}
