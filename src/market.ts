import { type Address, erc20Abi, type Hex, type Log, parseEventLogs, zeroAddress } from "viem";
import { oracleAbi, poolAbi } from "../scripts/abis";
import { liveManifest } from "./deployment";
import { fieldnet, liveTestnet, network } from "./network";

declare const __CAIRN_DEPLOYMENT__: string;

export type Deployment = Record<
  | "usdc"
  | "weth"
  | "wbtc"
  | "pool"
  | "oracle"
  | "admin"
  | "demo"
  | "unhealthy"
  | "ethFeed"
  | "btcFeed"
  | "uptime",
  Address
> & { chainId: number; block: number; mockFeeds: boolean };
export const symbols = ["WETH", "WBTC"] as const;
export type AssetSymbol = (typeof symbols)[number];
export const precision = { WETH: 18, WBTC: 8, USDC: 6 };
// At one block every four seconds this covers the seven-day chart on Fieldnet.
export const historyBlocks = fieldnet ? 151200n : 9000n;
export type Point = { time: number; supply: bigint; borrowed: bigint };
type Activity = {
  user: Address;
  hash: Hex;
  name: string;
  amount: bigint;
  symbol: AssetSymbol | "USDC";
  block: bigint;
};
export function marketSource(d: Deployment) {
  if (liveTestnet) {
    d = liveManifest(d, fieldnet);
    if (__CAIRN_DEPLOYMENT__ && JSON.stringify(d) !== __CAIRN_DEPLOYMENT__)
      throw Error("Deployment differs from the release.");
  } else if (![31337, 84532].includes(d.chainId)) throw Error("Use Anvil or Base Sepolia.");
  const net = network(
    d.chainId,
    31337,
    Number(import.meta.env.VITE_ANVIL_PORT ?? 8545),
    import.meta.env.VITE_BASE_RPC,
  );
  const client = net.client;
  const pool = { abi: poolAbi, address: d.pool } as const;
  const tokens = { WETH: d.weth, WBTC: d.wbtc, USDC: d.usdc };

  const times = new Map<Hex, number>();
  const samples = new Map<bigint, Point>();
  async function sample(blockNumber: bigint) {
    const cached = samples.get(blockNumber);
    if (cached) return cached;
    const [{ timestamp }, { supply, borrowed }] = await Promise.all([
      client.getBlock({ blockNumber }),
      client.readContract({ ...pool, functionName: "market", blockNumber }),
    ]);
    const point = { time: Number(timestamp), supply, borrowed };
    samples.set(blockNumber, point);
    return point;
  }
  let cache: { head: bigint; logs: Log<bigint, number, false>[] } | undefined;
  async function history(head: bigint) {
    const start = BigInt(d.block) > head - historyBlocks ? BigInt(d.block) : head - historyBlocks;
    let from = start;
    let logs: Log<bigint, number, false>[] = [];
    const prior = cache;
    // Re-read the recent tail to repair short reorgs. Never append a partial page.
    if (liveTestnet && prior && prior.head <= head && prior.head - 5n > start) {
      from = prior.head - 5n;
      logs = prior.logs.filter((l) => l.blockNumber >= start && l.blockNumber < from);
    }
    const pages = [];
    const size = fieldnet ? 5000n : 2000n;
    for (let i = from; i <= head; i += size) {
      const toBlock = i + size - 1n;
      pages.push(
        client.getLogs({ address: d.pool, fromBlock: i, toBlock: toBlock < head ? toBlock : head }),
      );
    }
    logs.push(...(await Promise.all(pages)).flat());
    if (liveTestnet && (!cache || head >= cache.head)) cache = { head, logs };
    const events = parseEventLogs({ abi: poolAbi, logs });
    const activity: Activity[] = [];
    const points: Point[] = [];
    for (const event of events) {
      const a = event.args;
      if ("user" in a && "amount" in a) {
        const symbol =
          "asset" in a && event.eventName !== "Liquidate"
            ? a.asset.toLowerCase() === d.weth.toLowerCase()
              ? "WETH"
              : "WBTC"
            : "USDC";
        activity.unshift({
          name: event.eventName,
          hash: event.transactionHash,
          user: a.user,
          amount: a.amount,
          symbol,
          block: event.blockNumber,
        });
      }
    }
    const snapshots = events.filter((e) => e.eventName === "Checkpoint").slice(-180);
    await Promise.all(
      snapshots.map(async (e) => {
        if (!times.has(e.blockHash))
          times.set(
            e.blockHash,
            Number((await client.getBlock({ blockNumber: e.blockNumber })).timestamp),
          );
      }),
    );
    for (const e of snapshots) {
      const time = times.get(e.blockHash)!;
      if (points.length && time - points.at(-1)!.time < (liveTestnet ? 1 : 60)) points.pop();
      points.push({ ...e.args, time });
    }
    if (times.size > 360) {
      const known = new Set(snapshots.map((e) => e.blockHash));
      for (const hash of times.keys()) if (!known.has(hash)) times.delete(hash);
    }
    if (fieldnet) {
      // Interest accrues even when there are no pool events. Read actual market
      // state every four hours and keep the latest five blocks out of the cache.
      for (const n of samples.keys()) if (n < start || n > head - 5n) samples.delete(n);
      const reads = [];
      for (let n = ((head - 5n) / 3600n) * 3600n; n >= start; n -= 3600n) reads.push(sample(n));
      const byTime = new Map(points.map((p) => [p.time, p]));
      for (const result of await Promise.allSettled(reads))
        if (result.status === "fulfilled") byTime.set(result.value.time, result.value);
      return { activity, points: [...byTime.values()].sort((a, b) => a.time - b.time) };
    }
    return { activity, points };
  }

  let validated = false;
  async function load(user: Address = zeroAddress) {
    const [head, chainId] = await Promise.all([client.getBlockNumber(), client.getChainId()]);
    if (chainId !== d.chainId || head < BigInt(d.block))
      throw Error("Deployment mismatch. Verify the pool manifest and RPC network.");
    const at = { ...pool, blockNumber: head };
    if (!liveTestnet || !validated) {
      const bindings = await Promise.all(
        (["usdc", "weth", "wbtc", "oracle", "admin"] as const).map((functionName) =>
          client.readContract({ ...at, functionName }),
        ),
      );
      if (
        [d.usdc, d.weth, d.wbtc, d.oracle, d.admin].some(
          (v, i) => v.toLowerCase() !== bindings[i].toLowerCase(),
        )
      )
        throw Error("Deployment mismatch. Verify the pool manifest and RPC network.");
      validated = true;
    }
    const active = !liveTestnet || user !== zeroAddress;
    const owner = [user] as const;
    const balance = (address: Address) =>
      !active
        ? 0n
        : client.readContract({
            address,
            abi: erc20Abi,
            blockNumber: head,
            functionName: "balanceOf",
            args: owner,
          });
    async function asset(symbol: AssetSymbol) {
      const args = [tokens[symbol]] as const;
      const [risk, price, source, wallet, deposited] = await Promise.all([
        client.readContract({ ...at, functionName: "risk", args }),
        client.readContract({ ...at, functionName: "price", args }).catch(() => undefined),
        client.readContract({
          address: d.oracle,
          blockNumber: head,
          abi: oracleAbi,
          functionName: "sources",
          args,
        }),
        balance(args[0]),
        !active ? 0n : client.readContract({ ...at, functionName: "collateral", args: [user, args[0]] }),
      ]);
      return { risk, price, source, wallet, symbol, deposited };
    }
    const [market, rates, account, supplied, debt, stable, WETH, WBTC, logs, native, block] =
      await Promise.all([
        client.readContract({ ...at, functionName: "market" }),
        client.readContract({ ...at, functionName: "rates" }),
        !active
          ? undefined
          : client.readContract({ ...at, functionName: "account", args: owner }).catch(() => undefined),
        !active ? 0n : client.readContract({ ...at, functionName: "supplied", args: owner }),
        !active ? 0n : client.readContract({ ...at, functionName: "debtOf", args: owner }),
        balance(d.usdc),
        asset("WETH"),
        asset("WBTC"),
        history(head).catch(() => undefined),
        liveTestnet && active
          ? client.getBalance({ address: user, blockNumber: head }).catch(() => undefined)
          : undefined,
        fieldnet ? client.getBlock({ blockNumber: head }) : undefined,
      ]);
    if (block && logs) {
      const time = Number(block.timestamp);
      if (logs.points.at(-1)?.time === time) logs.points.pop();
      logs.points.push({ time, supply: market.supply, borrowed: market.borrowed });
    }
    if (
      liveTestnet &&
      (WETH.source[0].toLowerCase() !== d.ethFeed.toLowerCase() ||
        WBTC.source[0].toLowerCase() !== d.btcFeed.toLowerCase())
    )
      throw Error("Price feed deployment mismatch.");
    return {
      head,
      market,
      rates,
      account,
      supplied,
      debt,
      stable,
      WETH,
      WBTC,
      logs,
      ...(native === undefined ? {} : { native }),
    };
  }
  return { load, net, d, tokens, pool };
}
export type Source = ReturnType<typeof marketSource>;
export type Snapshot = Awaited<ReturnType<Source["load"]>>;
