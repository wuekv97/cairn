import { X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type Address,
  BaseError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  type EIP1193Provider,
  formatUnits,
  getAddress,
  type Hex,
  http,
  isAddress,
  parseUnits,
  toHex,
  zeroAddress,
} from "viem";
import { baseSepolia } from "viem/chains";
import { fieldnetId, fieldnetName, fieldnetWalletUrl } from "./deployment";

export const liveTestnet = import.meta.env.VITE_LIVE_TESTNET === "true";
export const fieldnet = import.meta.env.VITE_FIELDNET === "true";

declare const __CAIRN_RPC__: string;
declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}
export function network(id: number, localId: number, port: number, rpc?: string) {
  if (import.meta.env.VITE_WALLET_READONLY === "true") throw Error("Read-only build.");
  const local = !liveTestnet && id === localId;
  const url = liveTestnet ? __CAIRN_RPC__ : local ? "http://127.0.0.1:" + port : rpc;
  const chain = fieldnet
    ? defineChain({
        id: fieldnetId,
        name: fieldnetName,
        nativeCurrency: { name: "Test Ether", symbol: "TETH", decimals: 18 },
        rpcUrls: { default: { http: [fieldnetWalletUrl] } },
      })
    : local
      ? defineChain({
          id,
          name: "Anvil",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: { default: { http: [url!] } },
        })
      : baseSepolia;
  if (chain.id !== id) throw Error("Unsupported chain. Check deployment.json.");
  const client = createPublicClient({
    chain,
    ccipRead: false,
    transport: http(url, {
      timeout: 8500,
      retryCount: 1,
      batch: { batchSize: 12 },
      fetchOptions: { redirect: "error", credentials: "omit", cache: "no-store" },
    }),
    pollingInterval: liveTestnet ? 1800 : 500,
    cacheTime: 0,
  });
  const demo = !liveTestnet && local && ["127.0.0.1", "localhost"].includes(location.hostname);
  return { chain, client, demo };
}
export type Network = ReturnType<typeof network>;
export const short = (value: string) => value.slice(0, 6) + "…" + value.slice(-4);
export function decimal(value: bigint, decimals = 6, places = 2) {
  const [whole, fraction = ""] = formatUnits(value, decimals).split(".");
  const suffix = places ? "." + fraction.slice(0, places).padEnd(places, "0") : "";
  return BigInt(whole).toLocaleString("en-US") + suffix;
}
export function units(value: string, decimals = 6) {
  if (!new RegExp("^\\d{1,60}(?:\\.\\d{0," + decimals + "})?$").test(value))
    throw Error("Use a positive number with up to " + decimals + " decimal places.");
  return parseUnits(value, decimals);
}
export const message = (e: unknown) =>
  e instanceof BaseError
    ? e.shortMessage
    : e instanceof Error
      ? e.message
      : "Request failed. Check your connection.";
function unknownChain(e: unknown): boolean {
  let error = e;
  for (let i = 0; i < 6 && error && typeof error === "object"; i++) {
    if ("code" in error && error.code === 4902) return true;
    error = "cause" in error ? error.cause : null;
  }
  return false;
}
export function useWallet(net: Network, refresh: () => void) {
  const { client, chain, demo } = net;
  const [address, setAddress] = useState<Address>();
  const [provider, setProvider] = useState<EIP1193Provider>();
  // Increment synchronously on provider events so an old confirmation cannot
  // advance to a second signature after the account or chain changed.
  const epoch = useRef(0);
  const session = epoch.current;
  const running = useRef(false);
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [hash, setHash] = useState<Hex>();
  function clear() {
    setError("");
    setNotice("");
    setHash(undefined);
  }

  function disconnect() {
    ++epoch.current;
    setAddress(undefined);
    setProvider(undefined);
    clear();
  }
  useEffect(() => {
    if (!provider) return;
    const reset = () => {
      ++epoch.current;
      setAddress(undefined);
      setProvider(undefined);
      setError("Wallet changed. Reconnect to continue.");
    };
    provider.on?.("accountsChanged", reset);
    provider.on?.("chainChanged", reset);
    provider.on?.("disconnect", reset);
    return () => {
      provider.removeListener?.("accountsChanged", reset);
      provider.removeListener?.("chainChanged", reset);
      provider.removeListener?.("disconnect", reset);
    };
  }, [provider]);
  async function connect(browser: boolean, selected?: EIP1193Provider) {
    if (import.meta.env.VITE_WALLET_READONLY === "true") throw Error("Read-only build.");
    if (running.current) return false;
    const token = ++epoch.current;
    running.current = true;
    clear();
    setPending("Choose an account in your wallet…");
    try {
      const injected = browser ? (selected ?? window.ethereum) : undefined;
      if (!injected && (browser || liveTestnet || !demo))
        throw Error("No browser wallet detected. Install an EIP-1193 wallet.");
      const wallet = createWalletClient({
        chain,
        transport: liveTestnet
          ? custom(injected!)
          : injected
            ? custom(injected)
            : http(chain.rpcUrls.default.http[0]),
      });
      const [account] = injected ? await wallet.requestAddresses() : await wallet.getAddresses();
      if (!account || !isAddress(account, { strict: false }) || account === zeroAddress)
        throw Error("Wallet returned no valid account.");
      if ((await wallet.getChainId()) !== chain.id) {
        setPending("Switch to " + chain.name + " in your wallet…");
        try {
          await wallet.switchChain({ id: chain.id });
        } catch (error) {
          if (!fieldnet || !injected || !unknownChain(error)) throw error;
          await wallet.addChain({ chain });
          if ((await wallet.getChainId()) !== chain.id) await wallet.switchChain({ id: chain.id });
        }
      }
      if ((await wallet.getChainId()) !== chain.id)
        throw Error("Switch your wallet to " + chain.name + ".");
      if (liveTestnet && (await wallet.getAddresses())[0]?.toLowerCase() !== account.toLowerCase())
        throw Error("Account changed. Reconnect to continue.");
      if (token !== epoch.current) return false;
      setProvider(injected);
      setAddress(getAddress(account));
      return true;
    } catch (e) {
      if (token === epoch.current) setError(message(e));
      return false;
    } finally {
      running.current = false;
      setPending("");
    }
  }
  function signer() {
    if (import.meta.env.VITE_WALLET_READONLY === "true") throw Error("Read-only build.");
    if (!address || (!provider && (liveTestnet || !demo)) || session !== epoch.current)
      throw Error("Connect a wallet to continue.");
    return createWalletClient({
      chain,
      account: address,
      transport: liveTestnet
        ? custom(provider!)
        : provider
          ? custom(provider)
          : http(chain.rpcUrls.default.http[0]),
    });
  }
  async function send(to: Address, data: Hex, label: string) {
    if (import.meta.env.VITE_WALLET_READONLY === "true") throw Error("Read-only build.");
    const wallet = signer();
    if ((await wallet.getChainId()) !== chain.id || (await client.getChainId()) !== chain.id)
      throw Error("Switch your wallet to " + chain.name + ".");
    const request = { account: wallet.account.address, to, data };
    setHash(undefined);
    setPending("Simulating " + label + "…");
    await client.call(request);
    const gas = await client.estimateGas(request);
    setPending("Confirm " + label + " in wallet…");
    const gasLimit = (gas * 12n) / 10n + 50000n;
    let tx: Hex;
    if (liveTestnet) {
      if (!provider || !address) throw Error("Reconnect your wallet.");
      const [accounts, id] = await Promise.all([wallet.getAddresses(), wallet.getChainId()]);
      if (
        session !== epoch.current ||
        accounts[0]?.toLowerCase() !== address.toLowerCase() ||
        id !== chain.id
      )
        throw Error("Wallet changed. Reconnect before confirming.");
      // Explicit provider, target chain and sender. The public RPC can only read.
      tx = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: address, to, data, gas: toHex(gasLimit), chainId: toHex(chain.id) }],
      });
    } else {
      tx = await wallet.sendTransaction({ ...request, gas: gasLimit });
    }
    setHash(tx);
    setPending("Pending " + label + " · " + short(tx));
    let superseded = false;
    const receipt = await client.waitForTransactionReceipt({
      hash: tx,
      timeout: 90000,
      onReplaced({ reason, transactionReceipt }) {
        if (reason !== "repriced") superseded = true;
        setHash(transactionReceipt.transactionHash);
      },
    });
    if (superseded)
      throw Error("Transaction cancelled or replaced. Check the winning receipt before retrying.");
    if (receipt.status !== "success")
      throw Error("Transaction reverted. Refresh balances and check limits.");
    if (session !== epoch.current)
      throw Error(
        "The transaction was confirmed, but the wallet changed. Check the receipt and reconnect.",
      );
    return receipt.transactionHash;
  }
  async function run(action: () => Promise<unknown>) {
    if (running.current) return false;
    running.current = true;
    clear();
    setPending("Preparing transaction…");
    try {
      await action();
      setNotice("Transaction confirmed");
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      running.current = false;
      setPending("");
      refresh();
    }
  }
  const status = (
    <div aria-live="polite">
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {pending && <p className="notice">{pending}</p>}
      {notice && (
        <div className="receipt">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" shapeRendering="crispEdges">
            <path d="M1 11h3v3h3v3h2v-3h3v-3h3V8h3V5h3V2h3v6h-3v3h-3v3h-3v3h-3v3H9v2H6v-3H3v-3H1Z" />
          </svg>
          <p>{notice}</p>
        </div>
      )}
      {hash && !pending && (
        <small className="hash">
          {chain.blockExplorers ? (
            <a href={chain.blockExplorers.default.url + "/tx/" + hash}>{hash}</a>
          ) : (
            hash
          )}
        </small>
      )}
    </div>
  );
  return { address, connect, disconnect, run, send, clear, pending, setPending, status, notice, signer };
}
export function useData<T>(read: () => Promise<T>, key: string, interval = 6000, revision = 0) {
  const [data, setData] = useState<{ key: string; value: T }>();
  const [failure, setFailure] = useState("");
  const [version, setVersion] = useState(0);
  const reader = useRef(read);
  reader.current = read;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and revision invalidate the last poll after a receipt
  useEffect(() => {
    if (interval === 0) return;
    let stopped = false,
      timer: number;
    let active = false;
    async function load() {
      if (active || stopped) return;
      active = true;
      try {
        const value = await reader.current();
        if (!stopped) {
          setData({ key, value });
          setFailure("");
        }
      } catch (e) {
        if (!stopped) setFailure(message(e));
      }
      active = false;
      if (!stopped && (!liveTestnet || !document.hidden)) timer = window.setTimeout(load, interval);
    }
    const restart = () => {
      clearTimeout(timer);
      if (!document.hidden) void load();
    };
    if (liveTestnet) {
      document.addEventListener("visibilitychange", restart);
      restart();
    } else void load();
    return () => {
      if (liveTestnet) document.removeEventListener("visibilitychange", restart);
      stopped = true;
      clearTimeout(timer);
    };
  }, [version, key, interval, revision]);
  return {
    data: data?.key === key ? data.value : undefined,
    failure,
    refresh: () => setVersion((x) => x + 1),
  };
}
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2 id="modal-title">{title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X size={19} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
