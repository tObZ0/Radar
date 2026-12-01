// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {LaunchToken} from "./LaunchToken.sol";
import {LaunchPair} from "./LaunchPair.sol";

interface ILaunchDeployer {
    function deploy(string calldata name, string calldata symbol, uint256 supply, bytes32 salt)
        external
        returns (address token, address pair);
}

/// @title LaunchDeployer
/// @notice Token + pair factory, split from the Launchpad to keep each contract under the 24 KB code limit
///         and to make launch templates swappable for future launch configurations. Only the Launchpad
///         fixed at construction may call it.
contract LaunchDeployer is ILaunchDeployer {
    address public immutable launchpad;

    error NotLaunchpad();

    constructor(address launchpad_) {
        launchpad = launchpad_;
    }

    function deploy(string calldata name, string calldata symbol, uint256 supply, bytes32 salt)
        external
        returns (address token, address pair)
    {
        if (msg.sender != launchpad) revert NotLaunchpad();
        token = address(new LaunchToken{salt: salt}(name, symbol, supply, msg.sender));
        pair = address(new LaunchPair{salt: salt}(IERC20(token)));
    }
}
