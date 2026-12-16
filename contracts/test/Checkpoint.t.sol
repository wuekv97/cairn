// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Setup} from "./Setup.sol";

/// @dev Compare otherwise-identical setRates calls with forge test --gas-report --match-contract CheckpointTest.
contract CheckpointTest is Setup {
    function testSameBlock() public {
        provide(2000e6);
        position(1000e6);
        pool.setRates(0.02e18, 0.8e18, 0.06e18, 0.6e18);
        assert(pool.debtOf(B) == 1000e6);
    }

    function testAfterOneDay() public {
        provide(2000e6);
        position(1000e6);
        vm.warp(block.timestamp + 1 days);
        pool.setRates(0.02e18, 0.8e18, 0.06e18, 0.6e18);
        assert(pool.debtOf(B) == 1000e6 + uint256(57500000) / 365);
    }
}
