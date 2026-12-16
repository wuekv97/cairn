# Hosted wallet preview

The hosted build serves the full landing page and the Overview, Markets, Portfolio and Protocol views from static files. It has no server-side signer, deployment manifest or background market polling. The [manual Aave view](aave.md) remains available from the home page and Portfolio.

## Build and verify

```bash
npm ci
npx playwright install chromium
VITE_WALLET_READONLY=true npm run build
npx vite preview --host 127.0.0.1 --port 5320 --strictPort
```

With that server running, use a second terminal.

```bash
node tests/hosted.wallet.mjs
```

The check blocks external traffic, exercises all seven order types and inspects the emitted scripts for unexpected signer methods, local RPC endpoints and manifest references. It tests announced providers, the legacy fallback, a declined connection, address and chain changes, disconnects, a missing wallet and small screens.

Serve only `dist/` over HTTPS at the site root. The default Base RPC endpoint for an explicit Aave check is `https://mainnet.base.org`. Add it to the content security policy’s `connect-src` alongside `'self'`. Never include private credentials in any Vite variable. The standalone `VITE_READ_ONLY=true` build omits the market and wallet features. Leave both flags unset for local contract testing.

## What the visitor sees

- **Connect wallet** opens a picker. The desktop button becomes a wallet icon on narrow screens. The app requests [EIP-6963 announcements](https://eips.ethereum.org/EIPS/eip-6963) and supports the injected `window.ethereum` fallback. Wallet names are self-reported. The picker ignores third-party icons.
- Selecting a wallet requests an address through `eth_requestAccounts`. The app uses that provider for `eth_chainId` and `eth_getBalance` at the latest block. A manual refresh or [EIP-1193 account or chain change](https://eips.ethereum.org/EIPS/eip-1193) updates the balance. Unrecognized networks show their numeric chain ID and raw units.
- **Disconnect** clears local state and listeners. Wallet permissions remain under the wallet’s control. Reloading starts disconnected. No connected address is stored or forwarded to the Aave endpoint. The Aave form always starts empty.
- **Preview without wallet** shows the independent sample position. Connecting also exposes that position below a separate wallet balance panel. No visitor gets the sample funds. Order estimates use sample amounts and snapshot prices. They do not execute or persist. The liquidation estimate is limited to the captured borrower and collateral. It applies the pool’s integer rounding and the recorded maximum repayment and seizure.

## Refreshing the sample

The checked-in [sample](../src/snapshot.ts) contains block 62, its hash and UTC timestamp, the pool and risk settings, actual checkpoint history, test account balances and liquidation bounds read from a disposable Anvil seed. Prices are simulated. The market date uses the captured block clock.

To replace it, start a separate local stack with no static mode enabled. Before any manual actions or UI tests, run the capture in a second terminal from the same directory.

```bash
VITE_PORT=5319 VITE_ANVIL_PORT=8659 npm run local
```

```bash
PLAYWRIGHT_BASE_URL=http://127.0.0.1:5319 node tooling/snapshot.mjs
```

The capture reads the deployment on chain 31337, checks for a populated account and history, reads the maximum collateral quote per asset and checks that the head remains unchanged. Review the source diff and rebuild the preview. Shut down the disposable stack with Ctrl+C.
