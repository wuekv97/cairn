# Cairn

A single USDC liquidity pool with overcollateralized loans against WETH and WBTC. A borrower can combine both assets, see the effect of a draw on health and repay through a price outage. Suppliers share interest and any realized loss.

![Cairn showing the borrowing history, pool utilization and collateral terms of a seeded Anvil market](portfolio-assets/overview-1440.png)

[Product page](portfolio-assets/landing-1440.png) · [Mobile market](portfolio-assets/overview-390.png) · [Local recording](portfolio-assets/demo.mp4) · [Financial model](docs/protocol.md) · [Test evidence](docs/contracts-tests.md) · [Threat model](docs/threat-model.md)

**Review build for test assets only.** This screenshot shows transactions on a disposable Anvil chain with deliberately simulated prices. All three tokens are freely mintable. The contracts have not undergone a professional audit.

## Live test markets

The [live testnet app](docs/live.md) reads the deployed market, prices, balances and pool activity while disconnected. Choose **Connect wallet** to use an injected test wallet. Open **Portfolio** to check gas, mint test tokens and supply USDC. Deposit WETH or WBTC, then borrow against it. Your wallet confirms each transaction, including any token approval. The dashboard refreshes after receipts and checks for new data every five seconds while visible.

Fieldnet Testnet is an operator-run network with test gas and operator-relayed Coinbase Exchange prices. A separate [Base Sepolia deployment workflow](docs/deploy.md) uses Chainlink feeds. All lending balances and tokens in both profiles are for testing.

## Optional offline market preview

Run `npm ci` and `VITE_WALLET_READONLY=true npm run build` to produce the [hosted wallet preview](docs/hosted.md). Serve `dist` at the site root. The landing calculator and four dashboard pages use a captured Anvil market. **Connect wallet** lets you select an injected provider to view your real address, network and native balance. **Preview without wallet** opens the same sample portfolio and order forms. All amounts in the market and order previews belong to the sample. This build cannot request signatures or send transactions.

## Check a position on Base

The [read-only Aave V3 view](docs/aave.md) works independently of the Cairn test pool. Enter a public address at `/#/aave` to see collateral, debt and liquidation risk at one Base mainnet block. Only an explicit check sends the address to the displayed RPC provider. The view requires no wallet connection or transaction.

For the standalone Aave page only, run `npm ci` and `VITE_READ_ONLY=true npm run build`. The output excludes the deployment manifest. A normal local demo also links to the check from the landing page and Portfolio.

## Run a market

Use macOS or Linux with Node 22.23.2, npm 10, Git symlinks, Bash and curl. The first run downloads npm dependencies and the pinned Solidity compiler. No browser extension, API key or global Foundry installation is required.

```bash
npm ci
npm run local
```

Open [Cairn](http://127.0.0.1:5173) to compare supply and borrowing rates. The calculator estimates interest over 30 days, 90 days or a year. Choose **Launch app** or [go straight to the market](http://127.0.0.1:5173/#/overview). Choose **Connect wallet** and **Use local wallet**. Deposit 0.25 WETH, open Portfolio and borrow 100 USDC. Compare the health factor before and after the draw. Repay 50, then use Max to clear the balance. Markets includes an eligible WBTC borrower for testing a liquidation. Ctrl+C discards the stack. See [local setup](docs/local.md) for ports and a longer walkthrough.

## How a position works

```mermaid
flowchart LR
  LP[Supplier] -->|USDC| Pool[CairnPool]
  Borrower -->|WETH or WBTC| Pool
  Pool -->|USDC loan| Borrower
  Pool -->|market and account checks| Oracle[CairnOracle]
  Oracle --> Feeds[USD prices and optional uptime]
  Keeper[External keeper] -->|USDC payment| Pool
  Pool -->|seized collateral| Keeper
```

- [CairnPool](contracts/src/CairnPool.sol) accounts for cash, nontransferable LP claims, debt shares, interest carried between checkpoints and collateral. Supply is limited by the cap. Withdrawals require cash. A utilization curve sets variable APRs.
- [CairnOracle](contracts/src/CairnOracle.sol) checks price rounds, age and precision. The adapter can enforce an L2 recovery delay. Both local feeds are synthetic. A historical Base Sepolia fork exercised live feed proxy code without a broadcast.
- The [React client](src/main.tsx) queries a specific block using viem. Quotes use integer units. The wallet flow simulates transactions, obtains approvals where needed and refreshes after receipts. The display rounds down for presentation. Check the exact amount in the form.
- A [read-only keeper](scripts/keeper.ts) reports eligible positions. A funded actor must execute the transaction. The contract checks the close factor and minimum collateral before settlement. Exhaustion of the last collateral leg books remaining losses atomically.

## Verify the build

Use a second terminal for the first group while the disposable market is running. The tests revert snapshots, so avoid concurrent manual transactions.

```bash
npm run keeper
npx tsx scripts/benchmark.ts
npx playwright install chromium
npm run test:ui
```

Run the following checks separately from interactive use.

```bash
npm run lint
npm run build
npm run contracts
node --test tests/keeper.node.mjs
(cd contracts && ../node_modules/.bin/forge coverage --report lcov)
node scripts/coverage.mjs
```

Local validation passed 31 Foundry tests, 17 browser tests, two keeper regressions and a separate pinned fork test. Forge measured 35/35 pool and 8/8 adapter branches. The stateful campaign made 8,192 calls. In a local gas report the successful partial liquidation used 173,348 gas. These figures describe specific test conditions. See [coverage and gas methodology](docs/contracts-tests.md) and [static review](docs/contracts-findings.md).

## Boundaries and deployment

The fixed manager can change risk, rates and caps immediately or pause new exposure. A bad price, a wrapper or stablecoin depeg, or a gap before liquidators act can harm suppliers. A pause does not stop accrual. There is no reserve fund, guaranteed keeper, proxy upgrade or administrator migration. Study [incident response](docs/threat-model.md) and [open risks](docs/contracts-findings.md).

The only remote deployment profile is Base Sepolia. It uses test tokens with separately configured external feeds. Follow [deployment and rollback](docs/deploy.md) for credentials, freshness and verification. Never expose a private RPC in a VITE variable. A static build without a public manifest is intentionally unconfigured.

## Project guide

[UI design and capture](docs/design.md) · [Architecture graphic](portfolio-assets/architecture.png) · [Liquidation graphic](portfolio-assets/contracts.png) · [Case study](portfolio-assets/case-study.md) · [Portfolio copy](portfolio-assets/copy.md) · [CI](.github/workflows/ci.yml) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changes](CHANGELOG.md)

MIT for original code. Preserve [third-party notices](docs/licensing.md) with distributions. See [LICENSE](LICENSE).
