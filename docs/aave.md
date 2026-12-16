# Aave V3 position check

[Desktop](../portfolio-assets/aave-1440.png) · [Phone](../portfolio-assets/aave-390.png) · [Reader](../src/basePosition.ts) · [Browser tests](../tests/aave.spec.ts)

Open `/#/aave`, enter a public Base address and choose **Check position**. The result identifies the account and block. **Refresh position** requests another snapshot. Editing the input clears the previous result. The lookup never asks for a signature, approval or wallet connection. It does not import an address from the connected demo wallet.

## Static hosting

Run the following from the repository root with Node 22.23.2 and npm 10.

```bash
npm ci
VITE_READ_ONLY=true npm run build
test ! -f dist/deployment.json
npx vite preview --host 127.0.0.1 --port 5320 --strictPort
```

Open [the read-only preview](http://127.0.0.1:5320/#/aave). Serve the contents of `dist/` at an HTTPS origin root for a static site. This build copies only the public artwork and notices alongside the compiled page. It skips manifest discovery entirely. The main page opens the Aave check and displays no simulated pool rates or signing controls. A regular build without a usable deployment manifest also offers the check. The separate [development stack](local.md) adds the Cairn test pool and its own wallet flows.

Use `VITE_BASE_RPC_URL` at build time to select a browser-accessible HTTPS provider for Base mainnet. The default [Base endpoint](https://docs.base.org/get-started/connect-to-base) is free, rate-limited and best effort. Base recommends dedicated infrastructure for production traffic. The endpoint must support browser CORS and the host’s content security policy must allow its origin in `connect-src`. All Vite variables are public. Keep credentials out of the endpoint. The separate `VITE_BASE_RPC` setting serves Base Sepolia only.

## Request and privacy boundaries

Opening the check or typing an address makes no request to Base. Each successful submission makes three JSON-RPC requests directly from the browser. The reader checks chain ID 8453, reads the block number and calls the pool at that block. Only the last request includes the entered address. The provider can associate it with the requester’s IP and may log it. The site keeps the address in component memory and excludes it from URLs and browser storage.

The reader disables retries, redirects and off-chain CCIP reads. It neither polls nor uses a server, database, indexer or background keeper. An error removes prior results. The endpoint remains a trust dependency. Its chain ID response cannot prove freshness, finality or the correctness of its data. A later block can change the risk. The page provides no alerts or automated intervention.

## Interpreting the snapshot

The [Aave DAO Base address book](https://github.com/aave-dao/aave-address-book/blob/main/src/AaveV3Base.sol) identifies the [pool proxy](https://basescan.org/address/0xA238Dd80C259a72e81d7e4664a9801593F98d1c5#readProxyContract) and [oracle](https://basescan.org/address/0x2Cc0Fc26eD4563A5ce5e8bdcfe1A2878676Ae156#readContract). At Base block 71,157,477 the oracle returned the zero address for `BASE_CURRENCY()` and 100,000,000 for `BASE_CURRENCY_UNIT()`. The reader uses eight decimals for this market’s USD values. Recheck these assumptions if the market or its oracle changes.

The [pool’s getUserAccountData method](https://aave.com/docs/aave-v3/smart-contracts/pool#getuseraccountdata) reports collateral, debt and remaining borrowing power across reserves. Collateral excludes ordinary wallet assets and supplies that do not back a loan. Liquidity and other reserve constraints can further limit borrowing. The reported LTV and liquidation threshold are account parameters in basis points. The view computes current LTV separately as debt divided by collateral. The scale stops at 100% while the text can exceed that value.

The [health factor](https://aave.com/docs/aave-v3/markets/health-factor) is compared with 10¹⁸ before formatting. Values below that boundary can qualify for liquidation. The page handles an exact boundary separately and labels a debt-free position without displaying the integer sentinel.

## Verification

The tests intercept the RPC transport. They exercise explicit consent, the exact call target and block, a wrong network, invalid data, a debt-free account, values on and immediately below the boundary, wallet isolation, navigation and selected axe rules. Run `npx playwright test aave.spec.ts` with the [local stack](local.md). The fixtures exist only in the tests. A separate live browser check used the public pool contract itself as the lookup address at Base block 71,159,053. It required no user address, funded account or transaction.
