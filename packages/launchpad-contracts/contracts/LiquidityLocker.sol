// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Time-locks LP tokens (or raw liquidity assets when no DEX router is configured).
/// token == address(0) locks native currency.
contract LiquidityLocker is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Lock {
        address token;
        address beneficiary;
        uint256 amount;
        uint64 unlockAt;
        bool withdrawn;
    }

    Lock[] public locks;

    event Locked(uint256 indexed id, address indexed token, address indexed beneficiary, uint256 amount, uint64 unlockAt);
    event Withdrawn(uint256 indexed id);

    function lock(address token, uint256 amount, uint64 unlockAt, address beneficiary)
        external
        payable
        nonReentrant
        returns (uint256 id)
    {
        require(beneficiary != address(0), "beneficiary");
        if (token == address(0)) {
            require(msg.value == amount, "value");
        } else {
            require(msg.value == 0, "value");
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        }
        id = locks.length;
        locks.push(Lock(token, beneficiary, amount, unlockAt, false));
        emit Locked(id, token, beneficiary, amount, unlockAt);
    }

    function withdraw(uint256 id) external nonReentrant {
        Lock storage l = locks[id];
        require(msg.sender == l.beneficiary, "auth");
        require(block.timestamp >= l.unlockAt, "locked");
        require(!l.withdrawn, "done");
        l.withdrawn = true;
        if (l.token == address(0)) {
            (bool ok,) = l.beneficiary.call{value: l.amount}("");
            require(ok, "send");
        } else {
            IERC20(l.token).safeTransfer(l.beneficiary, l.amount);
        }
        emit Withdrawn(id);
    }

    function lockCount() external view returns (uint256) {
        return locks.length;
    }
}
