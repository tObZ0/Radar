// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

enum LaunchKind {
    TaxFree,
    Taxed,
    Fair
}

/// @notice Everything the platform permit commits to. Changing any field invalidates the permit.
struct LaunchTerms {
    address creator;
    LaunchKind kind;
    string name;
    string symbol;
    /// keccak256 of the canonical metadata JSON (description and image hash).
    bytes32 metadataHash;
    /// Pricing token. Wrapped OKB means the launch is priced in native OKB.
    address quote;
    /// Quote amount raised at sell-out.
    uint256 target;
    uint16 buyTaxBps;
    uint16 sellTaxBps;
    /// Fair Launch only. 0 = no limit.
    uint32 maxSharesPerWallet;
    /// CREATE2 salt, mined so the token address ends in the platform suffix.
    bytes32 salt;
}

struct Permit {
    bytes32 permitId;
    uint64 expiresAt;
    bytes signature;
}

struct MarketInit {
    address token;
    address quote;
    address pair;
    address creator;
    address distributor;
    uint256 target;
    uint32 maxSharesPerWallet;
}

interface ILaunchFactory {
    function wokb() external view returns (address);
    function treasury() external view returns (address);
}

interface IMarket {
    function initialize(MarketInit calldata init) external;
}

interface ILaunchToken {
    function initialize(
        string calldata name_,
        string calldata symbol_,
        address market_,
        address pair_,
        address distributor_,
        uint16 buyTaxBps_,
        uint16 sellTaxBps_
    ) external;
    function marketPull(address from, uint256 amount) external;
    function openTrading() external;
}

interface IDividendDistributor {
    function initialize(address token_, address quote_, address pair_, address market_, uint16 platformBps_) external;
    function sync(address account, uint256 balance) external;
    function process() external;
}
