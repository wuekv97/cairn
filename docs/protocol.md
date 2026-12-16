# Cairn protocol design

Single USDC loan book backed by segregated WETH and WBTC collateral. A single immutable pool avoids duplicating idle liquidity across isolated markets and keeps solvency checks atomic. Both collateral types share losses, including losses caused by one broken feed. An isolated pool per asset would reduce contagion. Excluding multi-asset borrowing and looping collateral receipts avoids price-dependent supplier accounting. No proxy administration or rescue hook. The fixed administrator can tighten caps, change bounded risk parameters or rates and pause. This can cause liquidation, so use a multisig with public notice in any extended trial.

## Economic invariants and units

- Cash is accounted USDC, never the balance of a token contract. Transfers sent directly cannot increase share value. Every supported token must be an exact-transfer, non-rebasing ERC20 without hooks or administrative seizure. Collateral balances cover the sum of all internal deposits.
- Aggregate LP NAV equals accounted cash plus outstanding principal and accrued interest. Debt repayment trades receivables for cash. Write-offs remove receivables permanently and lower the exchange rate proportionally. LP claims round down. No protocol fee, reserve or secondary market for LP units.
- Mint LP shares down, burn up. Mint debt shares up, burn down. Use 10^12 shares per micro-USDC initially. Collect the last fractional unit on full repayment, reducing global debt by the floor of that borrower's pro-rata claim. The rounding surplus goes to LPs. This prevents a final tiny borrower being left with shares and zero aggregate debt. The terminal liquidation brings at least one micro-USDC into the pool, so a positive LP share balance always has nonzero aggregate assets.
- On borrow and on collateral withdrawal with debt, the sum of floor(value × LTV) must cover rounded-up debt. Debt-free users never require a feed to exit. Collateral has 18 (WETH) or 8 (WBTC) decimals, all dollar quantities have 6. Risk parameters, health and annual rates use 18 decimal fixed point (1 = 10^18). USDC is assumed to trade at $1.
- Variable-rate debt accrues simple interest between state changes and compounds on checkpoint. Carry sub-micro amounts between checkpoints to limit frequency-dependent truncation. No floating point. The instantaneous supplier APR is utilization times borrower APR. Actual yield depends on utilization, compounding frequency and losses.
- Liquidation requires debt strictly above summed floor(value × threshold). The bonus and threshold must leave room for liquidation. Healthy positions cannot be seized. Keepers specify both a payment cap and minimum acceptable collateral. Exhausting both collateral balances triggers an atomic write-off of any residual debt. Liquidation depends on external actors and is never guaranteed.
- Any invalid, stale or failed required feed blocks risk increases and seizure. Repayment, top-ups, LP withdrawal and debt-free collateral exits remain possible even under emergency pause.

## Reference decisions

[Aave health factors](https://aave.com/help/borrowing/liquidations) motivate separating initial credit limits from liquidation eligibility. The close-factor policy below is specific to Cairn. [OpenZeppelin's vault guidance](https://docs.openzeppelin.com/contracts/5.x/erc4626) informs donation-resistant accounting, without implementing ERC-4626. [Chainlink's feed API](https://docs.chain.link/data-feeds/api-reference) and [sequencer guidance](https://docs.chain.link/data-feeds/l2-sequencer-feeds) inform immutable feed selection, positive answers, per-feed age limits and an optional sequencer recovery delay.

## Bookkeeping and accrual

The pool checkpoints on supply, withdrawal, borrowing, repayment, liquidation and rate changes. Collateral updates use projected debt and leave the USDC book untouched. Each interval uses the previous checkpoint's debt and utilization. In the following equations percentages are proportions. Solidity evaluates them with WAD-scaled integer arithmetic.

```text
U = debt / (cash + debt), or zero for an empty book
APR(U <= kink) = base + slope1 × U / kink
APR(U > kink)  = base + slope1 + slope2 × (U - kink) / (1 - kink)
interest = floor((debt × APR_wad × seconds + remainder) / (31,536,000 × WAD))
```

The division remainder rolls forward until the last debt share is burned. The default 2% base, 80% kink and increases of 6 and 60 percentage points give 8% APR at the kink and 68% at full utilization. At 50% utilization a 1,000 USDC loan accrues 57.50 USDC in one uninterrupted 365-day interval. Frequent checkpoints compound more frequently. The admin can change the curve up to 200% maximum APR. A debt-free position has maximum uint health and zero interest.

Aggregate credit is a book value, including any debt awaiting liquidation. LP shares track that value. Supply shares are issued in proportion to pre-deposit NAV, rounded down, or 10¹² per micro-USDC on the first deposit. Partial exits round the share burn up. Withdrawing the entire floored claim consumes all the owner's shares. A tiny LP balance below one micro-USDC cannot be redeemed alone. Incoming transfers require the exact balance delta. Donations are stranded. The interest model assumes regular operation, not indefinitely compounding unserviced loans.

Debt uses its own share supply. A new draw mints ceil(amount × shares / debt) and increases both the user's principal and pool receivables. Each account owes ceil(user shares × debt / shares). On partial payment, floor(payment × shares / debt) shares burn and the entire payment comes off aggregate debt. On full payment, the pool retires the borrower's floored share of the book. Each account pays interest first. The principal tracker only splits principal from interest for reporting. Independent rounding can move a payoff by a micro-unit. Unpaid fractions and very small payments can benefit other participants. Off-chain views are quotes at a block, with no price or rate reservation.

## Solvency

| Asset | LTV | Liquidation threshold | Bonus | Deposit cap |
| --- | ---: | ---: | ---: | ---: |
| WETH | 75% | 82% | 5% | 5,000 WETH |
| WBTC | 70% | 78% | 6% | 200 WBTC |

Initial limits are 10 million USDC of supply and 8 million USDC of debt. Caps apply when adding assets or borrowing. Accrual can take the book above these limits. Reducing a collateral cap below existing deposits also limits rescue deposits.

For each asset, floor(units × price / token unit) gives micro-dollars. Sum each floored value × LTV for capacity and each floored value × liquidation threshold for threshold dollars. Available credit is nonnegative and capped by cash, remaining borrow cap and headroom. It includes a one-micro-unit correction if rounding debt shares would breach LTV. Subsequent interest may make a previous maximum draw fail. Health equals threshold dollars divided by rounded debt. For 1 WETH at $2,000 and a $1,200 debt, capacity is $1,500, threshold is $1,640 and health is approximately 1.367. Without another asset, the boundary occurs around $1,463.41 per WETH.

## Liquidation

1. Reprice every deposited asset and project interest. Reject at or above 1.0 health.
2. Allow 100% of debt when health is at most 0.95 or debt is below 100 USDC. Otherwise cap the payment at floor(debt / 2).
3. Pick one collateral leg. Let q be its price in micro-dollars, D its token unit, B its balance, and I the WAD-scaled sum of one and the bonus. Payment is the minimum of the keeper's limit, the close cap and ceil(B × q × WAD / (D × I)).
4. Seize the minimum of B and floor(payment × D × I / (q × WAD)). A zero result or seizure below the caller's minimum reverts. The next keeper's call uses the updated balances and can fail if the first restored health.
5. If both collateral legs are empty, remove the remaining floored receivable and emit Loss in the same transaction. Remaining LPs absorb it through NAV. Early exits while an unhealthy account still holds collateral can shift losses to later LPs.

The keeper may pay up to one micro-unit extra to take the final collateral unit. Extreme dust can still be uneconomical, especially if a payment would buy less than a single satoshi. Such quotes revert. A borrower may repay or add collateral, and keepers can retry when price or accrued debt changes. Dust can delay recognition of losses. Liquidation incentives do not guarantee net profit after gas or slippage.

## Oracle and operational limits

The adapter uses the read-only methods of AggregatorV3Interface. It rejects unknown assets, invalid rounds or timestamps, stale data, nonpositive answers, decimals changes and prices below one micro-dollar or above $1 billion after scaling. A configured uptime feed must report zero with a nonzero recovery time more than one hour ago. Feed calls can revert, which blocks exposed operations. An unchanged proxy can switch aggregators. Heartbeats alone cannot prevent stale-but-valid prices, cross-feed time skew, sequencer ordering or a bridge depeg. No USDC/USD feed, WBTC/BTC basis adjustment, fallback source, privileged price override or insurance reserve exists. Any future production system would need independent risk limits for these exposures.
