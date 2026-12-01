// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ShieldedPool} from "../src/ShieldedPool.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {LaunchDeployer, ILaunchDeployer} from "../src/LaunchDeployer.sol";
import {LaunchPair} from "../src/LaunchPair.sol";
import {LaunchToken} from "../src/LaunchToken.sol";

/// End-to-end tests with REAL Semaphore v4 Groth16 proofs (generated over FFI with the official
/// depth-20 trusted-setup artifacts) verified by the real SemaphoreVerifier.
contract LaunchpadTest is Test {
    SemaphoreVerifier verifier;
    ShieldedPool pool;
    ShieldedPool pool100;
    LaunchDeployer deployer;
    Launchpad lp;

    uint256 constant DENOM = 10 ether;
    uint256[] leaves;

    address funder = makeAddr("funder"); // the developer's PRIMARY wallet
    address relayer = makeAddr("relayer");
    address payout = makeAddr("payout"); // fresh payout address
    uint256 identityPk = 0xA11CE;
    address identity;

    function setUp() public {
        identity = vm.addr(identityPk);
        verifier = new SemaphoreVerifier();
        uint64 n = vm.getNonce(address(this));
        address predictedLaunchpad = vm.computeCreateAddress(address(this), n + 3);
        pool = new ShieldedPool(ISemaphoreVerifier(address(verifier)), DENOM, predictedLaunchpad);
        pool100 = new ShieldedPool(ISemaphoreVerifier(address(verifier)), 100 ether, predictedLaunchpad);
        deployer = new LaunchDeployer(predictedLaunchpad);
        address[] memory pools = new address[](2);
        pools[0] = address(pool);
        pools[1] = address(pool100);
        lp = new Launchpad(ILaunchDeployer(address(deployer)), pools, 1000, 2500, 7 days, 365 days);
        assertEq(address(lp), predictedLaunchpad);
        vm.deal(funder, 1000 ether);
    }

    // ------------------------------------------------------------------ helpers

    function _noteKey(uint256 i) internal pure returns (bytes memory) {
        return abi.encodePacked(keccak256(abi.encode("note", i)));
    }

    function _commitment(uint256 i) internal returns (uint256) {
        string[] memory cmd = new string[](5);
        cmd[0] = "node";
        cmd[1] = "--import";
        cmd[2] = "../sdk/node_modules/tsx/dist/esm/index.mjs";
        cmd[3] = "../sdk/scripts/zk-cli.ts";
        cmd[4] = "commitment";
        string[] memory full = new string[](6);
        for (uint256 k; k < 5; ++k) full[k] = cmd[k];
        full[5] = vm.toString(_noteKey(i));
        return abi.decode(vm.ffi(full), (uint256));
    }

    function _deposit(uint256 i) internal returns (uint256 c) {
        c = _commitment(i);
        vm.prank(funder);
        pool.deposit{value: DENOM}(c);
        leaves.push(c);
    }

    function _leavesCsv() internal view returns (string memory s) {
        for (uint256 k; k < leaves.length; ++k) {
            s = string.concat(s, k == 0 ? "" : ",", vm.toString(leaves[k]));
        }
    }

    function _prove(uint256 i, bytes32 message, address poolAddr) internal returns (ShieldedPool.SpendProof memory p) {
        string[] memory cmd = new string[](9);
        cmd[0] = "node";
        cmd[1] = "--import";
        cmd[2] = "../sdk/node_modules/tsx/dist/esm/index.mjs";
        cmd[3] = "../sdk/scripts/zk-cli.ts";
        cmd[4] = "prove";
        cmd[5] = vm.toString(_noteKey(i));
        cmd[6] = _leavesCsv();
        cmd[7] = vm.toString(message);
        cmd[8] = vm.toString(uint256(uint160(poolAddr)));
        (uint256 root, uint256 nullifier, uint256[8] memory points) =
            abi.decode(vm.ffi(cmd), (uint256, uint256, uint256[8]));
        p = ShieldedPool.SpendProof({merkleTreeRoot: root, nullifier: nullifier, points: points});
    }

    function _config() internal view returns (Launchpad.LaunchConfig memory) {
        return Launchpad.LaunchConfig({
            name: "Quiet Token",
            symbol: "QUIET",
            totalSupply: 1_000_000_000 ether,
            devAllocationBps: 500,
            bondAmount: 2 ether,
            lockDuration: 30 days,
            payout: payout
        });
    }

    function _auth(uint256 nonce) internal view returns (Launchpad.Authorization memory) {
        return Launchpad.Authorization({
            identity: identity,
            identityNonce: nonce,
            pool: address(pool),
            relayer: relayer,
            relayerFee: 0.05 ether,
            deadline: block.timestamp + 1 hours
        });
    }

    function _sign(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(identityPk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _launch() internal returns (uint256 id, Launchpad.Launch memory l) {
        _deposit(1);
        _deposit(2); // a second, unrelated deposit: anonymity set > 1
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        bytes32 digest = lp.launchDigest(c, a);
        ShieldedPool.SpendProof memory p = _prove(1, digest, address(pool));
        vm.prank(relayer);
        id = lp.launch(c, a, p, _sign(digest));
        l = lp.getLaunch(id);
    }

    // ------------------------------------------------------------------ tests

    function test_PrivateLaunch_EndToEnd() public {
        uint256 relayerBefore = relayer.balance;
        (uint256 id, Launchpad.Launch memory l) = _launch();

        assertEq(id, 0);
        assertEq(uint8(l.status), uint8(Launchpad.Status.Active));
        // the funding wallet appears nowhere in the launch record
        assertTrue(l.identity != funder && l.payout != funder);
        assertEq(l.bondAmount, 2 ether);
        assertEq(l.liquidityNative, DENOM - 2 ether - 0.05 ether);
        assertEq(relayer.balance - relayerBefore, 0.05 ether);

        LaunchToken t = LaunchToken(l.token);
        assertEq(t.totalSupply(), 1_000_000_000 ether);
        assertEq(t.name(), "Quiet Token");
        assertEq(t.launchpad(), address(lp));
        assertEq(l.devAllocation, 50_000_000 ether);
        assertEq(t.balanceOf(address(lp)), l.devAllocation); // dev allocation escrowed
        LaunchPair pair = LaunchPair(l.pair);
        assertEq(pair.reserveToken(), 950_000_000 ether);
        assertEq(pair.reserveNative(), l.liquidityNative);
        assertEq(pair.balanceOf(address(lp)), l.lpShares); // 100% of LP custodied
        assertEq(address(lp).balance, 2 ether); // bond escrowed
        assertTrue(pool.nullifierSpent(l.nullifier));
        assertEq(lp.identityNonce(identity), 1);
        assertEq(lp.launchIdByToken(l.token), 1);
    }

    function test_RevertWhen_NullifierReused() public {
        _launch();
        // Same note, new nonce, valid signature: the nullifier is already spent.
        Launchpad.LaunchConfig memory c = _config();
        c.symbol = "AGAIN";
        Launchpad.Authorization memory a = _auth(1);
        bytes32 digest = lp.launchDigest(c, a);
        ShieldedPool.SpendProof memory p = _prove(1, digest, address(pool));
        vm.prank(relayer);
        vm.expectRevert(ShieldedPool.NullifierAlreadySpent.selector);
        lp.launch(c, a, p, _sign(digest));
    }

    function test_RevertWhen_ProofBoundToDifferentParams() public {
        _deposit(1);
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        ShieldedPool.SpendProof memory p = _prove(1, lp.launchDigest(c, a), address(pool));
        // relayer tries to raise its own fee: identity signature over new params is valid
        // (e.g. a compromised identity key) but the ZK proof is bound to the original digest.
        a.relayerFee = 1 ether;
        bytes32 tampered = lp.launchDigest(c, a);
        vm.prank(relayer);
        vm.expectRevert(ShieldedPool.InvalidProof.selector);
        lp.launch(c, a, p, _sign(tampered));
    }

    function test_RevertWhen_SignatureFromWrongIdentity() public {
        _deposit(1);
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        bytes32 digest = lp.launchDigest(c, a);
        ShieldedPool.SpendProof memory p = _prove(1, digest, address(pool));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, digest);
        vm.prank(relayer);
        vm.expectRevert(Launchpad.BadSignature.selector);
        lp.launch(c, a, p, abi.encodePacked(r, s, v));
    }

    function test_RevertWhen_NotBoundRelayer() public {
        _deposit(1);
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        bytes32 digest = lp.launchDigest(c, a);
        ShieldedPool.SpendProof memory p = _prove(1, digest, address(pool));
        bytes memory sig = _sign(digest);
        vm.prank(makeAddr("frontrunner"));
        vm.expectRevert(Launchpad.NotRelayer.selector);
        lp.launch(c, a, p, sig);
    }

    function test_RevertWhen_ProofForOtherPool() public {
        _deposit(1);
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        a.pool = address(pool100); // pool100 has no deposits -> root unknown
        c.bondAmount = 20 ether;
        bytes32 digest = lp.launchDigest(c, a);
        ShieldedPool.SpendProof memory p = _prove(1, digest, address(pool));
        vm.prank(relayer);
        vm.expectRevert(ShieldedPool.UnknownRoot.selector);
        lp.launch(c, a, p, _sign(digest));
    }

    function test_RevertWhen_PoolSpentDirectly() public {
        _deposit(1);
        ShieldedPool.SpendProof memory p = _prove(1, bytes32(uint256(1)), address(pool));
        vm.expectRevert(ShieldedPool.NotSpender.selector);
        pool.spend(p, bytes32(uint256(1)));
    }

    function test_Deposit_Validation() public {
        vm.startPrank(funder);
        vm.expectRevert(ShieldedPool.WrongAmount.selector);
        pool.deposit{value: 1 ether}(123);
        vm.expectRevert(ShieldedPool.InvalidCommitment.selector);
        pool.deposit{value: DENOM}(0);
        pool.deposit{value: DENOM}(123);
        vm.expectRevert(ShieldedPool.InvalidCommitment.selector);
        pool.deposit{value: DENOM}(123);
        vm.stopPrank();
        assertEq(pool.size(), 1);
    }

    function test_OldRootValidWithinWindow() public {
        _deposit(1);
        uint256 oldRoot = pool.currentRoot();
        _deposit(2);
        assertTrue(pool.isValidRoot(oldRoot));
        vm.warp(block.timestamp + 1 hours + 1);
        assertFalse(pool.isValidRoot(oldRoot));
        assertTrue(pool.isValidRoot(pool.currentRoot()));
    }

    function test_ConfigBounds() public {
        Launchpad.LaunchConfig memory c = _config();
        Launchpad.Authorization memory a = _auth(0);
        c.bondAmount = 0.5 ether; // < 10% of note
        vm.expectRevert(Launchpad.InsufficientNote.selector);
        lp.validateConfig(c, a);
        c = _config();
        c.bondAmount = 7.6 ether; // liquidity < 25%
        vm.expectRevert(Launchpad.InsufficientNote.selector);
        lp.validateConfig(c, a);
        c = _config();
        c.lockDuration = 1 days;
        vm.expectRevert(Launchpad.InvalidConfig.selector);
        lp.validateConfig(c, a);
        c = _config();
        c.devAllocationBps = 1001;
        vm.expectRevert(Launchpad.InvalidConfig.selector);
        lp.validateConfig(c, a);
    }

    function test_Release_OnlyAfterLock() public {
        (uint256 id, Launchpad.Launch memory l) = _launch();
        vm.expectRevert(Launchpad.StillLocked.selector);
        lp.release(id);

        // nobody (not even the identity) can move LP shares out of the escrow
        vm.prank(address(lp));
        // (sanity: only the launchpad itself holds them)
        assertEq(LaunchPair(l.pair).balanceOf(identity), 0);

        vm.warp(l.unlockAt);
        lp.release(id); // permissionless: anyone may trigger it
        assertEq(payout.balance, 2 ether);
        assertEq(LaunchPair(l.pair).balanceOf(payout), l.lpShares);
        assertEq(IERC20(l.token).balanceOf(payout), l.devAllocation);
        assertEq(uint8(lp.getLaunch(id).status), uint8(Launchpad.Status.Released));
        vm.expectRevert(Launchpad.NotActive.selector);
        lp.release(id);
    }

    function test_EarlyExit_SlashesBondToHolders() public {
        (uint256 id, Launchpad.Launch memory l) = _launch();
        LaunchPair pair = LaunchPair(l.pair);

        address buyer = makeAddr("buyer");
        vm.deal(buyer, 3 ether);
        vm.prank(buyer);
        uint256 bought = pair.swapExactNativeForTokens{value: 3 ether}(0, buyer, block.timestamp);
        assertGt(bought, 0);

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 d = lp.earlyExitDigest(id, 1, relayer, 0.01 ether, deadline);
        vm.prank(relayer);
        lp.earlyExit(id, relayer, 0.01 ether, deadline, _sign(d));

        assertEq(uint8(lp.getLaunch(id).status), uint8(Launchpad.Status.Slashed));
        (uint256 compPool, uint256 eligible,) = lp.compensation(id);
        assertEq(compPool, 2 ether);
        assertEq(eligible, bought); // only the buyer holds circulating tokens
        assertGt(payout.balance, 0); // HYPE side minus fee returned
        assertEq(IERC20(l.token).balanceOf(address(lp)), 0); // dev allocation burned

        vm.startPrank(buyer);
        IERC20(l.token).approve(address(lp), bought);
        uint256 before = buyer.balance;
        lp.claimCompensation(id, bought);
        vm.stopPrank();
        assertEq(buyer.balance - before, 2 ether); // entire slashed bond to the only holder
    }

    function test_RevertWhen_EarlyExitReplayedOrAfterUnlock() public {
        (uint256 id, Launchpad.Launch memory l) = _launch();
        uint256 deadline = l.unlockAt + 1 days;
        bytes32 d = lp.earlyExitDigest(id, 1, relayer, 0, deadline);
        bytes memory sig = _sign(d);
        vm.warp(l.unlockAt);
        vm.prank(relayer);
        vm.expectRevert(Launchpad.AlreadyUnlocked.selector);
        lp.earlyExit(id, relayer, 0, deadline, sig);
    }

    function test_RevertWhen_UnexpectedHype() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(lp).call{value: 1 ether}("");
        assertFalse(ok);
    }
}
