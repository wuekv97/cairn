import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  type Abi,
  type Address,
  createTestClient,
  createWalletClient,
  encodeAbiParameters,
  getAddress,
  type Hex,
  http,
  maxUint256,
  parseAbi,
  publicActions,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, foundry } from "viem/chains";
import { feedAbi, oracleAbi, poolAbi, tokenAbi } from "./abis.js";

const testnet = process.argv[2] === "--base-sepolia";
if (process.argv.length > 2 && !testnet)
  throw new Error("Expected no arguments (Anvil) or --base-sepolia");
// Viem errors may contain credential-bearing RPC URLs. Do not log raw testnet errors.
if (testnet)
  process.on("uncaughtException", (error) => {
    const safe =
      /^(Missing [A-Z_]+|Invalid testnet feed|RPC chain or signer mismatch|Deployer has no test ETH|Check Chainlink feed pair and maximum age|Reverted: 0x[a-f0-9]+)$/;
    console.error(
      safe.test(error.message)
        ? error.message
        : "Testnet deployment failed. Inspect the signer, explorer receipts and RPC privately before retrying.",
    );
    process.exit(1);
  });
const chain = testnet ? baseSepolia : foundry;
function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}
function artifact(file: string, name: string): Hex {
  return JSON.parse(readFileSync(`contracts/out/${file}.sol/${name}.json`, "utf8")).bytecode.object;
}
const rpc = testnet
  ? required("BASE_SEPOLIA_RPC")
  : `http://127.0.0.1:${process.env.VITE_ANVIL_PORT || "8545"}`;
const client = createWalletClient({
  chain,
  transport: http(rpc),
  pollingInterval: testnet ? 1500 : 80,
}).extend(publicActions);
const key = testnet ? privateKeyToAccount(required("TESTNET_DEPLOYER_KEY") as Hex) : undefined;
const local = testnet ? [] : await client.getAddresses();
const deployer = key ?? local[0];
if (!deployer || (await client.getChainId()) !== chain.id)
  throw new Error("RPC chain or signer mismatch");
if (testnet && (await client.getBalance({ address: getAddress(key!.address) })) === 0n)
  throw new Error("Deployer has no test ETH");
const admin = key?.address ?? local[0];
const block = Number(await client.getBlockNumber({ cacheTime: 0 }));
const verification: Record<string, { address: Address; args: Hex }> = {};
async function receipt(hash: Hex) {
  const result = await client.waitForTransactionReceipt({
    hash,
    confirmations: testnet ? 2 : 1,
    timeout: 120_000,
  });
  if (result.status !== "success") throw new Error(`Reverted: ${hash}`);
  return result;
}
async function deploy(file: string, name: string, abi: Abi, args: readonly unknown[]) {
  const bytecode = artifact(file, name);
  const result = await receipt(await client.deployContract({ account: deployer, abi, args, bytecode }));
  if (!result.contractAddress) throw new Error("Missing contract address");
  const ctor = abi.find((item) => item.type === "constructor");
  if (!ctor) throw new Error("Missing constructor");
  verification[result.contractAddress] = {
    address: result.contractAddress,
    args: encodeAbiParameters(ctor.inputs, args),
  };
  console.log(`${name} deployed at ${result.contractAddress} (${result.gasUsed} gas)`);
  return result.contractAddress;
}

// Preflight live testnet sources before sending any transaction. Only the two fixtures are synthetic locally.
const liveFeeds = testnet
  ? [getAddress(required("ETH_USD_FEED")), getAddress(required("BTC_USD_FEED"))]
  : [];
const ages = testnet
  ? [Number(required("ETH_MAX_AGE")), Number(required("BTC_MAX_AGE"))]
  : [30 * 86400, 28 * 86400];
const uptime =
  testnet && process.env.SEQUENCER_FEED ? getAddress(process.env.SEQUENCER_FEED) : zeroAddress;
for (const [i, address] of liveFeeds.entries()) {
  const name = await client.readContract({
    address,
    abi: parseAbi(["function description() view returns (string)"]),
    functionName: "description",
  });
  if (name !== ["ETH / USD", "BTC / USD"][i] || ages[i] > 3600)
    throw new Error("Check Chainlink feed pair and maximum age");
  const [, answer, , updated] = await client.readContract({
    address,
    abi: feedAbi,
    functionName: "latestRoundData",
  });
  const age = (await client.getBlock()).timestamp - updated;
  if (answer <= 0n || age < 0n || ages[i] <= 0 || age > BigInt(ages[i]))
    throw new Error("Invalid testnet feed");
}
const usdc = await deploy("Fixtures", "DemoToken", tokenAbi, ["USDC", 6]);
const weth = await deploy("Fixtures", "DemoToken", tokenAbi, ["WETH", 18]);
const wbtc = await deploy("Fixtures", "DemoToken", tokenAbi, ["WBTC", 8]);
const ethFeed = liveFeeds[0] ?? (await deploy("Fixtures", "DemoFeed", feedAbi, [3_248n * 10n ** 8n, 8]));
const btcFeed =
  liveFeeds[1] ?? (await deploy("Fixtures", "DemoFeed", feedAbi, [96_800n * 10n ** 8n, 8]));
const oracle = await deploy("CairnOracle", "CairnOracle", oracleAbi, [
  [weth, wbtc],
  [ethFeed, btcFeed],
  ages,
  uptime,
]);
const pool = await deploy("CairnPool", "CairnPool", poolAbi, [usdc, weth, wbtc, oracle, admin]);
const [demo, lp, whale, unhealthy] = local;
const dollar = 10n ** 6n;
const eth = 10n ** 18n;
const btc = 10n ** 8n;

async function mint(user: Address, address: Address, amount: bigint) {
  await receipt(
    await client.writeContract({
      account: deployer,
      address,
      abi: tokenAbi,
      functionName: "mint",
      args: [user, amount],
    }),
  );
  if (!testnet && user !== demo) {
    await receipt(
      await client.writeContract({
        account: user,
        address,
        abi: tokenAbi,
        functionName: "approve",
        args: [pool, maxUint256],
      }),
    );
  }
}
async function trade(
  account: Address,
  functionName: "supply" | "borrow" | "repay" | "withdraw",
  amount: bigint,
) {
  await receipt(
    await client.writeContract({
      account,
      gas: 450_000n,
      address: pool,
      abi: poolAbi,
      functionName,
      args: [amount * dollar],
    }),
  );
}
async function deposit(account: Address, asset: Address, amount: bigint) {
  await receipt(
    await client.writeContract({
      account,
      address: pool,
      abi: poolAbi,
      functionName: "deposit",
      args: [asset, amount],
    }),
  );
}
if (!testnet) {
  const clock = createTestClient({ chain: foundry, mode: "anvil", transport: http(rpc) });
  await clock.setBlockTimestampInterval({ interval: 1 });
  try {
    await mint(lp, usdc, 2_000_000n * dollar);
    await trade(lp, "supply", 1_250_000n);
    await mint(whale, weth, 460n * eth);
    await deposit(whale, weth, 420n * eth);
    await mint(whale, wbtc, 9n * btc);
    await deposit(whale, wbtc, 7n * btc);
    await trade(whale, "borrow", 480_000n);
    await mint(whale, usdc, 0n);
    await mint(unhealthy, wbtc, btc);
    await deposit(unhealthy, wbtc, btc);
    await trade(unhealthy, "borrow", 66_000n);
    for (const [address, amount, allowance] of [
      [usdc, 75_000n * dollar, 24_000n * dollar],
      [weth, 12n * eth, 4n * eth],
      [wbtc, btc, (18n * btc) / 100n],
    ] as const) {
      await mint(demo, address, amount);
      await receipt(
        await client.writeContract({
          account: demo,
          address,
          abi: tokenAbi,
          functionName: "approve",
          args: [pool, allowance],
        }),
      );
      if (address === usdc) await trade(demo, "supply", allowance / dollar);
      else await deposit(demo, address, allowance);
    }
    await trade(demo, "borrow", 11_250n);
    const changes = [
      41, -22, 35, 62, -8, 24, -33, -62, 21, 32, 28, 66, -52, 3, 44, 28, -33, -12, 71, -54, 8, 17, -29,
      42, 38, -42, 33, 12,
    ];
    await clock.setBlockTimestampInterval({ interval: 21600 });
    for (const delta of changes) {
      await trade(whale, delta > 0 ? "borrow" : "repay", BigInt(Math.abs(delta)) * 1000n);
    }
    await clock.setBlockTimestampInterval({ interval: 1 });
    // A synthetic BTC drawdown leaves account 3 eligible for partial liquidation.
    await receipt(
      await client.writeContract({
        account: demo,
        address: btcFeed,
        abi: feedAbi,
        functionName: "set",
        args: [81_450n * btc],
      }),
    );
    const risk = await client.readContract({
      address: pool,
      abi: poolAbi,
      functionName: "account",
      args: [unhealthy],
    });
    if (risk.health >= 10n ** 18n || risk.health <= 95n * 10n ** 16n)
      throw new Error("Seeded borrower outside partial liquidation band");
  } finally {
    await clock.removeBlockTimestampInterval();
  }
}
const manifest = {
  chainId: chain.id,
  block,
  pool,
  usdc,
  weth,
  wbtc,
  oracle,
  ethFeed,
  btcFeed,
  admin,
  uptime,
  demo: demo ?? zeroAddress,
  unhealthy: unhealthy ?? zeroAddress,
  mock: true,
  mockFeeds: !testnet,
};
mkdirSync("public", { recursive: true });
mkdirSync(".local", { recursive: true });
writeFileSync(`.local/verify-${chain.id}.json`, JSON.stringify(verification, null, 2));
writeFileSync("public/deployment.json", `${JSON.stringify(manifest, null, 2)}\n`);
console.log(testnet ? "Test assets with external feeds on Base Sepolia" : "Anvil seed confirmed");
