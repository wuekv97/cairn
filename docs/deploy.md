# Deployment and recovery

## Deployment profiles

| Profile | Network | Assets | Prices | Uptime |
| --- | --- | --- | --- | --- |
| Local | Anvil 31337 | Three open-mint fixtures | Two operator-controlled DemoFeed contracts | Disabled |
| Testnet | Base Sepolia 84532 | Three open-mint fixtures | External ETH/USD and BTC/USD proxies | Optional verified proxy |

These are demonstrations. Test USDC, WETH and WBTC share symbols with real tokens but have no backing and unrestricted minting. Do not pair them with valuable assets or grant approvals on another network. The script recognizes only the two profiles above. No Base Sepolia deployment or explorer verification is asserted here.

## Local

[Start the disposable deployment](local.md). The seeder writes the dashboard manifest at `public/deployment.json`, with addresses from receipts, chain ID, event starting block, mock flags, admin and demonstration accounts. It separately records ABI-encoded constructor parameters under `.local/verify-<chainId>.json`. Keep release manifests and receipts with the exact source commit outside the public directory until reviewed.

## Base Sepolia

Check the [Chainlink feed directory](https://docs.chain.link/data-feeds/price-feeds/addresses?network=base) and [Base Sepolia feed metadata](https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-base-1.json) before deploying. The pinned fork at block 72287887 exercised ETH/USD at `0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1` and BTC/USD at `0x0FB99723Aee6f420beAD13e6bBB79b7E6F034298`. Both listed 1,200-second heartbeats. The example age limit gives each another 300 seconds for publication. Testnet feeds can be delayed or retired. The script checks network, balance, pair descriptions, positive answers and freshness. A matching description alone cannot authenticate a feed.

[Chainlink's sequencer list](https://docs.chain.link/data-feeds/l2-sequencer-feeds) listed a Base mainnet source without a Base Sepolia counterpart when reviewed. The empty SEQUENCER_FEED therefore disables the check for this testnet. Never substitute a different network's address. If an authoritative uptime feed becomes available, supply its verified address before deployment. The adapter then enforces a one-hour grace period. A bad immutable configuration requires redeployment.

Stop local services first. Use a separate clean checkout with symlinks and run the following after reviewing the non-secret values in .env.example. Node's environment file option preserves values injected by the operator.

```bash
npm ci
npm run contracts
# Inject authorized TESTNET_DEPLOYER_KEY and BASE_SEPOLIA_RPC through your secret manager.
# Use an isolated test-only signer with enough test ETH and no real assets.
node --env-file=.env.example --import tsx scripts/deploy.ts --base-sepolia
```

The deployer becomes the immutable risk administrator. It can change caps, rates, risk and pause settings. It cannot transfer ownership or seize deposited tokens. The script waits for two confirmations per deployment. It does not seed testnet users, prices or market activity. Mint fixtures from the portfolio faucet, supply USDC and deposit collateral to exercise the market. Empty liquidity can prevent borrowing.

Verification transmits sources to a public explorer. Only perform it after authorization for public disclosure. With ETHERSCAN_API_KEY injected, run the following from the same commit and working directory. The script executes `forge verify-contract` for all three tokens, the adapter and the pool with matching compiler settings and the recorded constructor arguments.

```bash
node scripts/verify.mjs
```

For the static application, use an HTTPS endpoint safe to expose in browser code. Review the manifest or compare it against independent RPC reads before serving. Keep browser URLs separate from any credential-bearing server RPC.

```bash
VITE_BASE_RPC=https://sepolia.base.org npm run build
node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
```

The deployment package is `dist/`. Serve only this directory, over HTTPS at the origin root, following release approval. Restrict allowed RPC origins and use no-cache for index.html and deployment.json. Fingerprinted static assets may be cached long-term. Confirm chain ID, bytecode, admin, both sources, price freshness and a successful dashboard read. Use the same manifest with `npm run keeper` to check borrowers.

## Operations

- Monitor RPC health, elapsed feed time versus each maximum, available liquidity, health below one and emitted Loss, PauseChanged, CapsChanged, RiskChanged and RatesChanged events. The reference monitor scans Borrow events in 2,000-block pages and quotes at a pinned block. It is a read-only one-shot tool. Liquidation still requires an externally funded transaction, a fresh simulation, a repayment limit and a minimum seizure. Long-running deployments should index canonical blocks and handle reorgs.
- On a failed deployment, inspect the signer nonce, receipts, pending transactions and chain before retrying. The multi-contract sequence is non-atomic. A rerun creates new addresses. Never assume a timeout means a transaction failed. Retain the previous manifest and stop using incomplete deployments.
- On a pricing incident have the verified administrator call `setPaused(true)`. Stop presenting new exposure as available and compare feeds through independent nodes. Borrowers can add collateral within caps, repay and redeem after paying off debt. LPs can withdraw available liquidity. Interest continues. Unpause only after validating feeds, grace period, admin settings and solvency.
- To roll back the web app, restore its reviewed bundle and matching manifest together. Immutable contracts cannot be rolled back. For an incompatible deployment pause, arrange orderly exits and deploy a fresh book. No privileged migration or direct balance recovery exists. A lost admin signer can permanently prevent changes or unpausing.
