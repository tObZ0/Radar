// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {DarkPoolVault} from "../src/DarkPoolVault.sol";
import {DarkPoolSettlement} from "../src/DarkPoolSettlement.sol";
import {MatcherRegistry} from "../src/MatcherRegistry.sol";
import {IMatcherRegistry} from "../src/interfaces/IMatcherRegistry.sol";
import {IWHYPE} from "../src/interfaces/IWHYPE.sol";
import {MockERC20, MockWHYPE} from "../test/mocks/Mocks.sol";

/// @notice Deploys DARKPOOL and writes deployments/<chainId>.json.
///
/// Env:
///   MATCHER_SIGNER      (optional) address that signs batches (from the matcher keygen command)
///   MATCHER_ENC_KEY     (optional) bytes32 X25519 public key of the matcher
///   FINAL_OWNER         (optional) owner to hand over to (Ownable2Step: must call acceptOwnership)
///   GUARDIAN            (optional) pause/revoke key, defaults to deployer
///   ROTATION_DELAY      (optional) seconds; defaults to 172800 (48h) on 99901, 0 elsewhere
///   CAP_WHYPE / CAP_USDC (optional) guarded-launch vault caps in atoms; default on 99901: 1,000 WHYPE / 50,000 USDC
///
/// Chains:
///   99901 Elysium mainnet  → canonical WHYPE/USDC (docs/contract-addresses)
///   99801 Elysium testnet  → bridged WHYPE/USDC resolved through the official testnet gateway router
///   31337 local anvil      → deploys mock WHYPE/USDC (DEV-MOCK, never on a public chain)
///   other                  → requires WHYPE and USDC env vars
contract Deploy is Script {
    address constant ELYSIUM_WHYPE = 0xbA876237B0F021A6c6D852d6c26E107997cC5E81;
    address constant ELYSIUM_USDC = 0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65;
    // Elysium testnet: resolved via the official testnet gateway router 0x89659883…ac718
    // (calculateL2TokenAddress for HyperEVM WHYPE; USDC's l2Gateway is the router's default gateway).
    address constant TESTNET_WHYPE = 0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234;
    address constant TESTNET_USDC = 0x7D29d8047B905000459c0E80c34a26CeedcB47b2;

    function run() external {
        address deployer = msg.sender;
        address guardian = vm.envOr("GUARDIAN", deployer);
        address finalOwner = vm.envOr("FINAL_OWNER", address(0));
        // Optional: when unset, no matcher is proposed and the owner proposes one later.
        address matcherSigner = vm.envOr("MATCHER_SIGNER", address(0));
        bytes32 matcherEncKey = vm.envOr("MATCHER_ENC_KEY", bytes32(0));
        uint64 delay = uint64(vm.envOr("ROTATION_DELAY", block.chainid == 99901 ? uint256(172_800) : uint256(0)));

        vm.startBroadcast();
        (address whype, address usdc, bool mock) = _tokens();

        MatcherRegistry registry = new MatcherRegistry(deployer, guardian, delay);
        DarkPoolVault vault = new DarkPoolVault(deployer, IWHYPE(whype));
        DarkPoolSettlement settlement = new DarkPoolSettlement(deployer, guardian, vault, registry);

        vault.setSettlement(address(settlement));
        vault.setTokenAllowed(whype, true);
        vault.setTokenAllowed(usdc, true);
        uint256 capW = vm.envOr("CAP_WHYPE", block.chainid == 99901 ? uint256(1_000e18) : uint256(0));
        uint256 capU = vm.envOr("CAP_USDC", block.chainid == 99901 ? uint256(50_000e6) : uint256(0));
        if (capW != 0) vault.setDepositCap(whype, capW);
        if (capU != 0) vault.setDepositCap(usdc, capU);
        settlement.setMarket(whype, usdc, true);
        if (matcherSigner != address(0)) {
            registry.proposeMatcher(matcherSigner, matcherEncKey, bytes32(0), IMatcherRegistry.TrustMode.OperatorTrusted);
            if (delay == 0) registry.activateMatcher();
        }

        if (finalOwner != address(0)) {
            registry.transferOwnership(finalOwner);
            vault.transferOwnership(finalOwner);
            settlement.transferOwnership(finalOwner);
        }
        vm.stopBroadcast();

        string memory k = "deployment";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeUint(k, "deployedAtBlock", block.number);
        vm.serializeBool(k, "mockTokens", mock);
        vm.serializeAddress(k, "whype", whype);
        vm.serializeAddress(k, "usdc", usdc);
        vm.serializeAddress(k, "registry", address(registry));
        vm.serializeAddress(k, "vault", address(vault));
        vm.serializeBytes32(k, "marketWhypeUsdc", settlement.marketIdOf(whype, usdc));
        string memory json = vm.serializeAddress(k, "settlement", address(settlement));
        string memory path = string.concat("./deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);
        console2.log("deployment written to", path);
    }

    function _tokens() internal returns (address whype, address usdc, bool mock) {
        if (block.chainid == 99901) return (ELYSIUM_WHYPE, ELYSIUM_USDC, false);
        if (block.chainid == 99801) return (TESTNET_WHYPE, TESTNET_USDC, false);
        if (block.chainid == 31337) {
            return (address(new MockWHYPE()), address(new MockERC20("USD Coin (DEV-MOCK)", "USDC", 6)), true);
        }
        return (vm.envAddress("WHYPE"), vm.envAddress("USDC"), false);
    }
}
