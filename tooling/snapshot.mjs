// Capture from a freshly seeded, disposable local Vite + Anvil instance.

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const server = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5173");
if (server.protocol !== "http:" || server.hostname !== "127.0.0.1")
  throw Error("Use a local development server");
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(server.origin + "/#/aave");
  const source = await page.evaluate(async () => {
    const { marketSource } = await import("/src/market.ts");
    const file = await (await fetch("/deployment.json")).json();
    const d = Object.fromEntries(
      [
        "chainId",
        "block",
        "pool",
        "usdc",
        "weth",
        "wbtc",
        "oracle",
        "ethFeed",
        "btcFeed",
        "admin",
        "uptime",
        "demo",
        "unhealthy",
        "mock",
        "mockFeeds",
      ].map((key) => [key, file[key]]),
    );
    if (d.chainId !== 31337 || !d.mockFeeds) throw Error("Capture requires a local seed");
    const s = marketSource(d);
    const { client } = s.net;
    if ((await client.getChainId()) !== 31337) throw Error("Unexpected RPC");
    const m = await s.load(d.demo);
    const b = await client.getBlock({ blockNumber: m.head });
    if (!m.logs?.points.length || !m.account?.debt || !m.supplied || !b.hash)
      throw Error("Incomplete seed");
    const limits = {};
    for (const symbol of ["WETH", "WBTC"]) {
      const params = { ...s.pool, blockNumber: m.head };
      const balance = await client.readContract({
        ...params,
        functionName: "collateral",
        args: [d.unhealthy, s.tokens[symbol]],
      });
      if (!balance) {
        limits[symbol] = [0n, 0n];
        continue;
      }
      const [limit, maxSeize] = await client.readContract({
        ...params,
        functionName: "previewLiquidation",
        args: [d.unhealthy, s.tokens[symbol], (1n << 256n) - 1n],
      });
      if (!limit || !maxSeize) throw Error("Missing liquidation quote");
      limits[symbol] = [limit, maxSeize];
    }
    if ((await client.getBlockNumber()) !== m.head) throw Error("The snapshot changed during capture");
    return JSON.stringify(
      { deployment: d, blockHash: b.hash, timestamp: Number(b.timestamp), sample: m, limits },
      (_, v) => (typeof v === "bigint" ? String(v) + "n" : v),
      2,
    );
  });
  const target = "src/snapshot.ts";
  writeFileSync(
    target,
    '// Generated with node tooling/snapshot.mjs from an isolated Anvil deployment.\nimport type {Deployment, Snapshot} from "./market";\nexport const snapshot = ' +
      source.replace(/"([0-9]+n)"/g, "$1") +
      ' satisfies { deployment: Deployment & {mock:boolean}; blockHash:string; timestamp:number; sample:Snapshot; limits:Record<"WETH"|"WBTC",[bigint,bigint]> };\n',
  );
  execFileSync("node_modules/.bin/biome", ["format", "--write", target]);
} finally {
  await browser.close();
}
