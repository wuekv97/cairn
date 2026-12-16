import { useState } from "react";
import { type Address, formatUnits } from "viem";
import { Mountain } from "./Alpine";
import { useProviders } from "./discovery";
import { fieldnet, Modal, short, type useWallet } from "./network";

type Wallet = ReturnType<typeof useWallet>;
export function GasBalance({
  address,
  balance,
  refresh,
}: {
  address: Address;
  balance?: bigint;
  refresh: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [hash, setHash] = useState("");
  const [error, setError] = useState("");
  const eligible = fieldnet && balance !== undefined && balance < 10n ** 15n;
  async function claim() {
    if (!eligible || pending || hash) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/faucet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json();
      if (!response.ok || typeof result?.hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(result.hash)) {
        setError(
          response.status === 429
            ? "Test gas limit reached. Try again later."
            : "Could not request test gas. Check this account’s balance and try again later.",
        );
        return;
      }
      setHash(result.hash);
      refresh();
    } catch {
      setError("Test gas request could not be confirmed. Check your balance before retrying.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="test-gas">
      <div className="row">
        <span>Gas balance</span>
        <strong>
          {balance === undefined
            ? "Unavailable"
            : formatUnits(balance, 18) + " " + (fieldnet ? "TETH" : "ETH")}
        </strong>
      </div>
      {eligible && !hash && (
        <button className="full" disabled={pending} onClick={claim}>
          {pending ? "Requesting test gas…" : "Get test gas"}
        </button>
      )}
      {eligible && !hash && (
        <small>Request 0.02 TETH for this address. Test gas has no monetary value.</small>
      )}
      {hash && (
        <small role="status">
          Test gas request submitted · <span title={hash}>{short(hash)}</span>
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {!fieldnet && balance === 0n && <small>You need Base Sepolia test ETH for network fees.</small>}
    </div>
  );
}
export function TestWallet({
  wallet: w,
  network,
  balance,
  refresh,
  close,
  browse,
  proceed,
}: {
  wallet: Wallet;
  network: string;
  balance?: bigint;
  refresh: () => void;
  close: () => void;
  browse: () => void;
  proceed: () => void;
}) {
  const choices = useProviders();
  return (
    <Modal title={w.address ? "Connected wallet" : "Connect wallet"} close={close} busy={!!w.pending}>
      {w.address ? (
        <>
          <p className="hash">{w.address}</p>
          <p>{network} · Test assets only</p>
          <GasBalance key={w.address} address={w.address} balance={balance} refresh={refresh} />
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
            Connect on {network} to mint test tokens and try the market. Your wallet may ask to{" "}
            {fieldnet ? "add or switch networks" : "switch networks"}.
          </p>
          {choices.map(({ name, provider, id }) => (
            <button
              key={id}
              disabled={!!w.pending}
              className="primary full wallet-choice"
              onClick={async () => {
                if (await w.connect(true, provider)) proceed();
              }}
            >
              {name}
            </button>
          ))}
          {!choices.length && (
            <p>
              No browser wallet detected. Use a wallet browser or explore the market without connecting.
            </p>
          )}
          <button className="full" disabled={!!w.pending} onClick={browse}>
            Continue without wallet
          </button>
        </>
      )}
      {w.status}
    </Modal>
  );
}
