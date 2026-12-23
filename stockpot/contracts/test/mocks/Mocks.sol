// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IGraduator} from "../../src/interfaces/IGraduator.sol";

contract MockGraduator is IGraduator {
    address public lastToken;
    uint256 public lastEth;
    uint256 public lastTokens;

    function graduate(address token, uint256 tokenAmount) external payable returns (address) {
        lastToken = token;
        lastEth = msg.value;
        lastTokens = tokenAmount;
        require(IERC20(token).balanceOf(address(this)) >= tokenAmount, "tokens not sent");
        return address(this);
    }
}

contract RejectEth {
    receive() external payable {
        revert("no");
    }
}
