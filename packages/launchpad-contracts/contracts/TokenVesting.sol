// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice Cliff + linear vesting schedules. Used for creator / team allocations.
contract TokenVesting {
    using SafeERC20 for IERC20;

    struct Schedule {
        address token;
        address beneficiary;
        uint256 total;
        uint256 released;
        uint64 start;
        uint64 cliff;
        uint64 duration;
    }

    Schedule[] public schedules;

    event ScheduleCreated(uint256 indexed id, address indexed token, address indexed beneficiary, uint256 total);
    event Released(uint256 indexed id, uint256 amount);

    function create(address token, address beneficiary, uint256 total, uint64 start, uint64 cliff, uint64 duration)
        external
        returns (uint256 id)
    {
        require(beneficiary != address(0) && total > 0, "params");
        require(duration > 0 && cliff <= duration, "duration");
        IERC20(token).safeTransferFrom(msg.sender, address(this), total);
        id = schedules.length;
        schedules.push(Schedule(token, beneficiary, total, 0, start, cliff, duration));
        emit ScheduleCreated(id, token, beneficiary, total);
    }

    function vested(uint256 id) public view returns (uint256) {
        Schedule memory s = schedules[id];
        if (block.timestamp < s.start + s.cliff) return 0;
        uint256 elapsed = block.timestamp - s.start;
        if (elapsed >= s.duration) return s.total;
        return (s.total * elapsed) / s.duration;
    }

    function release(uint256 id) external {
        Schedule storage s = schedules[id];
        uint256 amount = vested(id) - s.released;
        require(amount > 0, "nothing");
        s.released += amount;
        IERC20(s.token).safeTransfer(s.beneficiary, amount);
        emit Released(id, amount);
    }

    function scheduleCount() external view returns (uint256) {
        return schedules.length;
    }
}
