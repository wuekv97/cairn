import { useEffect, useRef, useState } from "react";
import { type Address, formatUnits, getAddress, isAddress, zeroAddress } from "viem";
import { Mountain } from "./Alpine";
import { Modal } from "./network";

export const hosted = import.meta.env.VITE_WALLET_READONLY === "true";

// This provider capability is deliberately narrower than a wallet client.
type Request =
  | { method: "eth_requestAccounts" | "eth_chainId" }
  | { method: "eth_getBalance"; params: [Address, "latest"] };
type Provider = {
  request(request: Request): Promise<unknown>;
  on?(event: string, handler: (value: unknown) => void): void;
  removeListener?(event: string, handler: (value: unknown) => void): void;
};
type Choice = { provider: Provider; name: string };
type Account = Choice & { address: Address };
type Funds = { network: string; balance: string };
function selected(values: unknown) {
  const first = Array.isArray(values) ? values[0] : undefined;
  return typeof first === "string" && isAddress(first, { strict: false }) && first !== zeroAddress
    ? getAddress(first)
    : undefined;
}
function quantity(input: unknown) {
  if (typeof input !== "string" || !/^0x[0-9a-f]{1,64}$/i.test(input)) throw Error();
  return BigInt(input);
}
const chains: Record<string, [string, string]> = {
  "1": ["Ethereum", "ETH"],
  "10": ["Optimism", "ETH"],
  "137": ["Polygon", "POL"],
  "56": ["BNB Chain", "BNB"],
  "8453": ["Base", "ETH"],
  "42161": ["Arbitrum One", "ETH"],
  "43114": ["Avalanche", "AVAX"],
  "11155111": ["Sepolia", "ETH"],
  "84532": ["Base Sepolia", "ETH"],
  "31337": ["Local EVM", "ETH"],
};

export function useReadWallet() {
  const [account, setAccount] = useState<Account>();
  const [funds, setFunds] = useState<Funds>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const epoch = useRef(0);

  function change(next?: Account) {
    ++epoch.current;
    setAccount(next);
    setFunds(undefined);
    setError("");
    setBusy(false);
  }
  async function connect(choice: Choice) {
    if (busy) return false;
    const token = ++epoch.current;
    setBusy(true);
    setError("");
    try {
      const address = selected(await choice.provider.request({ method: "eth_requestAccounts" }));
      if (token !== epoch.current) return false;
      if (!address) throw Error();
      change({ ...choice, address });
      return true;
    } catch {
      if (token === epoch.current) {
        setError("Connection declined or unavailable. Choose a wallet to retry or preview without one.");
        setBusy(false);
      }
      return false;
    }
  }
  async function refresh() {
    if (!account) return;
    const token = ++epoch.current;
    const { provider, address } = account;
    setFunds(undefined);
    let network = "Network unavailable";
    try {
      const id = String(quantity(await provider.request({ method: "eth_chainId" })));
      if (token !== epoch.current) return;
      const chain = chains[id];
      network = chain?.[0] ?? "Chain " + id;
      const amount = quantity(
        await provider.request({ method: "eth_getBalance", params: [address, "latest"] }),
      );
      if (token !== epoch.current) return;
      const balance = chain ? formatUnits(amount, 18) + " " + chain[1] : String(amount) + " base units";
      setFunds({ network, balance });
    } catch {
      if (token === epoch.current) setFunds({ network, balance: "Unavailable" });
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: reading once per account is intentional
  useEffect(() => {
    if (!account) return;
    const provider = account.provider;
    const disconnect = () => change();
    const accounts = (values: unknown) => {
      const address = selected(values);
      change(address ? { ...account, address } : undefined);
    };
    const network = () => void refresh();
    provider.on?.("accountsChanged", accounts);
    provider.on?.("chainChanged", network);
    provider.on?.("disconnect", disconnect);
    void refresh();
    return () => {
      ++epoch.current;
      provider.removeListener?.("accountsChanged", accounts);
      provider.removeListener?.("chainChanged", network);
      provider.removeListener?.("disconnect", disconnect);
    };
  }, [account]);
  return {
    address: account?.address,
    account,
    funds,
    connect,
    refresh,
    busy,
    error,
    disconnect: () => change(),
    clear: () => setError(""),
    pending: "",
    notice: "",
    status: null,
  };
}

type Reader = ReturnType<typeof useReadWallet>;

export function NativeBalance({ wallet }: { wallet: Reader }) {
  return (
    <dl className="native-account">
      <div>
        <dt>Network</dt>
        <dd>{wallet.funds?.network ?? "Reading…"}</dd>
      </div>
      <div>
        <dt>Native balance</dt>
        <dd>{wallet.funds?.balance ?? "Reading…"}</dd>
      </div>
    </dl>
  );
}

export function WalletPicker({
  wallet: w,
  close,
  proceed,
}: {
  wallet: Reader;
  close: () => void;
  proceed: (sample: boolean) => void;
}) {
  const [choices, setChoices] = useState<(Choice & { id: number })[]>([]);
  useEffect(() => {
    let nextID = 0;
    function add(provider: Provider | undefined, name: string) {
      if (!provider || typeof provider.request !== "function") return;
      const id = ++nextID;
      setChoices((list) => [...list.filter((c) => c.provider !== provider), { provider, name, id }]);
    }
    function announce(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (typeof detail?.info?.name === "string" && detail.info.name.trim())
        add(detail.provider, detail.info.name.trim().slice(0, 60));
    }
    window.addEventListener("eip6963:announceProvider", announce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    if (window.ethereum)
      setChoices((list) =>
        list.length ? list : [{ id: 0, name: "Browser wallet", provider: window.ethereum as Provider }],
      );
    return () => window.removeEventListener("eip6963:announceProvider", announce);
  }, []);
  return (
    <Modal
      title={w.address ? "Connected wallet" : "Connect wallet"}
      close={() => {
        if (w.busy) w.disconnect();
        close();
      }}
    >
      {w.address ? (
        <>
          <p className="hash">{w.address}</p>
          <NativeBalance wallet={w} />
          <p>The balance comes from {w.account?.name}. The sample account is separate.</p>
          <button className="full" onClick={() => void w.refresh()}>
            Refresh balance
          </button>
          <button
            className="full"
            onClick={() => {
              w.disconnect();
              close();
            }}
          >
            Disconnect
          </button>
        </>
      ) : (
        <>
          <div className="wallet-art">
            <Mountain compact />
          </div>
          <p>
            Read your address, network and native balance. No signatures, network switches or
            transactions.
          </p>
          {choices.map(({ name, provider, id }) => (
            <button
              className="primary full wallet-choice"
              key={id}
              disabled={w.busy}
              onClick={async () => {
                if (await w.connect({ name, provider })) proceed(false);
              }}
            >
              {name}
            </button>
          ))}
          {!choices.length && (
            <p>
              No browser wallet detected. Open this site in your wallet browser or explore the sample.
            </p>
          )}
          {w.busy && <p role="status">Choose an account in your wallet…</p>}
          {w.error && (
            <p className="warning" role="alert">
              {w.error}
            </p>
          )}
          <button className="full" disabled={w.busy} onClick={() => proceed(true)}>
            Preview without wallet
          </button>
        </>
      )}
    </Modal>
  );
}
