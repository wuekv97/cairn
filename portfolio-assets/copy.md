# Cairn portfolio copy

## Short product description

Cairn is a lending application for exploring how collateral, interest and liquidation affect a USDC loan. Deposit test WETH or WBTC, borrow against both assets and see how a price change alters your position. A reproducible local market includes an unhealthy loan that anyone can liquidate.

## Upwork portfolio

### DeFi Lending Protocol | Solidity, Foundry, Chainlink & Web3

An independent Halcyon Labs project covering the lending contracts, wallet application and liquidation monitor. The Solidity pool tracks supplier claims and variable-rate debt, checks collateral prices and settles losses when a liquidation exhausts the last collateral. The React and viem interface simulates transactions and keeps repayment accessible during price outages.

A two-supplier regression test demonstrates why a write-off belongs in the liquidation transaction. Foundry recorded all 43 measured branches across the pool and oracle. A separate Base Sepolia fork test exercised real Chainlink feeds. The demonstration uses local test assets. Public deployment and an independent audit remain pending.

## Halcyon Labs website

### Cairn · Making the cost of a default visible

A lending dashboard can show a healthy supply balance even when part of that balance is a loan nobody can recover. Cairn explores what happens to the next person who tries to withdraw.

The project brings two collateral assets into a shared USDC pool. Borrowers can inspect their credit limit, accrued interest and distance from liquidation. Suppliers can compare the value of their claim with the cash available now. The interface reads contract state and builds the borrowing history from events.

The most consequential design change came from a simple example. Two suppliers contributed 750 USDC each. A price drop left only 1,000 USDC recoverable from a fully drawn pool. Recording the loss later could have allowed the first supplier to leave with 750 and the second with 250. Cairn now recognizes the shortfall during the final seizure. Each supplier's claim becomes 500 USDC immediately.

That example lives in the test suite. Other tests change prices between quote and execution, interrupt oracle updates and check how fractional interest accumulates across many small intervals. Seventeen browser tests exercise the application, including real local transactions, wallet recovery and a separate read-only Aave V3 check on Base.

The demonstration runs on Anvil with test tokens and simulated prices. A historical Base Sepolia fork separately verifies the Chainlink integration. This independent engineering project has no public deployment or external audit.

[Watch the demonstration](demo.mp4) · [Read the engineering case study](case-study.md) · [View the market](overview-1440.png)
