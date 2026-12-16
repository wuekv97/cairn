import { readFileSync } from "node:fs";
import { type Address, createPublicClient, formatUnits, http, maxUint256 } from "viem";
import { baseSepolia, foundry } from "viem/chains";
import { poolAbi } from "./abis.js";

// Read-only one-shot keeper monitor. Never signs or sends transactions.
type Manifest = { chainId: number; block: number; pool: Address; weth: Address; wbtc: Address };
async function main() {
  const d: Manifest = JSON.parse(readFileSync("public/deployment.json", "utf8"));
  if (d.chainId !== foundry.id && d.chainId !== baseSepolia.id) {
    console.error("Unsupported deployment. Expected Anvil or Base Sepolia.");
    process.exitCode = 1;
    return;
  }
  const chain = d.chainId === 31337 ? foundry : baseSepolia;
  const client = createPublicClient({
    chain,
    transport: http(
      chain === foundry
        ? `http://127.0.0.1:${process.env.VITE_ANVIL_PORT || "8545"}`
        : process.env.BASE_SEPOLIA_RPC,
    ),
  });
  if ((await client.getChainId()) !== d.chainId)
    throw Error("RPC network and deployment manifest differ");
  const blockNumber = await client.getBlockNumber();
  const market = { address: d.pool, abi: poolAbi, blockNumber };
  const borrowers = new Set<Address>();
  for (let fromBlock = BigInt(d.block); fromBlock <= blockNumber; fromBlock += 2000n) {
    const toBlock = fromBlock + 1999n > blockNumber ? blockNumber : fromBlock + 1999n;
    const entries = await client.getContractEvents({
      address: d.pool,
      abi: poolAbi,
      eventName: "Borrow",
      fromBlock,
      toBlock,
      strict: true,
    });
    for (const entry of entries) borrowers.add(entry.args.user);
  }
  const { paused } = await client.readContract({ ...market, functionName: "market" });
  console.log(`Block ${blockNumber}, ${borrowers.size} unique borrowers`);
  if (paused) console.log("Liquidation paused");
  else
    for (const borrower of borrowers) {
      try {
        const p = await client.readContract({ ...market, functionName: "account", args: [borrower] });
        if (p.debt <= p.threshold) continue;
        for (const [asset, balance, symbol, precision] of [
          [d.weth, p.eth, "WETH", 18],
          [d.wbtc, p.btc, "WBTC", 8],
        ] as const) {
          if (balance === 0n) continue;
          const [cost, reward] = await client.readContract({
            ...market,
            functionName: "previewLiquidation",
            args: [borrower, asset, maxUint256],
          });
          console.log(
            `${borrower} · health ${formatUnits(p.health, 18)} · pay ${formatUnits(cost, 6)} USDC for ${formatUnits(reward, precision)} ${symbol}`,
          );
        }
      } catch {
        console.error(`${borrower}: no reliable quote. Check the RPC, oracle health and dust limits.`);
        process.exitCode = 1;
      }
    }
}

// Viem errors may repeat credential-bearing URLs. Keep diagnostics independent of RPC input.
await main().catch(() => {
  console.error(
    "Keeper failed. Check the deployment manifest, RPC network, log range and pool availability.",
  );
  process.exitCode = 1;
});
