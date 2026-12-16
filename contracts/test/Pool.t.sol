// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Setup, CairnPool, CairnOracle, DemoToken} from "./Setup.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract PoolTest is Setup {
    function testInvalidSetup() public {
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        new CairnPool(address(usdc), e, b, oracle, address(0));
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        new CairnPool(b, e, b, oracle, A);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        new CairnPool(address(usdc), b, e, oracle, A);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        new CairnPool(address(usdc), e, e, oracle, A);
    }

    function testMaxDrawAfterInterest() public {
        provide(5000e6);
        position(1000e6);
        vm.warp(block.timestamp + 1 days);
        vm.startPrank(C);
        pool.deposit(e, 1e18);
        CairnPool.Account memory p = pool.account(C);
        assert(p.available == p.capacity - 1);
        vm.expectRevert(CairnPool.Unsafe.selector);
        pool.borrow(p.capacity);
        pool.borrow(p.available);
        assert(pool.debtOf(C) == p.capacity);
        assert(pool.account(C).available == 0);
    }

    function testMixedCollateral() public {
        provide(100_000e6);
        vm.startPrank(B);
        pool.deposit(e, 2e18);
        pool.deposit(b, 1e7);
        CairnPool.Account memory p = pool.account(B);
        assert(p.eth == 2e18 && p.btc == 1e7);
        assert(p.collateralValue == 12_000e6);
        assert(p.available == 8_600e6 && p.capacity == p.available);
        assert(p.threshold == 9_520e6 && p.health == ALL);
        pool.borrow(8_600e6);
        assert(pool.account(B).available == 0);
        vm.expectRevert(CairnPool.Unsafe.selector);
        pool.borrow(1);
        vm.expectRevert(CairnPool.Unsafe.selector);
        pool.redeem(e, 1e18);
        pool.repay(3_000e6);
        pool.redeem(e, ALL);
        assert(pool.account(B).debt == 5_600e6 && pool.risk(e).total == 0);
        pool.repay(ALL);
        pool.redeem(b, 1e6);
        assert(pool.collateral(B, b) == 9e6);
        assert(pool.account(B).health == ALL);
        vm.stopPrank();
        vm.prank(A);
        pool.withdraw(ALL);
        assert(pool.cash() == 0 && pool.totalLP() == 0);
    }

    function testInterestAndShares() public {
        provide(2_000e6);
        position(1_000e6);
        CairnPool.Market memory m = pool.market();
        assert(m.utilization == 0.5e18 && m.borrowAPR == 0.0575e18 && m.supplyAPR == 0.02875e18);
        vm.warp(block.timestamp + 365 days);
        assert(pool.debtOf(B) == 1_057.5e6 && pool.supplied(A) == 2_057.5e6);
        // Interest checkpoints at the prior curve on reconfiguration.
        pool.setRates(0, 0.5e18, 0, 0);
        vm.warp(block.timestamp + 365 days);
        eth.set(2_000e8);
        btc.set(80_000e18);
        assert(pool.account(B).interest == 57.5e6);
        vm.startPrank(C);
        pool.supply(500e6);
        assert(pool.supplied(C) >= 500e6 - 1 && pool.supplied(C) <= 500e6);
        pool.deposit(b, 1e8);
        pool.borrow(700e6);
        assert(pool.debtOf(C) >= 700e6 && pool.debtOf(C) <= 700e6 + 1);
        vm.stopPrank();
        vm.startPrank(B);
        pool.repay(20e6);
        assert(pool.principal(B) == 1000e6);
        pool.repay(100e6);
        assert(pool.principal(B) >= 937.5e6 && pool.principal(B) <= 937.5e6 + 1);
        pool.repay(ALL);
        vm.stopPrank();
        vm.prank(C);
        pool.repay(ALL);
        assert(pool.debtOf(C) == 0 && pool.debtOf(B) == 0);
        assert(pool.market().borrowed == 0 && pool.totalShares() == 0);
    }

    function testRemainderCarry() public {
        provide(20);
        position(10);
        pool.setRates(1e18, 0.5e18, 0, 0);
        uint256 start = block.timestamp;
        for (uint256 i = 1; i <= 12; ++i) {
            vm.warp(start + i * 1 weeks);
            provide(1);
        }
        // Every weekly increment is < 1 micro-USDC. Together they sum to over two.
        assert(pool.debtOf(B) == 12);
    }

    function testKinkAndInsufficientLiquidity() public {
        assert(pool.rates().kink == 0.8e18);
        provide(1000e6);
        position(800e6);
        assert(pool.market().borrowAPR == 0.08e18);
        vm.prank(B);
        pool.borrow(200e6);
        assert(pool.market().borrowAPR == 0.68e18 && pool.market().supplyAPR == 0.68e18);
        vm.expectRevert(CairnPool.InsufficientLiquidity.selector);
        pool.borrow(1);
        vm.prank(A);
        vm.expectRevert(CairnPool.InsufficientLiquidity.selector);
        pool.withdraw(1);
    }

    function testDirectDonationsIgnored() public {
        provide(1);
        vm.prank(A);
        usdc.transfer(address(pool), 1_000_000e6);
        assert(pool.supplied(A) == 1);
        vm.prank(C);
        pool.supply(1e6);
        assert(pool.supplied(C) == 1e6);
        vm.startPrank(C);
        pool.withdraw(1);
        pool.withdraw(ALL);
        assert(pool.supplied(A) == 1 && pool.supplied(C) == 0);
    }

    function testAccess() public {
        vm.startPrank(C);
        vm.expectRevert(CairnPool.Unauthorized.selector);
        pool.setCaps(1, 1);
        vm.expectRevert(CairnPool.Unauthorized.selector);
        pool.setPaused(true);
        vm.expectRevert(CairnPool.Unauthorized.selector);
        pool.setRisk(e, 0, 1, 1, 1);
        vm.expectRevert(CairnPool.Unauthorized.selector);
        pool.setRates(0, 1, 1, 1);
    }

    function testInvalidConfiguration() public {
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRates(0, 0, 0, 0);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRates(0, 1e18, 0, 0);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRates(2e18, 1, 1, 1);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRisk(e, 1, 1, 1, 1);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRisk(e, 0, 1, 0.16e18, 1);
        vm.expectRevert(CairnPool.InvalidConfiguration.selector);
        pool.setRisk(e, 0, 0.95e18, 0.1e18, 1);
        vm.expectRevert(CairnPool.Unsupported.selector);
        pool.risk(address(usdc));
    }

    function testCaps() public {
        provide(2000e6);
        position(400e6);
        pool.setCaps(1000e6, 401e6);
        pool.setRisk(e, 0.5e18, 0.7e18, 0.1e18, 1);
        assert(pool.risk(e).total == 1e18 && pool.risk(e).bonus == 0.1e18);
        assert(pool.account(B).available == 1e6);
        vm.expectRevert(CairnPool.CapExceeded.selector);
        pool.supply(1);
        vm.expectRevert(CairnPool.CapExceeded.selector);
        pool.borrow(1e6 + 1);
        vm.expectRevert(CairnPool.CapExceeded.selector);
        pool.deposit(e, 1);
    }

    function testEmptyActions() public {
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.supply(0);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.withdraw(ALL);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.withdraw(1);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.repay(1);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.borrow(0);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.deposit(e, 0);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.redeem(e, 0);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.redeem(b, 1);
        vm.expectRevert(CairnPool.Unsupported.selector);
        pool.deposit(A, 1);
    }

    function testPauseRecovery() public {
        provide(2000e6);
        position(1000e6);
        pool.setPaused(true);
        assert(pool.account(B).available == 0);
        vm.startPrank(B);
        vm.expectRevert(CairnPool.Paused.selector);
        pool.supply(1);
        vm.expectRevert(CairnPool.Paused.selector);
        pool.borrow(1);
        vm.expectRevert(CairnPool.Paused.selector);
        pool.liquidate(B, e, 1, 0);
        vm.expectRevert(CairnPool.Paused.selector);
        pool.redeem(e, 1);
        pool.deposit(e, 1e18);
        pool.repay(ALL);
        pool.redeem(e, ALL);
        vm.stopPrank();
        vm.prank(A);
        pool.withdraw(ALL);
        pool.setPaused(false);
        assert(pool.cash() == 0 && pool.collateral(B, e) == 0 && !pool.paused());
    }

    function testFuzzBorrow(uint128 draw, uint128 partialPayment, uint32 elapsed) public {
        provide(2000e6);
        uint256 amount = 1 + draw % 1500e6;
        position(amount);
        uint256 time = elapsed % 365 days;
        uint256 apr = pool.market().borrowAPR;
        vm.warp(block.timestamp + time);
        uint256 expected = amount + amount * apr * time / (365 days * 1e18);
        assert(pool.debtOf(B) == expected);
        vm.startPrank(B);
        uint256 pay = 1 + partialPayment % expected;
        pool.repay(pay);
        assert(pool.debtOf(B) == expected - pay);
        if (pay < expected) pool.repay(ALL);
        vm.stopPrank();
        assert(pool.cash() == 2000e6 + expected - amount);
        assert(pool.supplied(A) == pool.cash());
    }

    function testInexactAndReentrantTransfer() public {
        Adversarial token = new Adversarial();
        CairnPool guarded = new CairnPool(address(token), e, b, oracle, A);
        token.initialize(guarded);
        vm.expectRevert(CairnPool.InexactTransfer.selector);
        guarded.supply(10);
        token.setCallback();
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        guarded.supply(10);
        assert(guarded.totalLP() == 0 && guarded.cash() == 0);
    }
}

contract Adversarial is DemoToken {
    CairnPool private pool;
    bool private callback;
    constructor() DemoToken("Invalid", 6) {}

    function initialize(CairnPool target) external {
        pool = target;
    }

    function setCallback() external {
        callback = true;
    }

    function transferFrom(address, address, uint256) public override returns (bool) {
        if (callback) pool.withdraw(1);
        return true;
    }
}
