import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type Address,
  createPublicClient,
  getAddress,
  type Hex,
  http,
  isAddress,
  parseAbi,
  zeroAddress,
} from "viem";
import { baseSepolia } from "viem/chains";
import { feedAbi, oracleAbi, poolAbi, tokenAbi } from "./abis.js";

// Only fixed, locally authored messages may reach the console. RPC errors can contain credentials.
export class CheckError extends Error {}

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new CheckError("Missing " + name);
  return value;
}

function source(name: string) {
  const value = required(name);
  if (!isAddress(value) || value === zeroAddress) throw new CheckError("Invalid address for " + name);
  return getAddress(value);
}

// Pin every check to one block, including prices and the configured round age limits.
// Never inspect the signing environment in this path.
export async function preflight() {
  const rpc = new URL(required("BASE_SEPOLIA_RPC"));
  if (
    rpc.protocol !== "https:" &&
    !(rpc.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(rpc.hostname))
  )
    throw new CheckError("Use HTTPS or a loopback test RPC");
  const feeds = [source("ETH_USD_FEED"), source("BTC_USD_FEED")];
  const ages = [Number(required("ETH_MAX_AGE")), Number(required("BTC_MAX_AGE"))];
  const uptime =
    process.env.SEQUENCER_FEED && process.env.SEQUENCER_FEED !== zeroAddress
      ? source("SEQUENCER_FEED")
      : zeroAddress;
  if (
    new Set([...feeds, uptime]).size !== 3 ||
    ages.some((age) => !Number.isInteger(age) || age < 1 || age > 3600)
  )
    throw new CheckError("Check feed addresses and maximum ages");
  const client = createPublicClient({
    chain: baseSepolia,
    transport: http(rpc.href, { retryCount: 0, timeout: 10000, fetchOptions: { redirect: "error" } }),
    ccipRead: false,
  });
  if ((await client.getChainId()) !== baseSepolia.id) throw new CheckError("Expected Base Sepolia");
  const { number: blockNumber, timestamp } = await client.getBlock();
  const prices = [];
  for (const [i, address] of feeds.entries()) {
    const at = { address, blockNumber };
    const [name, decimals, [round, answer, , updated]] = await Promise.all([
      client.readContract({
        ...at,
        abi: parseAbi(["function description() view returns (string)"]),
        functionName: "description",
      }),
      client.readContract({ ...at, abi: feedAbi, functionName: "decimals" }),
      client.readContract({ ...at, abi: feedAbi, functionName: "latestRoundData" }),
    ]);
    if (
      name !== ["ETH / USD", "BTC / USD"][i] ||
      decimals > 18 ||
      !round ||
      answer <= 0n ||
      answer > 10n ** 27n ||
      !updated ||
      updated > timestamp ||
      timestamp - updated > BigInt(ages[i])
    )
      throw new CheckError("Check Chainlink feed pair, round and freshness");
    const price = (answer * 1000000n) / 10n ** BigInt(decimals);
    if (!price || price > 10n ** 15n) throw new CheckError("Invalid Chainlink price");
    prices.push({ price, decimals });
  }
  if (uptime !== zeroAddress) {
    const [, status, since] = await client.readContract({
      address: uptime,
      blockNumber,
      abi: feedAbi,
      functionName: "latestRoundData",
    });
    if (status !== 0n || !since || timestamp - since <= 3600n)
      throw new CheckError("Sequencer unavailable or inside the recovery period");
  }
  return { client, rpc: rpc.href, blockNumber, feeds, prices, ages, uptime };
}

const contracts = ["usdc", "weth", "wbtc", "oracle", "pool"] as const;
const bindings = [...contracts, "ethFeed", "btcFeed", "admin", "uptime"] as const;
const fields = [...bindings, "demo", "unhealthy"] as const;
type Manifest = Record<(typeof fields)[number], Address> & {
  chainId: number;
  block: number;
  mock: boolean;
  mockFeeds: boolean;
};

function readManifest(path: string) {
  const d: Manifest = JSON.parse(readFileSync(path, "utf8"));
  if (
    d.chainId !== baseSepolia.id ||
    d.mock !== true ||
    d.mockFeeds !== false ||
    !Number.isSafeInteger(d.block) ||
    d.block < 1 ||
    fields.some((key) => !isAddress(d[key])) ||
    d.demo !== zeroAddress ||
    d.unhealthy !== zeroAddress
  )
    throw new CheckError("Expected a Base Sepolia manifest with test tokens and external feeds");
  const unique = new Set(bindings.map((key) => getAddress(d[key])));
  if (unique.size !== bindings.length || (d.uptime !== zeroAddress && unique.has(zeroAddress)))
    throw new CheckError("Invalid or duplicate deployment addresses");
  return d;
}

// Each Solidity immutable can occur in several instructions. Require all copies to agree,
// then validate those values via the actual contract getters at the same block.
function checkRuntime(field: (typeof contracts)[number], code?: Hex) {
  const contract = field === "pool" ? "CairnPool" : field === "oracle" ? "CairnOracle" : "DemoToken";
  const file = contract === "DemoToken" ? "Fixtures" : contract;
  const { deployedBytecode } = JSON.parse(
    readFileSync(`contracts/out/${file}.sol/${contract}.json`, "utf8"),
  );
  const slots: Record<string, { start: number; length: number }[]> =
    deployedBytecode.immutableReferences;
  const expected = Buffer.from(deployedBytecode.object.slice(2), "hex");
  const actual = Buffer.from(code?.slice(2) ?? "", "hex");
  if (!expected.length || expected.length !== actual.length)
    throw new CheckError("Missing or incompatible runtime for " + field);
  for (const references of Object.values(slots)) {
    const first = references[0];
    const value = actual.subarray(first.start, first.start + first.length);
    for (const reference of references) value.copy(expected, reference.start);
  }
  if (!actual.equals(expected)) throw new CheckError("Unexpected deployed bytecode for " + field);
}

async function verify(path: string) {
  const d = readManifest(path);
  const { client, blockNumber, feeds, ages, uptime, prices } = await preflight();
  if (
    BigInt(d.block) > blockNumber ||
    getAddress(d.ethFeed) !== feeds[0] ||
    getAddress(d.btcFeed) !== feeds[1] ||
    getAddress(d.uptime) !== uptime
  )
    throw new CheckError("Deployment block or feed configuration mismatch");
  for (const field of contracts)
    checkRuntime(field, await client.getCode({ address: d[field], blockNumber }));
  const pool = { address: d.pool, abi: poolAbi, blockNumber };
  const oracle = { address: d.oracle, abi: oracleAbi, blockNumber };
  for (const functionName of ["admin", "usdc", "weth", "wbtc", "oracle"] as const)
    if ((await client.readContract({ ...pool, functionName })) !== getAddress(d[functionName]))
      throw new CheckError("Pool binding mismatch for " + functionName);
  for (const [field, digits] of [
    ["usdc", 6],
    ["weth", 18],
    ["wbtc", 8],
  ] as const) {
    const token = { address: d[field], abi: tokenAbi, blockNumber };
    const [symbol, decimals] = await Promise.all([
      client.readContract({ ...token, functionName: "symbol" }),
      client.readContract({ ...token, functionName: "decimals" }),
    ]);
    if (symbol !== field.toUpperCase() || decimals !== digits)
      throw new CheckError("Unexpected test token metadata");
  }
  if ((await client.readContract({ ...oracle, functionName: "sequencer" })) !== uptime)
    throw new CheckError("Sequencer feed mismatch");
  for (const [i, asset] of [d.weth, d.wbtc].entries()) {
    const args = [asset] as const;
    const [address, age, decimals] = await client.readContract({
      ...oracle,
      functionName: "sources",
      args,
    });
    const price = await client.readContract({ ...pool, functionName: "price", args });
    if (
      address !== feeds[i] ||
      age !== ages[i] ||
      decimals !== prices[i].decimals ||
      price !== prices[i].price
    )
      throw new CheckError("Oracle source, age limit or price mismatch");
  }
  const market = await client.readContract({ ...pool, functionName: "market" });
  if (market.supply !== market.cash + market.borrowed)
    throw new CheckError("Inconsistent market balances");
  console.log(
    `Verified Base Sepolia manifest and runtime at block ${blockNumber}. Pool paused ${market.paused}.`,
  );
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 3) throw new CheckError("Expected a single optional manifest path");
    await verify(process.argv[2] ?? "public/deployment.json");
  } catch (error) {
    console.error(
      error instanceof CheckError
        ? error.message
        : "Verification failed. Check the manifest, local forge build and RPC privately.",
    );
    process.exitCode = 1;
  }
}
