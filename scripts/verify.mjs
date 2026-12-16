import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const manifest = JSON.parse(readFileSync("public/deployment.json", "utf8"));
if (manifest.chainId !== 84532 || !process.env.ETHERSCAN_API_KEY)
  throw Error("Requires Base Sepolia deployment and ETHERSCAN_API_KEY");
const records = JSON.parse(readFileSync(".local/verify-84532.json", "utf8"));
for (const [field, contract] of [
  ["usdc", "src/Fixtures.sol:DemoToken"],
  ["weth", "src/Fixtures.sol:DemoToken"],
  ["wbtc", "src/Fixtures.sol:DemoToken"],
  ["oracle", "src/CairnOracle.sol:CairnOracle"],
  ["pool", "src/CairnPool.sol:CairnPool"],
]) {
  const address = manifest[field];
  const { args } = records[address];
  if (!/^0x[0-9a-f]{40}$/i.test(address) || !/^0x[0-9a-f]+$/i.test(args))
    throw Error("Invalid deployment data");
  const result = spawnSync(
    resolve("node_modules/.bin/forge"),
    ["verify-contract", address, contract, "--chain", "84532", "--constructor-args", args, "--watch"],
    { cwd: "contracts", stdio: "inherit" },
  );
  if (result.status !== 0) throw Error(`Verification failed for ${field}`);
}
