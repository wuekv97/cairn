import { isAddress, zeroAddress } from "viem";
import type { Deployment } from "./market";

export const fieldnetId = 827449;
export const fieldnetName = "Fieldnet Testnet";
export const fieldnetWalletUrl = "https://relayloom.app/rpc";

// Validate in the release build and again before constructing a browser client.
// Only public fields are copied. The release and its manifest must match.
export function liveManifest(value: unknown, fieldnet: boolean): Deployment & { mock: true } {
  const d = value as Deployment & { mock: true };
  const bad = () => {
    throw Error("Invalid live testnet deployment manifest.");
  };
  if (
    !d ||
    d.chainId !== (fieldnet ? fieldnetId : 84532) ||
    !Number.isSafeInteger(d.block) ||
    d.block < 0 ||
    d.mock !== true ||
    d.mockFeeds !== false ||
    d.demo !== zeroAddress ||
    d.unhealthy !== zeroAddress
  )
    bad();
  const {
    chainId,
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
    demo,
    unhealthy,
    mock,
    mockFeeds,
  } = d;
  const addresses = [pool, usdc, weth, wbtc, oracle, ethFeed, btcFeed, admin];
  if (
    !isAddress(uptime) ||
    addresses.some((a) => !isAddress(a) || a === zeroAddress) ||
    new Set(addresses.map((a) => a.toLowerCase())).size !== addresses.length
  )
    bad();
  return {
    chainId,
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
    demo,
    unhealthy,
    mock,
    mockFeeds,
  };
}

export function rpcUrl(setting: string | undefined, fieldnet: boolean) {
  const value = setting?.trim() || (fieldnet ? "/rpc" : "https://sepolia.base.org");
  if (value === "/rpc") return value;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1"
  )
    throw Error("Use /rpc or a public HTTPS RPC endpoint.");
  return url.href;
}
