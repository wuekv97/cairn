// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {CairnOracle} from "./CairnOracle.sol";

/// @notice USDC liquidity shared by WETH and WBTC collateral. See docs/protocol.md for economic assumptions.
/// @dev Dollar values in 10^-6, token quantities in native units, ratios and APRs in 10^-18.
contract CairnPool is ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 private constant WAD = 1e18;
    uint256 private constant SCALE = 1e12;
    uint256 private constant YEAR = 365 days;
    uint256 private constant ALL = type(uint256).max;

    error InvalidConfiguration();
    error Unauthorized();
    error Unsupported();
    error Paused();
    error InvalidAmount();
    error InsufficientLiquidity();
    error CapExceeded();
    error Unsafe();
    error Healthy();
    error Slippage();
    error InexactTransfer();

    event Supply(address indexed user, uint256 amount);
    event Withdraw(address indexed user, uint256 amount);
    event Deposit(address indexed user, address indexed asset, uint256 amount);
    event Redeem(address indexed user, address indexed asset, uint256 amount);
    event Borrow(address indexed user, uint256 amount);
    event Repay(address indexed user, uint256 amount);
    event Liquidate(
        address indexed user, address indexed asset, address indexed keeper, uint256 amount, uint256 seize
    );
    event Loss(address indexed user, uint256 amount);
    event Checkpoint(uint256 supply, uint256 borrowed);
    event Accrued(uint256 interest);
    event PauseChanged(bool paused);
    event CapsChanged(uint256 supply, uint256 borrow);
    event RiskChanged(address indexed asset, uint256 ltv, uint256 threshold, uint256 bonus, uint256 cap);
    event RatesChanged(uint256 base, uint256 kink, uint256 slope1, uint256 slope2);

    struct Risk {
        uint256 ltv;
        uint256 threshold;
        uint256 bonus;
        uint256 cap;
        uint256 total;
    }

    struct Rates {
        uint256 base;
        uint256 kink;
        uint256 slope1;
        uint256 slope2;
    }

    struct Market {
        uint256 supply;
        uint256 borrowed;
        uint256 cash;
        uint256 utilization;
        uint256 supplyAPR;
        uint256 borrowAPR;
        uint256 badDebt;
        uint256 supplyCap;
        uint256 borrowCap;
        bool paused;
    }

    struct Account {
        uint256 supplied;
        uint256 debt;
        uint256 interest;
        uint256 collateralValue;
        uint256 capacity;
        uint256 threshold;
        uint256 available;
        uint256 health;
        uint256 eth;
        uint256 btc;
    }

    address public immutable admin;
    address public immutable weth;
    address public immutable wbtc;
    IERC20 public immutable usdc;
    CairnOracle public immutable oracle;
    bool public paused;
    uint256 public supplyCap = 10_000_000e6;
    uint256 public borrowCap = 8_000_000e6;
    uint256 public cash;
    uint256 public badDebt;
    uint256 public totalLP;
    uint256 public totalShares;
    uint256 public lastAccrual;
    uint256 private borrowed;
    uint256 private remainder;
    Rates private model = Rates(0.02e18, 0.8e18, 0.06e18, 0.6e18);
    mapping(address => Risk) private risks;
    mapping(address => uint256) private lp;
    mapping(address => uint256) public shares;
    mapping(address => uint256) public principal;
    mapping(address => mapping(address => uint256)) public collateral;

    constructor(address stable, address eth, address btc, CairnOracle prices, address manager) {
        if (
            manager == address(0) || IERC20Metadata(stable).decimals() != 6
                || IERC20Metadata(eth).decimals() != 18 || IERC20Metadata(btc).decimals() != 8
        ) {
            revert InvalidConfiguration();
        }
        prices.price(eth);
        prices.price(btc);
        usdc = IERC20(stable);
        weth = eth;
        wbtc = btc;
        oracle = prices;
        admin = manager;
        lastAccrual = block.timestamp;
        risks[eth] = Risk(0.75e18, 0.82e18, 0.05e18, 5_000e18, 0);
        risks[btc] = Risk(0.7e18, 0.78e18, 0.06e18, 200e8, 0);
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert Unauthorized();
        _;
    }
    modifier active() {
        if (paused) revert Paused();
        _;
    }
    modifier settle() {
        _accrue();
        _;
        emit Checkpoint(cash + borrowed, borrowed);
    }

    /// @notice Block new supply, borrowing, liquidation and write-offs without locking repayments or safe exits.
    function setPaused(bool value) external onlyAdmin {
        paused = value;
        emit PauseChanged(value);
    }

    /// @notice Principal flow limits. Accrued interest may take the book above either limit.
    function setCaps(uint128 supplyLimit, uint128 borrowLimit) external onlyAdmin {
        supplyCap = supplyLimit;
        borrowCap = borrowLimit;
        emit CapsChanged(supplyLimit, borrowLimit);
    }

    /// @notice Applies to existing positions immediately. A zero cap disables new deposits.
    function setRisk(address asset, uint64 ltv, uint64 threshold, uint64 bonus, uint128 cap)
        external
        onlyAdmin
    {
        _unit(asset);
        if (ltv >= threshold || bonus > 0.15e18 || threshold * (WAD + bonus) >= WAD * WAD) {
            revert InvalidConfiguration();
        }
        risks[asset] = Risk(ltv, threshold, bonus, cap, risks[asset].total);
        emit RiskChanged(asset, ltv, threshold, bonus, cap);
    }

    /// @notice Checkpoint under the previous curve before applying new rates.
    function setRates(uint64 base, uint64 kink, uint64 slope1, uint64 slope2) external onlyAdmin settle {
        if (kink == 0 || kink >= WAD || uint256(base) + slope1 + slope2 > 2 * WAD) {
            revert InvalidConfiguration();
        }
        model = Rates(base, kink, slope1, slope2);
        emit RatesChanged(base, kink, slope1, slope2);
    }

    /// @notice Piecewise linear APR parameters. Slopes give the full increase over each segment.
    function rates() external view returns (Rates memory) {
        return model;
    }

    /// @notice Collateral parameters including the current total escrowed in native units.
    function risk(address asset) external view returns (Risk memory) {
        _unit(asset);
        return risks[asset];
    }

    /// @notice USD per whole collateral token scaled by 10^6.
    function price(address asset) public view returns (uint256) {
        return oracle.price(asset);
    }

    function _unit(address asset) private view returns (uint256) {
        if (asset == weth) return 1e18;
        if (asset == wbtc) return 1e8;
        revert Unsupported();
    }

    function _utilization(uint256 debt) private view returns (uint256) {
        return debt == 0 ? 0 : Math.mulDiv(debt, WAD, debt + cash);
    }

    function _apr(uint256 utilization) private view returns (uint256) {
        Rates memory r = model;
        if (utilization <= r.kink) return r.base + utilization * r.slope1 / r.kink;
        return r.base + r.slope1 + (utilization - r.kink) * r.slope2 / (WAD - r.kink);
    }

    function _pending() private view returns (uint256) {
        return borrowed * _apr(_utilization(borrowed)) * (block.timestamp - lastAccrual) + remainder;
    }

    function _debt() private view returns (uint256) {
        return borrowed + _pending() / (YEAR * WAD);
    }

    function _accrue() private {
        uint256 amount = _pending();
        uint256 interest = amount / (YEAR * WAD);
        if (interest != 0) emit Accrued(interest);
        borrowed += interest;
        remainder = amount % (YEAR * WAD);
        lastAccrual = block.timestamp;
    }

    /// @notice Project interest through this block without a state-changing call.
    function market() external view returns (Market memory m) {
        m.borrowed = _debt();
        m.cash = cash;
        m.supply = cash + m.borrowed;
        m.utilization = _utilization(m.borrowed);
        m.borrowAPR = _apr(m.utilization);
        m.supplyAPR = m.borrowAPR * m.utilization / WAD;
        m.badDebt = badDebt;
        m.supplyCap = supplyCap;
        m.borrowCap = borrowCap;
        m.paused = paused;
    }

    /// @notice Payoff amount inclusive of interest, rounded up.
    function debtOf(address user) public view returns (uint256) {
        return totalShares == 0 ? 0 : Math.mulDiv(shares[user], _debt(), totalShares, Math.Rounding.Ceil);
    }

    /// @notice LP claim before the available cash constraint.
    function supplied(address user) public view returns (uint256) {
        return totalLP == 0 ? 0 : Math.mulDiv(lp[user], cash + _debt(), totalLP);
    }

    function _value(Account memory p, address asset, uint256 amount) private view {
        if (amount == 0) return;
        uint256 value = Math.mulDiv(amount, price(asset), _unit(asset));
        p.collateralValue += value;
        p.capacity += value * risks[asset].ltv / WAD;
        p.threshold += value * risks[asset].threshold / WAD;
    }

    /// @notice Aggregate risk. Health is max uint for debt-free accounts.
    function account(address user) public view returns (Account memory p) {
        p.supplied = supplied(user);
        p.debt = debtOf(user);
        p.interest = Math.saturatingSub(p.debt, principal[user]);
        p.eth = collateral[user][weth];
        p.btc = collateral[user][wbtc];
        _value(p, weth, p.eth);
        _value(p, wbtc, p.btc);
        p.health = p.debt == 0 ? ALL : Math.mulDiv(p.threshold, WAD, p.debt);
        uint256 book = _debt();
        uint256 room = Math.saturatingSub(borrowCap, book);
        if (!paused) p.available = Math.min(Math.min(cash, room), Math.saturatingSub(p.capacity, p.debt));
        // The last micro-unit of apparent headroom can be consumed by debt-share rounding.
        if (p.available > 0 && totalShares > 0) {
            uint256 minted = _newShares(p.available, book);
            uint256 afterDraw = Math.mulDiv(
                shares[user] + minted, book + p.available, totalShares + minted, Math.Rounding.Ceil
            );
            if (afterDraw > p.capacity) --p.available;
        }
    }

    function _newShares(uint256 amount, uint256 book) private view returns (uint256) {
        return totalShares == 0 ? amount * SCALE : Math.mulDiv(amount, totalShares, book, Math.Rounding.Ceil);
    }

    function _collect(IERC20 token, uint256 amount) private {
        uint256 balance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != balance + amount) revert InexactTransfer();
    }

    /// @notice Supply stablecoins for a nontransferable pro-rata claim on pool assets.
    function supply(uint256 amount) external active nonReentrant settle {
        uint256 assets = cash + borrowed;
        if (amount > Math.saturatingSub(supplyCap, assets)) revert CapExceeded();
        uint256 minted = totalLP == 0 ? amount * SCALE : Math.mulDiv(amount, totalLP, assets);
        if (minted == 0) revert InvalidAmount();
        totalLP += minted;
        lp[msg.sender] += minted;
        cash += amount;
        emit Supply(msg.sender, amount);
        _collect(usdc, amount);
    }

    /// @notice Withdraw exact USDC, or pass max uint to redeem the entire LP claim.
    function withdraw(uint256 amount) external nonReentrant settle {
        uint256 claim = supplied(msg.sender);
        if (amount == ALL) amount = claim;
        if (amount == 0 || amount > claim) revert InvalidAmount();
        if (amount > cash) revert InsufficientLiquidity();
        uint256 burn = amount == claim
            ? lp[msg.sender]
            : Math.mulDiv(amount, totalLP, cash + borrowed, Math.Rounding.Ceil);
        lp[msg.sender] -= burn;
        totalLP -= burn;
        cash -= amount;
        emit Withdraw(msg.sender, amount);
        usdc.safeTransfer(msg.sender, amount);
    }

    /// @notice Add exact collateral. Available even during oracle outages or pause.
    function deposit(address asset, uint256 amount) external nonReentrant {
        _unit(asset);
        if (amount == 0) revert InvalidAmount();
        Risk storage r = risks[asset];
        if (amount > Math.saturatingSub(r.cap, r.total)) revert CapExceeded();
        r.total += amount;
        collateral[msg.sender][asset] += amount;
        emit Deposit(msg.sender, asset, amount);
        _collect(IERC20(asset), amount);
    }

    /// @notice Withdraw collateral only if the resulting position stays within its borrowing limit.
    function redeem(address asset, uint256 amount) external nonReentrant {
        _unit(asset);
        uint256 balance = collateral[msg.sender][asset];
        if (amount == ALL) amount = balance;
        if (amount == 0 || amount > balance) revert InvalidAmount();
        collateral[msg.sender][asset] -= amount;
        risks[asset].total -= amount;
        if (shares[msg.sender] != 0) {
            if (paused) revert Paused();
            price(asset);
            _checkSolvency();
        }
        emit Redeem(msg.sender, asset, amount);
        IERC20(asset).safeTransfer(msg.sender, amount);
    }

    function _checkSolvency() private view {
        Account memory p = account(msg.sender);
        if (p.debt > p.capacity) revert Unsafe();
    }

    /// @notice Draw USDC against the combined borrowing power of both collateral assets.
    function borrow(uint256 amount) external active nonReentrant settle {
        if (amount == 0) revert InvalidAmount();
        if (amount > cash) revert InsufficientLiquidity();
        if (amount + borrowed > borrowCap) revert CapExceeded();
        uint256 minted = _newShares(amount, borrowed);
        totalShares += minted;
        shares[msg.sender] += minted;
        borrowed += amount;
        principal[msg.sender] += amount;
        cash -= amount;
        _checkSolvency();
        emit Borrow(msg.sender, amount);
        usdc.safeTransfer(msg.sender, amount);
    }

    function _reduce(address user, uint256 amount, uint256 due) private returns (uint256 removed) {
        bool full = amount == due;
        uint256 burned = full ? shares[user] : Math.mulDiv(amount, totalShares, borrowed);
        if (burned == 0) revert InvalidAmount();
        removed = full ? Math.mulDiv(burned, borrowed, totalShares) : amount;
        principal[user] = Math.min(principal[user], due - amount);
        totalShares -= burned;
        shares[user] -= burned;
        borrowed -= removed;
        if (totalShares == 0) remainder = 0;
    }

    /// @notice Pay interest first. Transfers at most the payoff amount even for max uint.
    function repay(uint256 amount) external nonReentrant settle {
        uint256 due = debtOf(msg.sender);
        amount = Math.min(amount, due);
        _reduce(msg.sender, amount, due);
        cash += amount;
        emit Repay(msg.sender, amount);
        _collect(usdc, amount);
    }

    /// @notice Quote one collateral leg. Deeply unhealthy or small loans allow full close.
    function previewLiquidation(address user, address asset, uint256 maxRepay)
        public
        view
        active
        returns (uint256 repayAmount, uint256 seize)
    {
        Account memory p = account(user);
        if (p.debt <= p.threshold) revert Healthy();
        uint256 close = p.health <= 0.95e18 || p.debt < 100e6 ? p.debt : p.debt / 2;
        uint256 balance = collateral[user][asset];
        uint256 unit = _unit(asset);
        uint256 quote = price(asset);
        uint256 incentive = WAD + risks[asset].bonus;
        uint256 covered = Math.mulDiv(balance, quote * WAD, unit * incentive, Math.Rounding.Ceil);
        repayAmount = Math.min(Math.min(maxRepay, close), covered);
        seize = Math.min(balance, Math.mulDiv(repayAmount, unit * incentive, quote * WAD));
        if (seize == 0) revert InvalidAmount();
    }

    /// @notice Exchange up to maxRepay USDC for at least minSeize units of one collateral token.
    function liquidate(address user, address asset, uint256 maxRepay, uint256 minSeize)
        external
        nonReentrant
        settle
    {
        (uint256 amount, uint256 seize) = previewLiquidation(user, asset, maxRepay);
        if (seize < minSeize) revert Slippage();
        _reduce(user, amount, debtOf(user));
        cash += amount;
        collateral[user][asset] -= seize;
        risks[asset].total -= seize;
        emit Liquidate(user, asset, msg.sender, amount, seize);
        // No LP can exit between collateral exhaustion and recognition of the realized loss.
        if (shares[user] != 0 && collateral[user][weth] == 0 && collateral[user][wbtc] == 0) {
            uint256 due = debtOf(user);
            uint256 lost = _reduce(user, due, due);
            badDebt += lost;
            emit Loss(user, lost);
        }
        _collect(usdc, amount);
        IERC20(asset).safeTransfer(msg.sender, seize);
    }
}
