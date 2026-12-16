// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CairnPool} from "../src/CairnPool.sol";
import {CairnOracle} from "../src/CairnOracle.sol";
import {DemoFeed, DemoToken} from "../src/Fixtures.sol";

interface Vm {
    function warp(uint256 time) external;
    function prank(address user) external;
    function startPrank(address user) external;
    function stopPrank() external;
    function expectRevert(bytes4 selector) external;
    function expectRevert(bytes calldata data) external;
}

/// @dev Use Foundry native cheatcodes without pulling in a second dependency tree.
abstract contract Setup {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant ALL = type(uint256).max;
    address internal constant A = address(11);
    address internal constant B = address(12);
    address internal constant C = address(13);
    DemoFeed internal eth;
    DemoFeed internal btc;
    DemoToken internal weth;
    DemoToken internal wbtc;
    DemoToken internal usdc;
    CairnPool internal pool;
    CairnOracle internal oracle;
    address internal e;
    address internal b;

    function setUp() public virtual {
        vm.warp(2 days);
        eth = new DemoFeed(2_000e8, 8);
        btc = new DemoFeed(80_000e18, 18);
        weth = new DemoToken("WETH", 18);
        wbtc = new DemoToken("WBTC", 8);
        usdc = new DemoToken("USDC", 6);
        e = address(weth);
        b = address(wbtc);
        oracle = new CairnOracle(
            [e, b], [address(eth), address(btc)], [uint32(2 days), uint32(1 days)], address(0)
        );
        pool = new CairnPool(address(usdc), e, b, oracle, address(this));
        for (uint160 i = 11; i <= 13; i++) {
            address who = address(i);
            usdc.mint(who, 20_000_000e6);
            weth.mint(who, 10_000e18);
            wbtc.mint(who, 250e8);
            vm.startPrank(who);
            usdc.approve(address(pool), ALL);
            weth.approve(address(pool), ALL);
            wbtc.approve(address(pool), ALL);
            vm.stopPrank();
        }
    }

    function provide(uint256 amount) internal {
        vm.prank(A);
        pool.supply(amount);
    }

    function position(uint256 amount) internal {
        vm.startPrank(B);
        pool.deposit(e, 1e18);
        pool.borrow(amount);
        vm.stopPrank();
    }
}
