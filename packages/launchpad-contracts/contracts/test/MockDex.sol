// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @dev Test-only, minimal UniswapV2-shaped DEX.
contract MockPair is ERC20 {
    address public immutable factory;

    constructor() ERC20("LP", "LP") {
        factory = msg.sender;
    }

    function mint(address to, uint256 a) external {
        require(msg.sender == MockV2Factory(factory).router(), "auth");
        _mint(to, a);
    }
}

contract MockV2Factory {
    address public router;
    mapping(address => mapping(address => address)) public pairs;

    function setRouter(address r) external {
        router = r;
    }

    function getPair(address a, address b) external view returns (address) {
        return pairs[a][b];
    }

    function createPair(address a, address b) public returns (address p) {
        p = address(new MockPair());
        pairs[a][b] = p;
        pairs[b][a] = p;
    }
}

contract MockWETH is ERC20 {
    constructor() ERC20("Wrapped", "W") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }
}

contract MockV2Router {
    MockV2Factory public immutable factory;
    MockWETH public immutable weth;
    bool public broken;

    constructor(MockV2Factory f, MockWETH w) {
        factory = f;
        weth = w;
    }

    function WETH() external view returns (address) {
        return address(weth);
    }

    function setBroken(bool b) external {
        broken = b;
    }

    function _pair(address a, address b) internal returns (address p) {
        p = factory.getPair(a, b);
        if (p == address(0)) p = factory.createPair(a, b);
    }

    function addLiquidity(address a, address b, uint256 amtA, uint256 amtB, uint256, uint256, address to, uint256)
        external
        returns (uint256, uint256, uint256)
    {
        require(!broken, "broken");
        address p = _pair(a, b);
        IERC20(a).transferFrom(msg.sender, p, amtA);
        IERC20(b).transferFrom(msg.sender, p, amtB);
        MockPair(p).mint(to, amtA);
        return (amtA, amtB, amtA);
    }

    function addLiquidityETH(address t, uint256 amt, uint256, uint256, address to, uint256)
        external
        payable
        returns (uint256, uint256, uint256)
    {
        require(!broken, "broken");
        address p = _pair(t, address(weth));
        IERC20(t).transferFrom(msg.sender, p, amt);
        weth.deposit{value: msg.value}();
        weth.transfer(p, msg.value);
        MockPair(p).mint(to, amt);
        return (amt, msg.value, amt);
    }
}

/// @dev Takes a 1% fee on every transfer.
contract MockFeeToken is ERC20 {
    constructor() ERC20("Fee", "FEE") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function _update(address from, address to, uint256 v) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = v / 100;
            super._update(from, address(0xdead), fee);
            v -= fee;
        }
        super._update(from, to, v);
    }
}

/// @dev Rejects native transfers — used to prove finalize cannot be blocked.
contract RejectingCreator {
    function create(address factory, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory r) = factory.call(data);
        require(ok, "create failed");
        return r;
    }

    function call(address target, bytes calldata data) external {
        (bool ok,) = target.call(data);
        require(ok, "call failed");
    }
}
