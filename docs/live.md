# Live markets

Cairn reads market activity directly from a deployed test pool. The home calculator and dashboard share the pool’s rates. The public build accepts a reviewed onchain deployment and has no unlocked wallet option. A failed manifest check stops the market from opening. The optional [Aave V3 view](aave.md) remains independent and requires a manually submitted Base address.

## Build profiles

Choose one command after installing dependencies with `npm ci`. Set `CAIRN_DEPLOYMENT_FILE` to an independently reviewed manifest path or place the manifest at `public/deployment.json`. Leave `VITE_WALLET_READONLY` and `VITE_READ_ONLY` unset.

For a Fieldnet Testnet deployment, the browser uses the same-origin RPC proxy.

```bash
VITE_LIVE_TESTNET=true VITE_FIELDNET=true VITE_BASE_RPC=/rpc npm run build
```

For Base Sepolia, follow the [deployment and verification guide](deploy.md) first.

```bash
VITE_LIVE_TESTNET=true VITE_BASE_RPC=https://sepolia.base.org npm run build
```

The public bundle includes a whitelist of static assets and the normalized deployment manifest. The app compares the downloaded fields with the ones pinned at build time, verifies the RPC chain ID and checks onchain pool bindings, administrator and feed addresses. A different deployment requires a new build. Serve `dist/` over HTTPS with revalidation for both HTML and `deployment.json`. Keep signing credentials outside the build environment.

## Networks and wallet flow

| Property | Fieldnet Testnet | Base Sepolia |
| --- | --- | --- |
| Chain ID | 827449 | 84532 |
| Gas | TETH, 18 decimals | Test ETH, 18 decimals |
| Wallet endpoint | `https://relayloom.app/rpc` | Wallet’s configured Base Sepolia RPC |
| Prices | Operator-relayed Coinbase Exchange ETH-USD and BTC-USD trades | Chainlink proxies checked before deployment |

Fieldnet is privately operated. Its operator controls the chain infrastructure, gas faucet and price relay. The relay publishes trades about every 30 seconds and preserves the exchange trade timestamp. The configured oracle rejects prices older than 300 seconds. A slow or offline operator can interrupt borrowing and liquidation. The market exposes maximum ages in Markets and source addresses in Protocol.

**Launch app** opens Overview without asking for an account. **Connect wallet** lists [EIP-6963 providers](https://eips.ethereum.org/EIPS/eip-6963) with a legacy browser wallet fallback. Selecting a wallet requests an address and, when needed, a network change. An unknown Fieldnet chain can be added after wallet approval. No private key reaches Cairn. Connected balances require the app to send the selected public address to its RPC. Disconnecting or changing the account or chain clears the session.

In Portfolio, an eligible Fieldnet address below 0.001 TETH can request test gas with **Get test gas**. A click posts the connected address to `/faucet` and asks the operator for 0.02 TETH, subject to server limits. A returned transaction hash indicates submission. The balance updates after the transfer is mined. On Base Sepolia the user needs test ETH independently.

Mint test USDC and WETH, supply some USDC, then deposit WETH and borrow within the displayed limit. An empty pool needs liquidity before anyone can borrow. No seeded balances are assigned to a visitor. The UI simulates each transaction, estimates gas and checks the account and network again before requesting a wallet confirmation. An approval and a pool action are separate transactions. A wallet change between them cancels the next request. If an approval has already confirmed it may remain in effect.

## Data updates and limits

The visible dashboard polls every five seconds after the previous read completes. The home page refreshes every 15 seconds. A confirmed receipt triggers an immediate refresh. Background tabs suspend market polling. Aave lookups do not poll. Reads for a market update share one block number. The app requests at most 9,001 blocks of pool events including the current head in pages of 2,000, then rechecks the recent tail. The chart uses up to 180 actual checkpoints. Long idle periods can leave the window empty. Supply or borrowing event history is distinct from token mints, gas transfers and approvals.

The browser’s market proxy should allow batched JSON-RPC reads and simulation. The app uses chain ID, block number, logs, block details, balances, calls, gas estimates, transaction lookup and receipts. Broadcasts go through the selected wallet. Keep the public Aave endpoint in the content security policy if the Aave view is enabled.

## Reproduce the integration checks

```bash
npm ci
npm run contracts
npx playwright install chromium
node tests/live.testnet.mjs
node --test tests/deploy.node.mjs
```

The browser checks build both profiles with isolated loopback EVMs, compiled contracts, synthetic feeds and an injected provider fixture. They check empty states, wallet registration, a simulated gas service, test mints, approvals, supply, deposits, borrowing, automatic refresh, recent events, responsive widths and an account change during approval. A changed deployment file must fail closed. These tests never use the public RPC or an operator key.
