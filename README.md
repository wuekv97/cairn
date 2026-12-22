<p align="center">
  <a href="https://cairnmarkets.com/"><img src="portfolio-assets/cover.png" alt="Cairn, a collateralized USDC lending app with a pixel-art alpine landscape and a market dashboard" width="100%"></a>
</p>

<h1 align="center">Cairn</h1>

<p align="center">
  Collateralized USDC lending with a Solidity pool, a price oracle adapter and a React app.<br>
  Borrow against WETH and WBTC together, and see your health factor before you sign.
</p>

<p align="center">
  <a href="https://cairnmarkets.com/"><b>Website</b></a> ·
  <a href="https://cairnmarkets.com/#/overview"><b>Live testnet app</b></a> ·
  <a href="portfolio-assets/case-study.md"><b>Case study</b></a> ·
  <a href="portfolio-assets/demo.mp4"><b>Demo video</b></a>
</p>

<p align="center">
  <a href="https://github.com/wuekv97/cairn/actions/workflows/ci.yml"><img src="https://github.com/wuekv97/cairn/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/Solidity-0.8.30-073b34?logo=solidity" alt="Solidity 0.8.30">
  <img src="https://img.shields.io/badge/Foundry-1.7.1-073b34" alt="Foundry 1.7.1">
  <img src="https://img.shields.io/badge/React-19-073b34?logo=react" alt="React 19">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ff7a29" alt="MIT license"></a>
</p>

![Depositing WETH, borrowing USDC and repaying the loan in Cairn](portfolio-assets/demo.gif)

> [!NOTE]
> Cairn is an engineering project for test assets. Its tokens have no monetary value and the contracts have not had a professional audit.

## Highlights

- **One credit limit for two assets.** WETH and WBTC back a single USDC loan. The app shows the effect of each draw on account health.
- **Losses settle in the liquidation itself.** When a liquidator takes the last collateral, the pool writes off the remaining debt in the same transaction. Suppliers share the loss in proportion to their claims, whoever withdraws first. The [case study](portfolio-assets/case-study.md) walks through the bug this fixed.
- **Repayment works during a price outage.** A stale or invalid price blocks new borrowing and liquidation. Borrowers can still repay and add collateral.
- **Integer math from contract to form.** Debt rounds up, collateral rounds down, and interest too small to book carries over to the next checkpoint.
- **Read-only Aave V3 lookup.** Enter a public address to see its collateral, debt and liquidation risk on Base mainnet. No wallet needed.

## Screens

| Market overview | Portfolio |
| --- | --- |
| ![Borrowing history, pool utilization and collateral terms](portfolio-assets/overview-1440.png) | ![Loan balance, health factor and collateral](portfolio-assets/portfolio-1440.png) |
| **Markets** | **Protocol** |
| ![WETH and WBTC market terms](portfolio-assets/markets-1440.png) | ![Deployed addresses, risk settings and recent transactions](portfolio-assets/protocol-1440.png) |

<p align="center">
  <img src="portfolio-assets/landing-390.png" alt="Cairn landing page on a phone" width="30%">
  <img src="portfolio-assets/overview-390.png" alt="Market overview on a phone" width="30%">
  <img src="portfolio-assets/portfolio-390.png" alt="Portfolio on a phone" width="30%">
</p>

The screenshots show a seeded local chain with simulated prices.

## How it works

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

| Part | What it does |
| --- | --- |
| [CairnPool](contracts/src/CairnPool.sol) | Tracks cash, supplier shares, debt shares, collateral and accrued interest. A utilization curve sets the rates. |
| [CairnOracle](contracts/src/CairnOracle.sol) | Checks each price's round, age and precision. Can enforce a recovery delay after an L2 outage. |
| [React client](src/main.tsx) | Reads each market update at one block through viem, simulates transactions and handles approvals. |
| [Keeper monitor](scripts/keeper.ts) | Lists positions that can be liquidated. Read-only, holds no key. |

**Stack:** Solidity, Foundry, OpenZeppelin, TypeScript, React, viem, Vite, Playwright, GitHub Actions.

## Run it locally

You need macOS or Linux with Node 22.14 or later, npm 10, Bash and curl. The setup needs no API key, wallet extension or global Foundry install.

```bash
npm ci
npm run local
```

Open [127.0.0.1:5173](http://127.0.0.1:5173), choose **Launch app**, then **Connect wallet** and **Use local wallet**. Try this:

1. Deposit 0.25 WETH.
2. Open Portfolio, borrow 100 USDC and compare the health factor.
3. Repay with **Max** to clear the loan.

Ctrl+C removes the local chain. [Local setup](docs/local.md) covers ports and a longer walkthrough.

## Tests

| Check | Result |
| --- | --- |
| Foundry | 31 tests, including fuzz and stateful suites. The stateful run makes 8,192 calls. |
| Branch coverage | 35/35 in the pool, 8/8 in the oracle |
| Browser | 17 Playwright tests, including real transactions on a local chain and axe accessibility checks |
| Fork | A pinned Base Sepolia fork runs the pool against real Chainlink feeds |
| Security tooling | Slither, Gitleaks and `npm audit` run in [CI](.github/workflows/ci.yml) |

```bash
npm run lint
npm run build
npm run contracts
npx playwright install chromium
npm run local -- --test
```

[Test methodology and gas figures](docs/contracts-tests.md) · [Review findings](docs/contracts-findings.md)

## Known limits

- The administrator can change risk settings immediately. There is no timelock.
- Suppliers can lose money if a price feed fails, USDC loses its peg or nobody liquidates in time. The pool has no reserve fund.
- The live app runs on Fieldnet, a test network with a single operator who also relays the prices.

The [threat model](docs/threat-model.md) covers these in detail.

## Documentation

| Protocol | App | Operations |
| --- | --- | --- |
| [Financial model](docs/protocol.md) | [Live testnet app](docs/live.md) | [Deploy to Base Sepolia](docs/deploy.md) |
| [Threat model](docs/threat-model.md) | [Offline preview build](docs/hosted.md) | [Security policy](SECURITY.md) |
| [Contract tests](docs/contracts-tests.md) | [Aave V3 lookup](docs/aave.md) | [Contributing](CONTRIBUTING.md) |
| [Architecture graphic](portfolio-assets/architecture.png) | [Design notes](docs/design.md) | [Changelog](CHANGELOG.md) |

## License

[MIT](LICENSE). Keep the [third-party notices](docs/licensing.md) when you redistribute the app.
