// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title StockpotToken
/// @notice Plain fixed-supply ERC-20 deployed by the launchpad. No owner, no mint, no tax, no blacklist:
///         the project's utility lives in its product, the holder rewards live in the vault.
contract StockpotToken is ERC20, ERC20Permit {
    /// @notice Off-chain project profile (JSON: description, website, docs, socials, category, logo).
    string public metadataURI;
    address public immutable launchpad;

    constructor(string memory name_, string memory symbol_, string memory metadataURI_, uint256 supply, address to)
        ERC20(name_, symbol_)
        ERC20Permit(name_)
    {
        metadataURI = metadataURI_;
        launchpad = msg.sender;
        _mint(to, supply);
    }
}
