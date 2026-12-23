// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IStockpotVault {
    function deposit(address pot) external payable;
    function registerPot(address pot) external;
}
