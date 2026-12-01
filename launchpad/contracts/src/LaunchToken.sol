// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title LaunchToken
/// @notice Standard fixed-supply ERC-20. No owner, no mint after construction, no pause, no blacklist,
///         no transfer fee and no upgradeability. The full supply is minted once to the Launchpad, which
///         places it into the launch pool and the developer allocation escrow.
contract LaunchToken is ERC20 {
    /// @notice The Launchpad that created this token (for provenance checks).
    address public immutable launchpad;

    constructor(string memory name_, string memory symbol_, uint256 supply_, address recipient)
        ERC20(name_, symbol_)
    {
        launchpad = recipient;
        _mint(recipient, supply_);
    }
}
