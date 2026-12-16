import { type Address, erc20Abi, type Hex, parseEventLogs, zeroAddress } from "viem";
import { oracleAbi, poolAbi } from "../scripts/abis";
import { network } from "./network";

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
  if (![31337, 84532].includes(d.chainId)) throw Error("Use Anvil or Base Sepolia.");
  const net = network(
    d.chainId,
    31337,
    Number(import.meta.env.VITE_ANVIL_PORT ?? 8545),
    import.meta.env.VITE_BASE_RPC,
  );
  const client = net.client;
  const pool = { abi: poolAbi, address: d.pool } as const;
  const tokens = { WETH: d.weth, WBTC: d.wbtc, USDC: d.usdc };
  const times = new Map<bigint, number>();
  async function history(head: bigint) {
    const events = parseEventLogs({
      abi: poolAbi,
      logs: await client.getLogs({
        address: d.pool,
        fromBlock: BigInt(d.block) > head - 9000n ? BigInt(d.block) : head - 9000n,
        toBlock: head,
      }),
    });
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
        if (!times.has(e.blockNumber))
          times.set(
            e.blockNumber,
            Number((await client.getBlock({ blockNumber: e.blockNumber })).timestamp),
          );
      }),
    );
    for (const e of snapshots) {
      const time = times.get(e.blockNumber)!;
      if (points.length && time - points.at(-1)!.time < 60) points.pop();
      points.push({ ...e.args, time });
    }
    return { activity, points };
  }
  async function load(user: Address = zeroAddress) {
    const [head, chainId, ...bindings] = await Promise.all([
      client.getBlockNumber(),
      client.getChainId(),
      ...(["usdc", "weth", "wbtc", "oracle"] as const).map((functionName) =>
        client.readContract({ ...pool, functionName }),
      ),
    ]);
    if (
      chainId !== d.chainId ||
      [d.usdc, d.weth, d.wbtc, d.oracle].some((v, i) => v.toLowerCase() !== bindings[i].toLowerCase())
    )
      throw Error("Deployment mismatch. Verify the pool manifest and RPC network.");
    const at = { ...pool, blockNumber: head };
    const owner = [user] as const;
    const balance = (address: Address) =>
      client.readContract({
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
        client.readContract({ address: d.oracle, abi: oracleAbi, functionName: "sources", args }),
        balance(args[0]),
        client.readContract({ ...at, functionName: "collateral", args: [user, args[0]] }),
      ]);
      return { risk, price, source, wallet, symbol, deposited };
    }
    const [market, rates, account, supplied, debt, stable, WETH, WBTC, logs] = await Promise.all([
      client.readContract({ ...at, functionName: "market" }),
      client.readContract({ ...at, functionName: "rates" }),
      client.readContract({ ...at, functionName: "account", args: owner }).catch(() => undefined),
      client.readContract({ ...at, functionName: "supplied", args: owner }),
      client.readContract({ ...at, functionName: "debtOf", args: owner }),
      balance(d.usdc),
      asset("WETH"),
      asset("WBTC"),
      history(head).catch(() => undefined),
    ]);
    return { head, market, rates, account, supplied, debt, stable, WETH, WBTC, logs };
  }
  return { load, net, d, tokens, pool };
}
export type Source = ReturnType<typeof marketSource>;
export type Snapshot = Awaited<ReturnType<Source["load"]>>;
