// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {CairnPool} from "../src/CairnPool.sol";
import {CairnOracle} from "../src/CairnOracle.sol";
import {DemoToken} from "../src/Fixtures.sol";

/// @dev Invoke FOUNDRY_PROFILE=fork forge test --fork-url "$BASE_SEPOLIA_RPC" --fork-block-number 72287887
contract BaseSepoliaTest {
    function testRealFeedBorrowAndRepay() public {
        assert(block.chainid == 84532);
        address eth = 0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1;
        address btc = 0x0FB99723Aee6f420beAD13e6bBB79b7E6F034298;
        DemoToken weth = new DemoToken("WETH", 18);
        DemoToken wbtc = new DemoToken("WBTC", 8);
        DemoToken usdc = new DemoToken("USDC", 6);
        CairnOracle oracle = new CairnOracle(
            [address(weth), address(wbtc)], [eth, btc], [uint32(1500), uint32(1500)], address(0)
        );
        CairnPool pool = new CairnPool(address(usdc), address(weth), address(wbtc), oracle, address(this));
        uint256 ethPrice = pool.price(address(weth));
        uint256 btcPrice = pool.price(address(wbtc));
        assert(ethPrice > 0 && btcPrice > 0);
        usdc.mint(address(this), 100_000e6);
        weth.mint(address(this), 1e18);
        wbtc.mint(address(this), 1e7);
        weth.approve(address(pool), 1e18);
        wbtc.approve(address(pool), 1e7);
        usdc.approve(address(pool), type(uint256).max);
        pool.supply(100_000e6);
        pool.deposit(address(weth), 1e18);
        pool.deposit(address(wbtc), 1e7);
        CairnPool.Account memory p = pool.account(address(this));
        assert(p.collateralValue == ethPrice + btcPrice / 10);
        pool.borrow(p.available / 2);
        assert(pool.account(address(this)).health > 1e18);
        pool.repay(type(uint256).max);
        pool.withdraw(type(uint256).max);
        assert(usdc.balanceOf(address(this)) == 100_000e6 && pool.totalShares() == 0);
    }
}
