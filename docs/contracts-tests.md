# Contract validation

Run these commands from the repository root following `npm ci`. Foundry is pinned to 1.7.1, solc to 0.8.30 with the Cancun EVM and 400 optimizer runs. The committed lib/openzeppelin symlink points at the exact npm-locked release. It also keeps Foundry's coverage resolver inside the project tree.

```bash
export PATH="$PWD/node_modules/.bin:$PATH"
(cd contracts && forge fmt --check)
npm run contracts
node scripts/abi.mjs
git diff --exit-code -- scripts/abis.ts
(cd contracts && forge coverage --report summary --report lcov)
node scripts/coverage.mjs
```

Local run results for the tested source were 31 tests passing across five suites. Two fuzz properties ran 512 cases each, covering loan repayment and seizure value. The stateful test ran 128 sequences with depth 64 and 8,192 handler calls, with zero reverts. The three actors draw, deposit, withdraw, redeem, supply, repay and liquidate across changing timestamps and WETH prices. The handler skips actions without valid preconditions. After each call, assertions check custody, LP claims, debt totals, rounding bounds, supply accounting and utilization. The invariant scope excludes WBTC, which is covered by targeted mixed-asset tests.

| Source | Lines | Statements | Branches | Functions |
| --- | ---: | ---: | ---: | ---: |
| CairnPool.sol | 214/214 | 287/287 | 35/35 | 34/34 |
| CairnOracle.sol | 24/24 | 61/61 | 8/8 | 2/2 |
| Fixtures.sol | 16/16 | 12/12 | 1/1 | 6/6 |

The LCOV gate checks each critical contract independently against 95% branch coverage. No source ranges were excluded manually. Foundry disables the optimizer for the coverage build. A reported branch does not represent every boolean combination, token implementation, time series or economic outcome. Coverage can warn about missing anchors for inherited helper code. Run the normal optimized tests separately. The invariant runner probes optional forge-std selector callbacks and may warn about absent hooks. The call distribution in its output should list only ActorHandler actions.

## Fork

This is a read-only RPC fork with real Chainlink proxies and locally deployed test tokens. One integration test passed at Base Sepolia block 72287887. It checks both normalized feed values through the pool, a combined credit limit, collateral deposits, draw, repayment and supplier withdrawal. A public RPC can throttle historical access. Use an archive-capable endpoint for that block.

```bash
(cd contracts && FOUNDRY_PROFILE=fork forge test --fork-url https://sepolia.base.org --fork-block-number 72287887)
```

## Local benchmarks

```bash
cd contracts
forge test --gas-report --match-test 'test(InterestAndShares|MixedCollateral|PartialCloseAndCompetingKeeper)'
forge test --gas-report --match-contract CheckpointTest
```

The first report gave the following gas values with test assets. The selected behavioral tests include intentional reverts, so these numbers describe those calls and are unsuitable as gas limits. The partial-close test contains one successful liquidation and a cheaper rejected second attempt. Anvil receipts showed 2,810,064 gas for deploying the pool and 496,945 for the adapter.

| Operation | Median gas | Maximum gas | Calls |
| --- | ---: | ---: | ---: |
| Supply | 152,553 | 152,565 | 4 |
| Withdraw | 65,032 | 65,032 | 1 |
| Deposit | 110,781 | 110,804 | 5 |
| Redeem | 119,432 | 127,773 | 3 |
| Borrow | 198,268 | 217,980 | 5 |
| Repay | 87,018 | 92,962 | 6 |
| Liquidate | 135,967 | 173,348 | 2 |

The second report compares the same setRates call on otherwise identical positions. Immediate checkpointing used 46,028 gas. One day later it used 72,579, an incremental 26,551 including the interest event and first writes to remainder and balance slots. This measures a particular storage transition.

With the [seeded Anvil](local.md) running, execute `npx tsx scripts/benchmark.ts` from the repository root. After five warm-ups, 50 pairs of parallel market and account calls pinned to a single block measured p50 1.80 ms and p95 2.15 ms locally. These values omit historical logs, rendering and external network costs. A separate clean-clone Chromium run measured 188–198 ms from navigation to the first footer containing a block number across four viewport sizes. Treat these as machine-specific observations.

## Browser and scanning

```bash
npm run lint
node --test tests/keeper.node.mjs
npm run build
npx playwright install chromium
# Keep npm run local running in another terminal for browser checks.
npm run test:ui
npm audit --audit-level=high
gitleaks git --redact --no-banner .
# Install slither-analyzer==0.11.6 in an activated Python virtual environment.
node scripts/scan.mjs
```

The browser tests submit signed transactions on Anvil and verify resulting contract balances, eligible quotes, payoff, oracle failure and recovery paths. They also check keyboard behavior, RPC recovery, overflow and selected axe rules. [Scanner triage](contracts-findings.md) describes the security findings and residual risks.
