# Cairn threat model

## Value and trust boundaries

The protected state is the pool's accounted cash, each supplier claim, collateral escrow, debt shares, unclaimed interest, wallet allowances and the integrity of quotes. A valueless test asset and a controlled local feed exercise the code without providing economic security. The security argument below assumes conventional exact-transfer tokens and correctly bound USD feeds. It does not extend to an open mint, a privileged token issuer, rebasing or transfer fees.

```mermaid
flowchart LR
  User[Owner wallet] -->|bounded approval| T[Test ERC-20s]
  User -->|supply, draw, repay or exit| Pool[CairnPool]
  Admin[Fixed manager] -->|parameters and pause| Pool
  Keeper[External liquidator] -->|payment cap and minimum seizure| Pool
  Pool -->|pull or send| T
  Pool -->|value nonzero collateral| O[CairnOracle]
  O -->|read| F[Two USD feeds]
  O -. optional .-> S[Sequencer feed]
  UI[Browser and monitor] -->|views and event logs| RPC[RPC provider]
  RPC --> Pool
```

The owner controls signing. The browser, deployment manifest and RPC can misrepresent destinations or prices. Verify chain, token, spender and transaction data independently. A wallet signature on malicious calldata can authorize loss. Browser-integrated accounts must be dedicated test accounts. The loopback demo grants signing to anyone with access to the unlocked node. Never share that node or reuse its accounts.

## Actors and failure analysis

| Actor or fault | Boundary and mitigation | Remaining exposure |
| --- | --- | --- |
| Borrower at a rounding boundary | Round collateral and capacity down, debt up. Recheck solvency after drawing or removing collateral. Fuzz share accounting. | Displayed maxima can become stale and tiny debt can be uneconomical to clear. |
| Supplier making a donation or early exit | Price shares from internal accounting, validate incoming amounts, cap withdrawals by available cash. Recognize terminal loss during liquidation. | Early exits before liquidation can transfer exposure to remaining suppliers. Direct donations are stranded. |
| Liquidator or block builder | Check actual debt, health, close factor, minimum seizure and latest prices in the transaction. Reentrancy guard around asset flows. | Quotes race with transactions and updates. Liquidation incentives can fall below execution cost. A price gap can wipe out collateral. |
| Feed publisher, sequencer or wrapped-asset issuer | Require a recent positive round, configured decimals, bounded price and a recovery grace period when uptime is configured. No fallback to cached prices. | A valid but incorrect answer, peg deviation or correlated outage can affect the entire pool. Local feeds trust the demo operator. |
| Administrator | A fixed address can set rates, risk, caps and pause. Bounds and events expose changes. There is no proxy or asset sweep. | Immediate changes can make positions unsafe or prevent top-ups. Lost keys can strand a paused market. No timelock or multi-party governance is provided. |
| Compromised application origin | Public manifests, chain and asset binding checks, allowance previews, simulated calldata and receipt checks. | Hosting, dependencies, extensions and device integrity remain trusted. Simulations cannot guarantee ordering. |

## Incident response

1. Confirm the network and affected contracts through independently trusted endpoints. Save block numbers, receipts and decoded events. Keep credentials and user details private.
2. On credible price or solvency failure the authorized manager should pause risk creation. Confirm the event and pause flag on the canonical chain. Suspend new deposits of liquidity in the interface and alert operators through approved channels.
3. Preserve repayment, available LP withdrawals, collateral additions within caps and debt-free redemptions. Interest continues. A pause also prevents liquidation, so map the impact of its duration.
4. Reconcile cash against token balances, summed liabilities, oracle ages, sequencer recovery and outstanding deficits. Assess liquidity and keeper availability. Reopen only after documented review. Incorrect immutable wiring requires an orderly exit and redeployment.

The [findings register](contracts-findings.md) records severity and regression evidence. See [the operational runbook](deploy.md) and [the economic specification](protocol.md) for precise preconditions.
