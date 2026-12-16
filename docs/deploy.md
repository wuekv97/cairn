# Deployment and recovery

## Deployment profiles

| Profile | Network | Assets | Prices | Uptime |
| --- | --- | --- | --- | --- |
| Local | Anvil 31337 | Three open-mint fixtures | Two operator-controlled DemoFeed contracts | Disabled |
| Testnet | Base Sepolia 84532 | Three open-mint fixtures | External ETH/USD and BTC/USD proxies | Optional verified proxy |

These are demonstrations. Test USDC, WETH and WBTC share symbols with real tokens but have no backing and unrestricted minting. Do not pair them with valuable assets or grant approvals on another network. The commands in this guide target these two chains. No Base Sepolia deployment or explorer verification is asserted here.

## Local

[Start the disposable deployment](local.md). The seeder writes the dashboard manifest at `public/deployment.json`, with addresses from receipts, chain ID, event starting block, mock flags, admin and demonstration accounts. It separately records ABI-encoded constructor parameters under `.local/verify-<chainId>.json`. Keep release manifests and receipts with the exact source commit outside the public directory until reviewed.

## Base Sepolia

Check the [Chainlink feed directory](https://docs.chain.link/data-feeds/price-feeds/addresses?network=base) and [Base Sepolia feed metadata](https://reference-data-directory.vercel.app/feeds-ethereum-testnet-sepolia-base-1.json) before deploying. The pinned fork at block 72287887 exercised ETH/USD at `0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1` and BTC/USD at `0x0FB99723Aee6f420beAD13e6bBB79b7E6F034298`. Both listed 1,200-second heartbeats. The example age limit gives each another 300 seconds for publication. Testnet feeds can be delayed or retired. The script checks network, balance, pair descriptions, positive answers and freshness. A matching description alone cannot authenticate a feed.

[Chainlink's sequencer list](https://docs.chain.link/data-feeds/l2-sequencer-feeds) listed a Base mainnet source without a Base Sepolia counterpart when reviewed. The empty SEQUENCER_FEED therefore disables the check for this testnet. Never substitute a different network's address. If an authoritative uptime feed becomes available, supply its verified address before deployment. The adapter then enforces a one-hour grace period. A bad immutable configuration requires redeployment.

### Check the network and feeds

Use a separate checkout with symlinks so a local seed cannot overwrite the release manifest. Review the non-secret settings in `.env.example`. The [Base network guide](https://docs.base.org/get-started/connect-to-base) lists chain 84532 and the public testnet RPC. That endpoint is rate limited. Set `BASE_SEPOLIA_RPC` privately to use a different HTTPS endpoint. Values already injected into the environment take precedence over the example file.

```bash
npm ci
node --test tests/deploy.node.mjs
node --env-file=.env.example --import tsx scripts/deploy.ts --base-sepolia --preflight
```

The tests use a loopback mock. The preflight contacts the configured RPC, reads the chain ID and pins the feed checks to a single block. It checks pair descriptions, decimals, answer bounds, timestamps and any configured sequencer grace period. It exits before client signing, artifact reads or manifest writes and never opens a key file. A successful preflight says nothing about the deployer's funding.

### Deploy after authorization

Build and test the contracts with `npm run contracts` before making any credentials available. Use an isolated test-only signer with enough test ETH and no real assets. Have your secret manager expose exactly one of these sources to the deployment process.

- `TESTNET_DEPLOYER_KEY_FILE` points outside the repository to a regular file owned by the invoking user, mode `0400` or `0600`. Store a single 64-digit hexadecimal key with an optional `0x` prefix and one optional terminal newline. The loader rejects symlinks and extra hard links.
- `TESTNET_DEPLOYER_KEY` accepts a directly injected key for existing operators.

Keep both variables out of build environments, shell history, source files and the public directory. The following command without `--preflight` sends five contract deployments after checking the RPC, feeds and signer balance.

```bash
node --env-file=.env.example --import tsx scripts/deploy.ts --base-sepolia
```

The deployer becomes the immutable risk administrator. It can change caps, rates, risk and pause settings. It cannot transfer ownership or seize deposited tokens. The script waits for two confirmations per deployment. It does not seed testnet users, prices or market activity. Mint fixtures from the portfolio faucet, supply USDC and deposit collateral to exercise the market. Empty liquidity can prevent borrowing.

### Verify the release

Remove signer access before these steps. With the same local forge build and the reviewed feed configuration, run a read-only check. Optionally pass a manifest path after the script name. The default is `public/deployment.json`.

```bash
node --env-file=.env.example --import tsx scripts/check-deployment.ts
```

The checker verifies the manifest network, asset flags and addresses. It compares all five deployed runtimes with the local compiled bytecode, requires repeated immutable slots to agree, then checks the admin, pool bindings, token metadata, sequencer, source addresses, maximum ages, prices and market arithmetic at a common block. Compare the administrator and contract addresses against the authorized deployment receipts independently. The checker trusts the supplied RPC and reviewed source addresses.

Separate explorer verification transmits sources to a public explorer. Only perform it after authorization for public disclosure. With ETHERSCAN_API_KEY injected, run the following from the same commit and working directory. The script executes `forge verify-contract` for all three tokens, the adapter and the pool with matching compiler settings and the recorded constructor arguments.

```bash
node scripts/verify.mjs
```

### Build the live application

Choose an HTTPS endpoint safe to expose in browser code or set `VITE_BASE_RPC=/rpc` for a configured same-origin read proxy. Keep browser URLs separate from any credential-bearing server RPC. To select a manifest outside the checkout, set `CAIRN_DEPLOYMENT_FILE` to the verified path when building.

```bash
VITE_LIVE_TESTNET=true VITE_BASE_RPC=https://sepolia.base.org npm run build
node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
```

The deployment package is `dist/`. Serve only this directory, over HTTPS at the origin root, following release approval. Restrict allowed RPC origins and use no-cache for index.html and deployment.json. Fingerprinted static assets may be cached long-term. Confirm chain ID, bytecode, admin, both sources, price freshness and a successful dashboard read. Use the same manifest with `npm run keeper` to check borrowers.

## Operations

- Monitor RPC health, elapsed feed time versus each maximum, available liquidity, health below one and emitted Loss, PauseChanged, CapsChanged, RiskChanged and RatesChanged events. The reference monitor scans Borrow events in 2,000-block pages and quotes at a pinned block. It is a read-only one-shot tool. Liquidation still requires an externally funded transaction, a fresh simulation, a repayment limit and a minimum seizure. Long-running deployments should index canonical blocks and handle reorgs.
- On a failed deployment, inspect the signer nonce, receipts, pending transactions and chain before retrying. The multi-contract sequence is non-atomic. A rerun creates new addresses. Never assume a timeout means a transaction failed. Retain the previous manifest and stop using incomplete deployments.
- On a pricing incident have the verified administrator call `setPaused(true)`. Stop presenting new exposure as available and compare feeds through independent nodes. Borrowers can add collateral within caps, repay and redeem after paying off debt. LPs can withdraw available liquidity. Interest continues. Unpause only after validating feeds, grace period, admin settings and solvency.
- To roll back the web app, restore its reviewed bundle and matching manifest together. Immutable contracts cannot be rolled back. For an incompatible deployment pause, arrange orderly exits and deploy a fresh book. No privileged migration or direct balance recovery exists. A lost admin signer can permanently prevent changes or unpausing.
