// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Setup, CairnOracle, DemoFeed} from "./Setup.sol";

contract CorruptFeed {
    error FeedUnavailable();
    uint8 public decimals = 8;
    uint256 public timestamp;
    uint80 public round;
    bool private failed;

    function set(uint8 digits, uint80 id, uint256 time, bool broken) external {
        decimals = digits;
        timestamp = time;
        round = id;
        failed = broken;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        if (failed) revert FeedUnavailable();
        return (round, 100e8, timestamp, timestamp, round);
    }
}

contract OracleTest is Setup {
    function testInvalidSources() public {
        address[2] memory feeds = [address(eth), address(btc)];
        uint32[2] memory ages = [uint32(100), uint32(200)];
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        new CairnOracle([e, e], feeds, ages, address(0));
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        new CairnOracle([e, b], [address(eth), address(eth)], ages, address(0));
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        new CairnOracle([address(0), b], feeds, ages, address(0));
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        new CairnOracle([e, b], feeds, [uint32(0), uint32(10)], address(0));
        DemoFeed huge = new DemoFeed(1e30, 30);
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        new CairnOracle([e, b], [address(eth), address(huge)], ages, address(0));
        vm.expectRevert(CairnOracle.InvalidSource.selector);
        pool.price(address(usdc));
        vm.prank(A);
        vm.expectRevert(DemoFeed.Unauthorized.selector);
        eth.set(0);
    }

    function testNormalizationAndBounds() public {
        assert(pool.price(e) == 2_000e6 && pool.price(b) == 80_000e6);
        int256[5] memory invalid = [int256(0), -1, 1, 1e28, 1e18];
        for (uint256 i; i < invalid.length; i++) {
            eth.set(invalid[i]);
            expectBad(e);
            pool.price(e);
        }
        eth.set(2_000e8 + 99);
        assert(pool.price(e) == 2_000e6);
        DemoFeed sparse = new DemoFeed(25, 1);
        CairnOracle o =
            new CairnOracle([e, b], [address(sparse), address(btc)], [uint32(10), uint32(20)], address(0));
        assert(o.price(e) == 2.5e6);
    }

    function testStalenessFailsClosedAndPreservesExitPaths() public {
        provide(5_000e6);
        position(1000e6);
        vm.prank(B);
        pool.deposit(b, 1e8);
        vm.warp(block.timestamp + 1 days);
        assert(pool.price(b) == 80_000e6);
        vm.warp(block.timestamp + 1);
        assert(pool.price(e) == 2_000e6);
        expectBad(b);
        pool.account(B);
        vm.startPrank(B);
        expectBad(b);
        pool.borrow(1);
        expectBad(b);
        pool.redeem(b, ALL);
        expectBad(b);
        pool.liquidate(B, e, ALL, 0);
        pool.deposit(b, 1);
        pool.repay(ALL);
        pool.redeem(b, ALL);
        pool.redeem(e, ALL);
        vm.stopPrank();
        vm.prank(A);
        pool.withdraw(ALL);
        assert(pool.totalLP() == 0 && pool.risk(b).total == 0);
    }

    function testMalformedAndRevertingFeed() public {
        CorruptFeed faulty = new CorruptFeed();
        CairnOracle o =
            new CairnOracle([e, b], [address(faulty), address(btc)], [uint32(10), uint32(20)], address(0));
        faulty.set(8, 0, block.timestamp, false);
        expectBad(e);
        o.price(e);
        faulty.set(8, 1, 0, false);
        expectBad(e);
        o.price(e);
        faulty.set(8, 1, block.timestamp + 1, false);
        expectBad(e);
        o.price(e);
        faulty.set(18, 1, block.timestamp, false);
        expectBad(e);
        o.price(e);
        faulty.set(8, 1, block.timestamp, true);
        vm.expectRevert(CorruptFeed.FeedUnavailable.selector);
        o.price(e);
    }

    function testSequencer() public {
        CorruptFeed bad = new CorruptFeed();
        CairnOracle o = new CairnOracle(
            [e, b], [address(eth), address(btc)], [uint32(1 days), uint32(1 days)], address(bad)
        );
        vm.expectRevert(CairnOracle.SequencerUnavailable.selector);
        o.price(e);
        DemoFeed uptime = new DemoFeed(1, 0);
        o = new CairnOracle(
            [e, b], [address(eth), address(btc)], [uint32(1 days), uint32(1 days)], address(uptime)
        );
        vm.expectRevert(CairnOracle.SequencerUnavailable.selector);
        o.price(e);
        uptime.set(0);
        vm.expectRevert(CairnOracle.SequencerUnavailable.selector);
        o.price(b);
        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(CairnOracle.SequencerUnavailable.selector);
        o.price(b);
        vm.warp(block.timestamp + 1);
        assert(o.price(b) == 80_000e6);
        vm.warp(0);
        uptime.set(0);
        vm.expectRevert(CairnOracle.SequencerUnavailable.selector);
        o.price(b);
    }

    function expectBad(address asset) internal {
        vm.expectRevert(abi.encodeWithSelector(CairnOracle.UnusablePrice.selector, asset));
    }
}
