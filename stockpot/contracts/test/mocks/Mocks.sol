// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ISwapAdapter} from "../../src/interfaces/ISwapAdapter.sol";
import {IGraduator} from "../../src/interfaces/IGraduator.sol";

/// @dev Stand-in for a Stock Token, including a transfer restriction list like a compliance allowlist.
contract MockStockToken is ERC20 {
    mapping(address => bool) public blocked;

    constructor(string memory symbol_) ERC20(symbol_, symbol_) {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setBlocked(address who, bool b) external {
        blocked[who] = b;
    }

    function _update(address from, address to, uint256 value) internal override {
        require(!blocked[to], "restricted recipient");
        super._update(from, to, value);
    }
}

/// @dev Fills at a fixed price: `rate` asset units per 1 ETH.
contract MockSwapAdapter is ISwapAdapter {
    mapping(address => uint256) public rate;

    function setRate(address token, uint256 r) external {
        rate[token] = r;
    }

    function swapExactETHForToken(address token, bytes calldata, uint256 minOut, address recipient)
        external
        payable
        returns (uint256 out)
    {
        out = (msg.value * rate[token]) / 1 ether;
        require(out >= minOut, "slippage");
        MockStockToken(token).mint(recipient, out);
    }
}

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
