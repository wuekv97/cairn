import { readFileSync } from "node:fs";
import { type Address, createPublicClient, http } from "viem";
import { foundry } from "viem/chains";
import { poolAbi } from "./abis.js";

// Pin both reads to one block and discard the five warm-up iterations.
const deployment: { chainId: number; pool: Address; admin: Address; demo: Address } = JSON.parse(
  readFileSync("public/deployment.json", "utf8"),
);
const client = createPublicClient({
  chain: foundry,
  transport: http(`http://127.0.0.1:${process.env.VITE_ANVIL_PORT || "8545"}`),
  cacheTime: 0,
});
if (deployment.chainId !== 31337 || (await client.getChainId()) !== 31337)
  throw new Error("Local Anvil only");
const blockNumber = await client.getBlockNumber();
const market = { address: deployment.pool, abi: poolAbi, blockNumber };
const times: number[] = [];
for (let i = 0; i < 55; i++) {
  const start = performance.now();
  await Promise.all([
    client.readContract({ ...market, functionName: "market" }),
    client.readContract({ ...market, functionName: "account", args: [deployment.demo] }),
  ]);
  if (i >= 5) times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log({ samples: times.length, p50Milliseconds: times[24], p95Milliseconds: times[47] });
