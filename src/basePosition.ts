import { type Address, createClient, http, maxUint256, parseAbi } from "viem";

import { getBlockNumber, getChainId, readContract } from "viem/actions";

// Aave DAO address book, AaveV3Base.POOL. This proxy is independent of every
// Cairn deployment and has only a view function in this client.
export const pool = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5";
const abi = parseAbi([
  "function getUserAccountData(address user) view returns (uint256 totalCollateralBase, uint256 totalDebtBase, uint256 availableBorrowsBase, uint256 currentLiquidationThreshold, uint256 ltv, uint256 healthFactor)",
]);
function endpoint() {
  try {
    const url = new URL(import.meta.env.VITE_BASE_RPC_URL || "https://mainnet.base.org");
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch {
    // Invalid configuration must not send a lookup to a different provider.
  }
}
const rpc = endpoint();
export const provider = rpc?.host;
export class WrongNetwork extends Error {}

export async function readPosition(address: Address, signal: AbortSignal) {
  if (!rpc) throw Error();
  const client = createClient({
    cacheTime: 0,
    ccipRead: false,
    transport: http(rpc.href, {
      retryCount: 0,
      timeout: 10000,
      fetchOptions: {
        signal,
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
      },
    }),
  });
  // Confirm Base before disclosing the address. No wallet access or subscriptions.
  if ((await getChainId(client)) !== 8453) throw new WrongNetwork();
  const block = await getBlockNumber(client);
  signal.throwIfAborted();
  const [collateral, debt, available, threshold, ltv, health] = await readContract(client, {
    address: pool,
    abi,
    functionName: "getUserAccountData",
    args: [address],
    blockNumber: block,
  });
  if (!block || threshold > 10000n || ltv > 10000n || (debt === 0n) !== (health === maxUint256))
    throw Error();
  return { address, block, collateral, debt, available, threshold, ltv, health };
}

export type Position = Awaited<ReturnType<typeof readPosition>>;
