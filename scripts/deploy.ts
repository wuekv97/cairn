import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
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
  publicActions,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, foundry } from "viem/chains";
import { feedAbi, oracleAbi, poolAbi, tokenAbi } from "./abis.js";
import { CheckError, preflight } from "./check-deployment.js";

const testnet = process.argv[2] === "--base-sepolia";
const checking = testnet && process.argv[3] === "--preflight";
if (process.argv.length !== (checking ? 4 : testnet ? 3 : 2))
  throw new Error("Expected no arguments (Anvil) or --base-sepolia [--preflight]");
// Viem errors may contain credential-bearing RPC URLs. Do not log raw testnet errors.
if (testnet)
  process.on("uncaughtException", (error) => {
    console.error(
      error instanceof CheckError
        ? error.message
        : "Testnet deployment failed. Inspect the signer, explorer receipts and RPC privately before retrying.",
    );
    process.exit(1);
  });
const chain = testnet ? baseSepolia : foundry;

function signer() {
  const file = process.env.TESTNET_DEPLOYER_KEY_FILE;
  let value = process.env.TESTNET_DEPLOYER_KEY;
  if (file && value) throw new CheckError("Choose only one testnet key source");
  if (file) {
    // Open first and validate the same descriptor we read. Do not follow a symlink or block on a FIFO.
    try {
      const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = fstatSync(fd);
        if (
          !info.isFile() ||
          info.uid !== process.getuid?.() ||
          info.nlink !== 1 ||
          ![0o400, 0o600].includes(info.mode & 0o7777) ||
          info.size < 64 ||
          info.size > 68
        )
          throw Error();
        value = readFileSync(fd, "utf8").replace(/\r?\n$/, "");
      } finally {
        closeSync(fd);
      }
    } catch {
      throw new CheckError("Expected an owner-only testnet key file with mode 0400 or 0600");
    }
  }
  if (!value) throw new CheckError("Missing TESTNET_DEPLOYER_KEY_FILE or TESTNET_DEPLOYER_KEY");
  if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(value)) throw new CheckError("Invalid testnet key format");
  try {
    return privateKeyToAccount(value.startsWith("0x") ? (value as Hex) : `0x${value}`);
  } catch {
    throw new CheckError("Invalid testnet key");
  }
}

function artifact(file: string, name: string): Hex {
  return JSON.parse(readFileSync(`contracts/out/${file}.sol/${name}.json`, "utf8")).bytecode.object;
}
const key = testnet && !checking ? signer() : undefined;
const live = testnet ? await preflight() : undefined;
if (checking) {
  console.log(
    `Base Sepolia preflight passed at block ${live!.blockNumber}. No wallet or transactions used.`,
  );
  process.exit(0);
}
const rpc = live?.rpc ?? `http://127.0.0.1:${process.env.VITE_ANVIL_PORT || "8545"}`;
const client = createWalletClient({
  chain,
  transport: http(rpc, { fetchOptions: { redirect: "error" } }),
  pollingInterval: testnet ? 1500 : 80,
}).extend(publicActions);
const local = testnet ? [] : await client.getAddresses();
const deployer = key ?? local[0];
if (!deployer || (await client.getChainId()) !== chain.id)
  throw new CheckError("RPC chain or signer mismatch");
if (testnet && (await client.getBalance({ address: getAddress(key!.address) })) === 0n)
  throw new CheckError("Deployer has no test ETH");
const admin = key?.address ?? local[0];
const block = Number(await client.getBlockNumber({ cacheTime: 0 }));
const verification: Record<string, { address: Address; args: Hex }> = {};
async function receipt(hash: Hex) {
  const result = await client.waitForTransactionReceipt({
    hash,
    confirmations: testnet ? 2 : 1,
    timeout: 120_000,
  });
  if (result.status !== "success") throw new CheckError(`Reverted: ${hash}`);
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

const liveFeeds = live?.feeds ?? [];
const ages = live?.ages ?? [30 * 86400, 28 * 86400];
const uptime = live?.uptime ?? zeroAddress;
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
