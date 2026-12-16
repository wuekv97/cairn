// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Setup, Vm, CairnPool} from "./Setup.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface Updater {
    function refresh(uint256 price) external;
}

/// @dev Constrain calls to valid actor actions. Any unexpected revert fails the invariant run.
contract ActorHandler {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    CairnPool private immutable pool;
    Updater private immutable updater;
    address private immutable weth;

    constructor(CairnPool p, address token) {
        pool = p;
        updater = Updater(msg.sender);
        weth = token;
    }

    function actor(uint256 seed) private pure returns (address) {
        return address(uint160(11 + seed % 3));
    }

    function supply(uint256 seed, uint80 amount) external {
        vm.prank(actor(seed));
        pool.supply(1e6 + amount % 2000e6);
    }

    function withdraw(uint256 seed, uint80 amount) external {
        address user = actor(seed);
        uint256 limit = Math.min(pool.supplied(user), pool.cash());
        if (limit == 0) return;
        vm.prank(user);
        pool.withdraw(1 + amount % limit);
    }

    function deposit(uint256 seed, uint96 amount) external {
        vm.prank(actor(seed));
        pool.deposit(weth, 1 + amount % 1e18);
    }

    function redeem(uint256 seed, uint96 amount) external {
        address user = actor(seed);
        uint256 balance = pool.collateral(user, weth);
        if (balance == 0 || pool.debtOf(user) != 0) return;
        vm.prank(user);
        pool.redeem(weth, 1 + amount % balance);
    }

    function borrow(uint256 seed, uint96 amount) external {
        address user = actor(seed);
        uint256 limit = pool.account(user).available;
        if (limit <= 1) return;
        vm.prank(user);
        pool.borrow(1 + amount % (limit - 1));
        CairnPool.Account memory p = pool.account(user);
        assert(p.debt <= p.capacity);
    }

    function repay(uint256 seed, uint96 amount, bool full) external {
        address user = actor(seed);
        uint256 due = pool.debtOf(user);
        if (due == 0) return;
        vm.prank(user);
        pool.repay(full ? due : 1 + amount % due);
    }

    function advance(uint32 interval, uint32 price) external {
        vm.warp(block.timestamp + interval % 1 days);
        updater.refresh(500e8 + uint256(price) * 100);
    }

    function liquidate(uint256 seed) external {
        address user = actor(seed);
        CairnPool.Account memory p = pool.account(user);
        if (p.debt <= p.threshold) return;
        if (p.eth > 0) {
            (uint256 pay, uint256 seize) = pool.previewLiquidation(user, weth, type(uint256).max);
            vm.prank(address(13));
            pool.liquidate(user, weth, pay, seize);
        }
        if (pool.collateral(user, weth) == 0 && pool.debtOf(user) > 0) pool.writeOff(user);
    }
}

contract StatefulTest is Setup, Updater {
    ActorHandler private handler;

    function setUp() public override {
        super.setUp();
        provide(5000e6);
        position(1000e6);
        handler = new ActorHandler(pool, e);
    }

    function refresh(uint256 price) external {
        require(msg.sender == address(handler));
        eth.set(int256(price));
    }

    function targetContracts() external view returns (address[] memory targets) {
        targets = new address[](1);
        targets[0] = address(handler);
    }

    function invariant_balanceSheetAndRounding() external view {
        CairnPool.Market memory m = pool.market();
        assert(m.supply == m.cash + m.borrowed);
        assert(m.cash == usdc.balanceOf(address(pool)));
        assert(m.utilization <= 1e18 && m.supplyAPR <= m.borrowAPR);
        assert(pool.totalShares() == pool.shares(A) + pool.shares(B) + pool.shares(C));
        assert((m.borrowed == 0) == (pool.totalShares() == 0));
        uint256 deposits = pool.collateral(A, e) + pool.collateral(B, e) + pool.collateral(C, e);
        assert(pool.risk(e).total == deposits && weth.balanceOf(address(pool)) == deposits);
        uint256 claims = pool.supplied(A) + pool.supplied(B) + pool.supplied(C);
        uint256 liabilities = pool.debtOf(A) + pool.debtOf(B) + pool.debtOf(C);
        assert(claims <= m.supply && m.supply - claims <= 2);
        assert(liabilities >= m.borrowed && liabilities - m.borrowed <= 2);
    }
}
