// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Setup, CairnPool} from "./Setup.sol";

contract LiquidationTest is Setup {
    function testHealthyAndThresholdBoundary() public {
        provide(2000e6);
        position(1230e6);
        eth.set(1500e8);
        assert(pool.account(B).health == 1e18);
        vm.expectRevert(CairnPool.Healthy.selector);
        pool.previewLiquidation(B, e, ALL);
        eth.set(1499e8);
        (uint256 amount,) = pool.previewLiquidation(B, e, ALL);
        assert(amount == 615e6);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.previewLiquidation(B, b, ALL);
        vm.expectRevert(CairnPool.InvalidAmount.selector);
        pool.previewLiquidation(B, e, 0);
        vm.expectRevert(CairnPool.Unsupported.selector);
        pool.previewLiquidation(B, A, ALL);
    }

    function testPartialCloseAndCompetingKeeper() public {
        provide(2000e6);
        position(1500e6);
        eth.set(1770e8);
        uint256 before = weth.balanceOf(C);
        (uint256 amount, uint256 seize) = pool.previewLiquidation(B, e, ALL);
        assert(amount == 750e6 && seize == uint256(750e6) * 105 * 1e18 / (100 * 1770e6));
        vm.prank(C);
        pool.liquidate(B, e, amount, seize);
        assert(weth.balanceOf(C) - before == seize);
        assert(pool.risk(e).total == 1e18 - seize);
        assert(pool.debtOf(B) == 750e6 && pool.account(B).health > 1e18);
        vm.prank(A);
        vm.expectRevert(CairnPool.Healthy.selector);
        pool.liquidate(B, e, amount, seize);
    }

    function testQuoteBecomesStale() public {
        provide(2000e6);
        position(1500e6);
        eth.set(1500e8);
        (, uint256 seize) = pool.previewLiquidation(B, e, 100e6);
        eth.set(1550e8);
        vm.prank(C);
        vm.expectRevert(CairnPool.Slippage.selector);
        pool.liquidate(B, e, 100e6, seize);
        assert(pool.debtOf(B) == 1500e6 && pool.risk(e).total == 1e18);
    }

    function testExhaustionAndExplicitLoss() public {
        provide(2_000e6);
        position(1_500e6);
        eth.set(1050e8);
        assert(pool.badDebt() == 0 && pool.debtOf(B) > 0);
        (uint256 paid, uint256 seized) = pool.previewLiquidation(B, e, ALL);
        assert(paid == 1_000e6 && seized == 1e18);
        vm.prank(C);
        pool.liquidate(B, e, ALL, seized);
        assert(pool.debtOf(B) == 0 && pool.badDebt() == 500e6 && pool.supplied(A) == 1500e6);

        vm.prank(A);
        pool.withdraw(ALL);
        assert(pool.cash() == 0);
    }

    function testWithdrawalAfterLossBurnsAllSupplierShares() public {
        provide(1500e6);
        position(1500e6);
        eth.set(1050e8);
        vm.prank(C);
        pool.liquidate(B, e, ALL, 1e18);
        vm.prank(A);
        pool.withdraw(1000e6);
        assert(pool.totalLP() == 0 && pool.totalShares() == 0);
        vm.prank(C);
        pool.supply(1000e6);
        assert(pool.supplied(A) == 0 && pool.supplied(C) == 1000e6);
    }

    function testLossAllocatedProRataBeforeFirstExit() public {
        provide(750e6);
        vm.prank(C);
        pool.supply(750e6);
        position(1500e6);
        eth.set(1050e8);
        vm.prank(C);
        pool.liquidate(B, e, ALL, 1e18);
        assert(pool.badDebt() == 500e6);
        assert(pool.supplied(A) == 500e6 && pool.supplied(C) == 500e6);
        vm.prank(A);
        pool.withdraw(ALL);
        assert(pool.cash() == 500e6 && pool.supplied(C) == 500e6);
    }

    function testBothLegsBeforeLoss() public {
        provide(3000e6);
        position(1000e6);
        vm.startPrank(B);
        pool.deposit(b, 1e6);
        pool.borrow(1000e6);
        vm.stopPrank();
        eth.set(1000e8);
        btc.set(20_000e18);
        vm.startPrank(C);
        pool.liquidate(B, e, ALL, 1e18);
        assert(pool.badDebt() == 0 && pool.debtOf(B) > 0);
        pool.liquidate(B, b, ALL, 1e6);
        assert(pool.totalShares() == 0 && pool.badDebt() > 800e6);
    }

    function testDustAllowsFullClose() public {
        provide(2000e6);
        position(99e6);
        eth.set(118e8);
        (uint256 amount, uint256 seize) = pool.previewLiquidation(B, e, ALL);
        assert(amount == 99e6 && seize > 0 && seize < 1e18);
        vm.prank(C);
        pool.liquidate(B, e, amount, seize);
        assert(pool.debtOf(B) == 0);
    }

    function testFuzzIncentive(uint96 rawPrice, uint96 limit) public {
        provide(2000e6);
        position(1500e6);
        uint256 quote = 1e6 + rawPrice % 1828e6;
        eth.set(int256(quote) * 100);
        uint256 maxPay = 1 + limit % 2000e6;
        (uint256 paid, uint256 seize) = pool.previewLiquidation(B, e, maxPay);
        assert(paid > 0 && paid <= maxPay && paid <= 1500e6);
        assert(seize <= 1e18 && seize * quote * 100 <= paid * 105 * 1e18);
        vm.prank(C);
        pool.liquidate(B, e, maxPay, seize);
        assert(pool.collateral(B, e) + seize == 1e18 && pool.debtOf(B) + paid + pool.badDebt() == 1500e6);
    }
}
