// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Test fixtures for RADAR integration tests on a local EVM.
contract SimpleToken {
    string public name;
    string public symbol;
    uint8 public decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    event Transfer(address indexed from, address indexed to, uint256 value);

    constructor(string memory n, string memory s, uint8 d, uint256 supply) {
        name = n; symbol = s; decimals = d;
        totalSupply = supply; balanceOf[msg.sender] = supply;
        emit Transfer(address(0), msg.sender, supply);
    }
    function transfer(address to, uint256 v) external returns (bool) {
        balanceOf[msg.sender] -= v; balanceOf[to] += v;
        emit Transfer(msg.sender, to, v); return true;
    }
}

contract RiskyToken {
    string public name = "Risky";
    string public symbol = "RSK";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    address public owner;
    bool public paused;
    mapping(address => uint256) public balanceOf;
    mapping(address => bool) public isBlacklisted;
    uint256 public fee;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    constructor() { owner = msg.sender; emit OwnershipTransferred(address(0), msg.sender); }
    modifier onlyOwner() { require(msg.sender == owner, "owner"); _; }
    function mint(address to, uint256 v) external onlyOwner { totalSupply += v; balanceOf[to] += v; emit Transfer(address(0), to, v); }
    function pause() external onlyOwner { paused = true; }
    function unpause() external onlyOwner { paused = false; }
    function blacklist(address a) external onlyOwner { isBlacklisted[a] = true; }
    function setFee(uint256 f) external onlyOwner { fee = f; }
    function transfer(address to, uint256 v) external returns (bool) {
        require(!paused && !isBlacklisted[msg.sender], "blocked");
        balanceOf[msg.sender] -= v; balanceOf[to] += v; emit Transfer(msg.sender, to, v); return true;
    }
    function renounceOwnership() external onlyOwner { emit OwnershipTransferred(owner, address(0)); owner = address(0); }
}

/// Minimal Uniswap-V2-compatible pair: real reserves bookkeeping and the canonical events.
contract MiniPair {
    address public factory;
    address public token0;
    address public token1;
    uint112 private r0;
    uint112 private r1;
    event Mint(address indexed sender, uint256 amount0, uint256 amount1);
    event Burn(address indexed sender, uint256 amount0, uint256 amount1, address indexed to);
    event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to);
    event Sync(uint112 reserve0, uint112 reserve1);
    constructor(address a, address b) { factory = msg.sender; (token0, token1) = a < b ? (a, b) : (b, a); }
    function getReserves() external view returns (uint112, uint112, uint32) { return (r0, r1, uint32(block.timestamp)); }
    function addLiquidity(uint112 a0, uint112 a1) external { r0 += a0; r1 += a1; emit Mint(msg.sender, a0, a1); emit Sync(r0, r1); }
    function removeLiquidity(uint112 a0, uint112 a1, address to) external { r0 -= a0; r1 -= a1; emit Burn(msg.sender, a0, a1, to); emit Sync(r0, r1); }
    function swap0For1(uint112 in0, uint112 out1, address to) external { r0 += in0; r1 -= out1; emit Swap(msg.sender, in0, 0, 0, out1, to); emit Sync(r0, r1); }
}

contract MiniFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;
    event PairCreated(address indexed token0, address indexed token1, address pair, uint256 allPairsLength);
    function createPair(address a, address b) external returns (address p) {
        p = address(new MiniPair(a, b));
        (address t0, address t1) = a < b ? (a, b) : (b, a);
        getPair[t0][t1] = p; getPair[t1][t0] = p; allPairs.push(p);
        emit PairCreated(t0, t1, p, allPairs.length);
    }
}

/// EIP-1967 transparent-style proxy (storage slots only; enough for detection tests).
contract Proxy1967 {
    bytes32 private constant IMPL = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    bytes32 private constant ADMIN = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;
    constructor(address impl) {
        assembly { sstore(IMPL, impl) sstore(ADMIN, caller()) }
    }
    fallback() external payable {
        assembly {
            let impl := sload(IMPL)
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), impl, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch ok case 0 { revert(0, returndatasize()) } default { return(0, returndatasize()) }
        }
    }
}

/// ERC-20 with allowances and an owner-only mint, used to stage token lifecycles for Rug Replay tests.
contract ReplayToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    address public owner;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    constructor(string memory n, string memory s, uint256 supply) {
        name = n; symbol = s; owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
        _mint(msg.sender, supply);
    }
    function _mint(address to, uint256 v) internal { totalSupply += v; balanceOf[to] += v; emit Transfer(address(0), to, v); }
    function _move(address from, address to, uint256 v) internal { balanceOf[from] -= v; balanceOf[to] += v; emit Transfer(from, to, v); }
    function transfer(address to, uint256 v) external returns (bool) { _move(msg.sender, to, v); return true; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; emit Approval(msg.sender, s, v); return true; }
    function transferFrom(address from, address to, uint256 v) external returns (bool) {
        if (from != msg.sender) allowance[from][msg.sender] -= v;
        _move(from, to, v); return true;
    }
    function mint(address to, uint256 v) external { require(msg.sender == owner, "owner"); _mint(to, v); }
    function renounceOwnership() external { require(msg.sender == owner, "owner"); emit OwnershipTransferred(owner, address(0)); owner = address(0); }
}

interface IReplayERC20 {
    function transferFrom(address, address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
}

/// Constant-product pair that really moves tokens and emits the Uniswap V2 events in the canonical order (Sync before Mint/Burn/Swap).
contract ReplayPair {
    address public factory;
    address public token0;
    address public token1;
    address public provider;
    uint256 private r0;
    uint256 private r1;
    event Mint(address indexed sender, uint256 amount0, uint256 amount1);
    event Burn(address indexed sender, uint256 amount0, uint256 amount1, address indexed to);
    event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to);
    event Sync(uint112 reserve0, uint112 reserve1);
    constructor(address a, address b) { factory = msg.sender; (token0, token1) = a < b ? (a, b) : (b, a); }
    function getReserves() external view returns (uint112, uint112, uint32) { return (uint112(r0), uint112(r1), uint32(block.timestamp)); }
    function _sync() internal { emit Sync(uint112(r0), uint112(r1)); }
    function addLiquidity(uint256 a0, uint256 a1) external {
        if (provider == address(0)) provider = msg.sender;
        IReplayERC20(token0).transferFrom(msg.sender, address(this), a0);
        IReplayERC20(token1).transferFrom(msg.sender, address(this), a1);
        r0 += a0; r1 += a1; _sync(); emit Mint(msg.sender, a0, a1);
    }
    /// Removes `bps` basis points of both reserves (provider only).
    function removeLiquidity(uint256 bps, address to) external {
        require(msg.sender == provider, "provider");
        uint256 a0 = r0 * bps / 10000; uint256 a1 = r1 * bps / 10000;
        r0 -= a0; r1 -= a1;
        IReplayERC20(token0).transfer(to, a0);
        IReplayERC20(token1).transfer(to, a1);
        _sync(); emit Burn(msg.sender, a0, a1, to);
    }
    function swap(address tokenIn, uint256 amountIn, address to) external returns (uint256 out) {
        bool zeroIn = tokenIn == token0;
        require(zeroIn || tokenIn == token1, "token");
        (uint256 rIn, uint256 rOut) = zeroIn ? (r0, r1) : (r1, r0);
        IReplayERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        out = amountIn * 997 * rOut / (rIn * 1000 + amountIn * 997);
        IReplayERC20(zeroIn ? token1 : token0).transfer(to, out);
        if (zeroIn) { r0 += amountIn; r1 -= out; } else { r1 += amountIn; r0 -= out; }
        _sync();
        emit Swap(msg.sender, zeroIn ? amountIn : 0, zeroIn ? 0 : amountIn, zeroIn ? 0 : out, zeroIn ? out : 0, to);
    }
}

contract ReplayFactory {
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;
    event PairCreated(address indexed token0, address indexed token1, address pair, uint256 allPairsLength);
    function createPair(address a, address b) external returns (address p) {
        p = address(new ReplayPair(a, b));
        (address t0, address t1) = a < b ? (a, b) : (b, a);
        getPair[t0][t1] = p; getPair[t1][t0] = p; allPairs.push(p);
        emit PairCreated(t0, t1, p, allPairs.length);
    }
}
