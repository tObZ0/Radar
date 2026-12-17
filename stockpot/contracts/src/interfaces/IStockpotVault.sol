// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IStockpotVault {
    function deposit(address pot) external payable;
    function setPortfolioFromLaunchpad(address pot, address[] calldata assets, uint16[] calldata weightsBps) external;
    function validatePortfolio(address[] calldata assets, uint16[] calldata weightsBps) external view;
}
