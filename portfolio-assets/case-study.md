# Cairn · Who absorbs the last $500 of a loan?

Two suppliers each lend 750 USDC. A borrower draws the entire 1,500 USDC against one WETH. The price falls, and a liquidator pays 1,000 USDC for all the collateral. The pool now has 1,000 USDC in cash and no way to recover the remaining 500.

How much should the first supplier be able to withdraw?

Cairn answers that question in the same transaction that transfers the last unit of collateral. Each supplier can claim 500 USDC. The order in which they leave makes no difference to this realized loss.

[Watch the local demonstration](demo.mp4) · [Run the same market](../docs/local.md) · [Inspect the regression test](../contracts/test/Liquidation.t.sol)

![Cairn's local lending dashboard with borrowing history, pool utilization and collateral terms](overview-1440.png)

*The dashboard reads a seeded Anvil deployment. All balances, rates and history shown here belong to a demonstration with freely minted test assets and simulated prices.*

## One market and two kinds of exposure

Cairn is an independent Halcyon Labs engineering project. It combines a Solidity lending pool, a price adapter, a read-only liquidation monitor and a React application. Suppliers contribute USDC. Borrowers combine WETH and WBTC collateral to secure a single loan balance.

A shared pool lets both collateral markets draw on the same cash. It also exposes every supplier to a failure in either market. A design with isolated pools would contain that risk at the cost of splitting liquidity. Cairn makes the shared exposure visible through one utilization rate, one supply balance and an explicit record of realized losses.

![The path from wallet approval and collateral custody through pricing, borrowing and settlement](architecture.png)

The pool tracks cash internally. Sending an unsolicited token transfer to the contract cannot inflate the value of a supplier's shares. When a supplier deposits, the pool checks the exact amount received and issues a proportional claim on cash plus outstanding debt. Those claims are nontransferable. A supplier's claim can exceed the cash currently available to withdraw.

Borrowers hold a separate set of debt shares. A draw increases the debt balance and mints shares. Interest increases the balance without minting more shares. This lets the pool calculate what a borrower owes without updating every account when time passes.

## Closing the gap between seizure and loss

The original design exposed a separate transaction for recognizing unpaid debt after collateral ran out. In the example above, a window opened between the liquidation and the write-off. The pool still valued the loan at 500 USDC despite having no collateral left to collect.

| State in the regression scenario | Cash | Debt on the books | First supplier's claim | Second supplier's claim |
| --- | --- | --- | --- | --- |
| Immediately after borrowing | 0 | 1,500 | 750 | 750 |
| Original design before the separate write-off | 1,000 | 500 | 750 | 750 |
| Revised design after liquidation | 1,000 | 0 | 500 | 500 |

With the original sequencing, one supplier could have taken 750 USDC, leaving the other with only 250 once the loss was recorded. The revised pool retires the unbacked receivable as soon as both collateral balances reach zero. It records the loss and completes the token transfers atomically. If either transfer fails, the whole transaction reverts.

![The oracle, account valuation, liquidation quote, seizure and immediate loss recognition in CairnPool](contracts.png)

The [liquidation tests](../contracts/test/Liquidation.t.sol) check the two equal claims and then withdraw the first one to verify what remains for the second. A separate case exhausts WETH while WBTC still backs the loan. The pool must keep that receivable until the second asset is gone.

The fix has a precise limit. It closes the window **after collateral exhaustion**. A supplier can still withdraw available cash before a keeper acts on an unhealthy position. No reserve insures the remaining suppliers against that exposure.

## Making a quoted maximum executable

WETH, WBTC and USDC use 18, 8 and 6 decimal places respectively. Cairn converts prices to millionths of a dollar, rounds collateral value down and rounds debt up. These choices favor solvency but create a subtle interface problem.

After interest accrues, a new draw may require a fraction of a debt share. Rounding the share issuance up can push the payoff amount one millionth of a USDC above the displayed borrowing limit. Even with unchanged prices, a borrower choosing the maximum could see a revert.

The account view now projects the new share count and recomputes the borrower's payoff. If the rounded result breaches the credit limit, the view trims one micro-unit from the quote. The [maximum-draw regression](../contracts/test/Pool.t.sol) checks both the rejected amount and the successful corrected draw. A later block can still change interest or prices, so the application also simulates the transaction before requesting a signature.

The same precision concern applies over time. Each interest checkpoint carries forward the remainder from integer division. In one test, weekly interest is always below one micro-USDC. Across twelve weeks the pool records two micro-USDC of interest that repeated truncation would otherwise discard.

## Keeping repayment available during a price outage

A borrower with one WETH valued at $2,000 can draw up to $1,500 under the initial settings. Liquidation becomes possible when debt exceeds $1,640 at that price. The distinction gives the borrower room between the initial borrowing limit and forced liquidation.

The adapter checks the price, round, update time and feed precision. A missing required price blocks new borrowing, collateral withdrawal with debt and liquidation. The application marks the affected valuation unavailable. A borrower can still repay, add collateral within the cap and withdraw collateral once debt reaches zero.

![Portfolio view showing principal and interest exposure, health factor and available credit](portfolio-1440.png)

Anyone can submit a liquidation transaction. The keeper monitor scans borrowing events and calculates a quote at one block. The caller chooses a maximum repayment and minimum acceptable seizure. Execution rechecks the account, so a competing liquidation that restores health invalidates the second attempt. No background service guarantees execution or profit.

## Evidence and limits

| Question | Observed result |
| --- | --- |
| Does the book balance across sequences of actions? | The stateful Foundry suite made 8,192 handler calls across 128 sequences with zero unexpected reverts. It checked custody, debt, claims and rounding bounds after each call. |
| Which branches ran? | Foundry recorded 35 of 35 pool branches and 8 of 8 oracle branches. The 31 local tests included two fuzz properties with 512 cases each. |
| Can real feed proxies drive a loan? | A read-only fork of Base Sepolia at block 72,287,887 exercised both Chainlink proxies, a mixed-collateral draw, repayment and withdrawal using locally deployed test tokens. |
| What did settlement cost locally? | The successful partial liquidation in the competing-keeper test used 173,348 gas. In a separate controlled comparison, checkpointing after one day added 26,551 gas over an immediate checkpoint. |
| What did the browser tests verify? | Seventeen Playwright tests passed, including transactions against Anvil, price failure, a rejected wallet network switch, keyboard interactions, a read-only Aave V3 lookup and market layouts from 390 to 1,920 pixels wide. The landscape grid was checked from 320 to 2,560 pixels at two display densities. |

The [benchmark notes](../docs/contracts-tests.md) include commands and measurement conditions. The [findings register](../docs/contracts-findings.md) tracks remediations and remaining risks. The [financial model](../docs/protocol.md) explains the close factor, rounding rules and utilization curve.

Cairn runs on [Fieldnet](../docs/live.md), a test network with a single operator, and has been exercised locally and on a historical Base Sepolia fork. A Base Sepolia deployment remains pending. The model assumes a dollar peg, conventional token transfers and reliable external prices. An administrator can change risk settings immediately. The contracts have undergone internal review and automated analysis only. They are intended for test assets and have no independent professional audit.
