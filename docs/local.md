# Local market

Use Node 22.23.2, npm 10, Git with symlinks, Bash and curl on macOS or Linux. Run commands from the repository root. The lockfile supplies Foundry 1.7.1, viem and OpenZeppelin. Forge fetches solc 0.8.30 the first time, which requires outbound access. No wallet, hosted RPC or environment file is needed to start.

```bash
npm ci
npm run local
```

Open [Cairn](http://127.0.0.1:5173) and select **Launch app**. In [the dashboard](http://127.0.0.1:5173/#/overview), choose **Connect wallet** and **Use local wallet**. Only this origin is authorized by the local node's CORS settings. The chain has public development accounts. Never put real assets in them or expose the node to a network.

The launcher preflights both ports, compiles contracts, starts a loopback Anvil and deploys a fresh pool. It seeds 28 six-hour steps in the borrowing history, sets a synthetic BTC price that makes one borrower eligible for partial liquidation and starts Vite. All balances, rates, claims and historical checkpoints come from local contracts. Genesis time tracks the launch date. The seeded sequence and relative intervals are fixed. Block hashes and calendar dates vary.

Try these paths in order.

1. Supply 100 USDC and withdraw 20. Both reflect actual available cash. A first supply also submits an approval.
2. Deposit 0.25 WETH, view **Portfolio**, borrow 100 USDC and inspect the health factor.
3. Repay 50 USDC, then choose Max for a payoff. Redeem collateral. Approving a payoff buffer can leave a small allowance.
4. In **Markets** choose **Liquidate for WBTC**. The prefilled borrower is account 3. Enter 1,000 USDC for a partial quote. Review the minimum seizure before sending. See the pool events in **Protocol**.
5. The faucet in Portfolio mints test assets without backing. Test balances have no cash value.

Run diagnostics in a second terminal. The test runner takes snapshots and reverts simulated transactions. Give the tests exclusive access to a disposable chain. Reverting a snapshot also removes concurrent changes made manually.

```bash
npm run keeper
npx tsx scripts/benchmark.ts
npx playwright install chromium
npm run test:ui
```

Press Ctrl-C in the first terminal to stop both child processes and discard local state. The launcher restores the previous manifest if it has not been edited externally. A new run starts over. If a port is occupied, export the following values in **both** terminals and invoke the same commands.

```bash
export VITE_ANVIL_PORT=8659
export VITE_PORT=5319
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:5319
```

## Manual startup

For debugging with a separately managed disposable Anvil, open one terminal for the node and a second for deployment and Vite. Adjust the origin and RPC port together if needed.

```bash
# Terminal 1
RUST_LOG=error node_modules/.bin/anvil --silent --host 127.0.0.1 --port 8545 --chain-id 31337 --allow-origin http://127.0.0.1:5173

# Terminal 2
npm run contracts
npm run seed
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

The manual seeder replaces public/deployment.json and changes simulated block time. Run it once per clean node. It temporarily sets the timestamp interval and restores Anvil's default clock afterwards. Stop Vite and the node separately when using this path.

If the dashboard reports an unavailable deployment, check the manifest and chain together. A local account with no positions usually means an injected wallet was selected instead of the seeded account. Browser wallets that cache nonces across Anvil restarts may need a fresh development profile. For a stalled market verify the head and pool bytecode, then run the monitor. Do not copy deployment manifests between chains.

```bash
node_modules/.bin/cast chain-id --rpc-url http://127.0.0.1:8545
node_modules/.bin/cast code "$(node -p "require('./public/deployment.json').pool")" --rpc-url http://127.0.0.1:8545
npm run keeper
```

See [validation and benchmarks](contracts-tests.md) and [Base Sepolia operations](deploy.md).

## Production browser checks

With the default ports free, run `npm run local -- --test` after installing Chromium. The launcher compiles an isolated production web bundle against a disposable deployment, runs the keeper and browser suite through Vite preview and cleans up. The release dist directory is untouched. Interactive development still uses Vite's development server.

The launcher traps an interrupt, termination or terminal hangup and shields cleanup from repeated signals. A forced kill cannot be trapped. If your terminal is lost, check for listeners on the two configured ports before starting again. Preserve any edited manifest and compare it with the saved copy under the matching .local session directory. Do not stop a process owned by a different checkout.
