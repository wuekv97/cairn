import "@fontsource-variable/dm-sans";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource-variable/newsreader/standard.css";
import "@fontsource-variable/newsreader/standard-italic.css";
import "@fontsource/jersey-10/latin-400.css";
import "./style.css";
import { AaveLink, AaveView } from "./Aave";
import { Brand, Coin, Mountain, Pixel } from "./Alpine";
import { Landing } from "./Landing";
import "./app.css";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Layers,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { formatUnits, zeroAddress } from "viem";
import { History, Meter, Pool, pct, usd } from "./Chart";
import { historyBlocks, marketSource, precision, type Source, symbols } from "./market";
import { decimal, fieldnet, liveTestnet, Modal, short, useData, useWallet } from "./network";
import { type Order, Ticket } from "./Order";
import { hosted, NativeBalance, useReadWallet, WalletPicker } from "./readWallet";
import { snapshot } from "./snapshot";
import { GasBalance, TestWallet } from "./TestWallet";
import "./hosted.css";

const pages = ["Overview", "Markets", "Portfolio", "Protocol"];
function currentPage() {
  if (location.hash === "#/aave") return "Aave";
  return pages.find((name) => location.hash === "#/" + name.toLowerCase()) ?? "Home";
}
function navigate(name: string) {
  if (name === "Home") location.hash = "home";
  else location.hash = "/" + name.toLowerCase();
  window.scrollTo({ top: 0, behavior: "instant" });
}
function CopyAddress({ value }: { value: string }) {
  const [status, update] = useState("");
  return (
    <button
      className="copy"
      aria-label={"Copy " + value}
      title={status || "Copy address"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          update("Copied");
        } catch {
          update("Select address to copy");
        }
        window.setTimeout(() => update(""), 2200);
      }}
    >
      {status === "Copied" ? <Check /> : <Copy />}
      {status && <span role="status">{status}</span>}
    </button>
  );
}

function LiveMarket({ s }: { s: Source }) {
  const [version, setVersion] = useState(0);
  const wallet = useWallet(s.net, () => setVersion((x) => x + 1));
  return <App s={s} w={wallet} version={version} />;
}
function HostedMarket() {
  const wallet = useReadWallet();
  return <App w={wallet} version={0} />;
}
type Session =
  | { s: Source; w: ReturnType<typeof useWallet>; version: number }
  | { s?: undefined; w: ReturnType<typeof useReadWallet>; version: number };
function App({ s, w, version }: Session) {
  const d = hosted ? snapshot.deployment : s!.d;
  const net = s?.net;
  const reader = s ? undefined : w;
  const networkName = hosted ? "Snapshot" : net!.chain.name;
  const [sample, setSample] = useState(false);
  const [page, setPage] = useState(currentPage);
  const [modal, setModal] = useState<Order | "Wallet">();
  const {
    data: dynamic,
    refresh,
    failure,
  } = useData(
    () => s!.load(w.address),
    String(w.address),
    hosted || page === "Aave" ? 0 : liveTestnet ? (page === "Home" ? 15000 : 5000) : 6000,
    version,
  );
  const m = hosted ? snapshot.sample : dynamic;
  const [intent, setIntent] = useState<Order>();
  const [networkOpen, setNetworkOpen] = useState(false);
  function open(order: Order | "Wallet") {
    if (hosted && order !== "Wallet") {
      if (order.action === "Faucet") return;
      setModal(order);
      return;
    }
    setIntent(!w.address && order !== "Wallet" ? order : undefined);
    w.clear();
    setModal(w.address ? order : "Wallet");
  }
  const go = navigate;
  useEffect(() => {
    const update = () => {
      if (w.pending) {
        history.replaceState(null, "", "#/" + page.toLowerCase());
        return;
      }
      setNetworkOpen(false);
      setPage(currentPage());
      setModal(undefined);
      if (currentPage() !== "Home") window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [page, w.pending]);
  useEffect(() => {
    document.title = page === "Home" ? "Cairn" : page + " · Cairn";
  }, [page]);
  if (page === "Aave") return <AaveView home={() => go("Home")} />;
  const picker =
    liveTestnet && s && modal === "Wallet" ? (
      <TestWallet
        wallet={w}
        network={networkName}
        balance={dynamic?.native}
        refresh={refresh}
        close={() => setModal(undefined)}
        browse={() => {
          setModal(undefined);
          if (page === "Home") go("Overview");
        }}
        proceed={() => {
          setModal(intent);
          if (page === "Home") go("Overview");
        }}
      />
    ) : (
      hosted &&
      reader &&
      modal === "Wallet" && (
        <WalletPicker
          wallet={reader}
          close={() => setModal(undefined)}
          proceed={(preview) => {
            setSample(preview);
            setModal(undefined);
            if (page === "Home") go("Overview");
          }}
        />
      )
    );
  if (page === "Home")
    return (
      <>
        <Landing
          go={go}
          m={m}
          error={failure}
          refresh={refresh}
          wallet={
            liveTestnet
              ? {
                  network: networkName,
                  label: w.address ? short(w.address) : "Connect wallet",
                  open: () => open("Wallet"),
                }
              : hosted && reader
                ? {
                    date: new Date(snapshot.timestamp * 1000).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    }),
                    label: reader.address ? short(reader.address) : "Connect wallet",
                    open: () => open("Wallet"),
                  }
                : undefined
          }
        />
        {picker}
      </>
    );
  const showPosition = !!w.address || (hosted && sample);
  const historyOwner = hosted ? d.demo : w.address;
  const a = m?.account;
  const health = a ? (a.debt ? decimal(a.health, 18) : "∞") : "Unavailable";
  const account = w.address;
  const market = m?.market;
  const explorer = net?.chain.blockExplorers?.default.url;
  const positions = page === "Portfolio";
  return (
    <div className="app">
      <Mountain compact />
      <header className="mast">
        <div className="wrap">
          <Brand home={() => go("Home")} />
          <nav>
            {pages.map((p) => (
              <button key={p} aria-current={p === page ? "page" : undefined} onClick={() => go(p)}>
                {p}
              </button>
            ))}
          </nav>
          <div className="wallet">
            <button
              className="chain"
              aria-label={networkName + " network details"}
              onClick={() => setNetworkOpen(true)}
            >
              <i className={"led" + (hosted || !m || failure ? " off" : "")} />
              {networkName} <ChevronDown />
            </button>
            <button className="primary" onClick={() => open("Wallet")}>
              {account ? <span aria-hidden className="avatar" /> : <Wallet size={17} />}
              {account ? short(account) : "Connect wallet"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap" key={page}>
        <div className="title">
          <div>
            <h1>
              {page === "Overview"
                ? "Market overview"
                : positions
                  ? "Your portfolio"
                  : page === "Protocol"
                    ? "Protocol details"
                    : "Collateral markets"}
            </h1>
            {liveTestnet && <p className="test-mark">{networkName} · Test assets only</p>}
          </div>
          <div className="actions">
            <button className="primary" onClick={() => open({ action: "Supply" })}>
              <Pixel name="plus" /> Supply
            </button>
            <button onClick={() => open({ action: "Borrow" })}>
              <Pixel name="up" /> Borrow
            </button>
          </div>
        </div>
        {positions && <AaveLink />}
        {failure && (
          <p role="alert" className="warning">
            Could not refresh market data. {failure} <button onClick={refresh}>Retry</button>
          </p>
        )}
        {!m && !failure && <p role="status">Reading pool balances and price feeds…</p>}
        {market?.paused && (
          <p role="alert" className="warning">
            Emergency pause. Supply, borrowing and liquidation are suspended. You can still repay or add
            collateral.
          </p>
        )}
        {m && (!m.WETH.price || !m.WBTC.price) && (
          <p role="alert" className="warning">
            Price feed unavailable. Risk checks may block borrowing, redemption and liquidation.
          </p>
        )}
        {m && market && (
          <>
            {page === "Overview" && (
              <>
                <div className="split">
                  <History market={market} points={m.logs?.points} />
                  <Pool market={market} rates={m.rates} />
                </div>
              </>
            )}
            {positions &&
              (!showPosition ? (
                <section className="panel disconnected">
                  <img alt="" src="/mark.svg" width="48" />
                  <h2>{hosted ? "Connect to view your wallet" : "Connect to view your positions"}</h2>
                  <p>
                    {hosted
                      ? "Read your native balance or explore a separate sample account."
                      : "Inspect collateral, outstanding debt and available credit."}
                  </p>
                  <button className="primary" onClick={() => open("Wallet")}>
                    Connect wallet
                  </button>
                  {hosted && (
                    <button className="link" onClick={() => setSample(true)}>
                      Preview without wallet
                    </button>
                  )}
                </section>
              ) : (
                <>
                  {liveTestnet && account && (
                    <section className="panel native-wallet test-account">
                      <div>
                        <h2>Test wallet</h2>
                        <p className="hash">{account}</p>
                        <p>
                          Mint test tokens below. Supply USDC to provide liquidity, then deposit
                          collateral to borrow.
                        </p>
                      </div>
                      <GasBalance
                        key={account}
                        address={account}
                        balance={dynamic?.native}
                        refresh={refresh}
                      />
                    </section>
                  )}
                  {hosted && reader && (
                    <>
                      {reader.address && (
                        <section className="panel native-wallet">
                          <div>
                            <h2>Connected wallet</h2>
                            <p className="hash">{reader.address}</p>
                          </div>
                          <NativeBalance wallet={reader} />
                        </section>
                      )}
                      <div className="example-heading">
                        <h2>Sample position</h2>
                        <p>
                          Sample account {short(d.demo)} · These test amounts are separate from your
                          wallet.
                        </p>
                      </div>
                    </>
                  )}
                  <section className="halves positions">
                    <div className="panel">
                      <div className="row">
                        <h2>Loan balance</h2>
                        <button onClick={() => open({ action: "Repay" })}>Repay</button>
                      </div>
                      <strong className="big">{usd(m.debt)}</strong>
                      <dl>
                        {[
                          ["Accrued interest", usd(a?.interest)],
                          ["Collateral value", usd(a?.collateralValue)],
                          ["Borrowing capacity", usd(a?.capacity)],
                          ["Available to borrow", usd(a?.available)],
                          ["Liquidation threshold", usd(a?.threshold)],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <div className="panel health">
                      <h2>Health factor</h2>
                      <strong className="big">{health}</strong>
                      {a && <Meter value={a.health / 3n} mark={10n ** 18n / 3n} />}
                      <p>
                        Below 1.00, collateral may be liquidated. This value changes with prices and
                        interest.
                      </p>
                      <hr />
                      <div className="row">
                        <b>{usd(m.supplied)} supplied</b>
                        <button onClick={() => open({ action: "Withdraw" })}>Withdraw</button>
                      </div>
                    </div>
                  </section>
                  {!hosted && (
                    <div className="row sub mint">
                      <h2>Wallet · {usd(m.stable)} USDC</h2>
                      <div className="actions">
                        <button onClick={() => open({ action: "Faucet" })}>Mint test USDC</button>
                        {symbols.map((symbol) => (
                          <button key={symbol} onClick={() => open({ action: "Faucet", symbol })}>
                            Mint test {symbol}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ))}
            {page !== "Protocol" && (!positions || showPosition) && (
              <>
                {page !== "Markets" && (
                  <div className="row sub">
                    <h2>
                      {positions
                        ? hosted
                          ? "Sample collateral"
                          : "Your collateral"
                        : "Collateral assets"}
                    </h2>
                    {page === "Overview" && (
                      <button className="link" onClick={() => go("Markets")}>
                        View markets <Pixel name="arrow" />
                      </button>
                    )}
                  </div>
                )}
                <div className="assets">
                  <div className="asset heading">
                    <span>Asset</span>
                    <span>Oracle price</span>
                    <span>{positions ? (hosted ? "Sample deposits" : "Your deposits") : "Max LTV"}</span>
                    <span>{positions ? (hosted ? "Sample wallet" : "Wallet") : "Liquidation LTV"}</span>
                    <span>Bonus</span>
                  </div>
                  {symbols.map((symbol) => {
                    const r = m[symbol];
                    return (
                      <div key={symbol} className="asset">
                        <div className="currency">
                          <Coin symbol={symbol} />
                          <div>
                            <b>{symbol}</b>
                            <span>{symbol === "WETH" ? "Wrapped Ether" : "Wrapped Bitcoin"}</span>
                          </div>
                        </div>
                        <div>
                          <small>Oracle price</small>
                          {usd(r.price)}
                        </div>
                        <div>
                          <small>{positions ? "Deposited" : "Max LTV"}</small>
                          {positions ? (
                            formatUnits(r.deposited, precision[symbol])
                          ) : (
                            <span className="ltv">
                              {pct(r.risk.ltv)}
                              <Meter value={r.risk.ltv} mark={r.risk.threshold} />
                            </span>
                          )}
                        </div>
                        <div>
                          <small>
                            {positions ? (hosted ? "Sample wallet" : "Wallet") : "Liquidation LTV"}
                          </small>
                          {positions ? formatUnits(r.wallet, precision[symbol]) : pct(r.risk.threshold)}
                        </div>
                        <div>
                          <small>Bonus</small>
                          {pct(r.risk.bonus)}
                        </div>
                        <div className="actions">
                          {positions && (
                            <button onClick={() => open({ action: "Redeem", symbol })}>Redeem</button>
                          )}
                          <button onClick={() => open({ action: "Deposit", symbol })}>
                            Deposit
                            <Pixel name="plus" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {liveTestnet && page === "Overview" && showPosition && (
              <div className="market-start">
                <button className="link" onClick={() => go("Portfolio")}>
                  Open test wallet <Pixel name="arrow" />
                </button>
                <span>Get test tokens and check your gas balance.</span>
              </div>
            )}
            {page === "Overview" && showPosition && (
              <section className="summary panel">
                <div>
                  <span>{hosted ? "Sample supply" : "Your supply"}</span>
                  <strong>{usd(m.supplied)}</strong>
                </div>
                <div>
                  <span>{hosted ? "Sample loan" : "Your loan"}</span>
                  <strong>{usd(m.debt)}</strong>
                </div>
                <div>
                  <span>{hosted ? "Sample credit" : "Available to borrow"}</span>
                  <strong>{usd(a?.available)}</strong>
                </div>
                <div className="actions">
                  <button onClick={() => open({ action: "Withdraw" })}>
                    Withdraw <ArrowUpRight />
                  </button>
                  <button className="primary" onClick={() => go("Portfolio")}>
                    View portfolio <Pixel name="arrow" />
                  </button>
                </div>
              </section>
            )}
            {page === "Markets" && (
              <>
                <h2 className="sub">Exposure & liquidation</h2>
                <div className="halves">
                  {symbols.map((symbol) => (
                    <section className="panel exposure" key={symbol}>
                      <div className="row">
                        <h2>
                          <Coin symbol={symbol} />
                          {symbol} deposits
                        </h2>
                        <span className="label">
                          {m[symbol].risk.cap
                            ? pct((m[symbol].risk.total * 10n ** 18n) / m[symbol].risk.cap) + " of cap"
                            : "Cap closed"}
                        </span>
                      </div>
                      <Meter
                        value={
                          m[symbol].risk.cap
                            ? (m[symbol].risk.total * 10n ** 18n) / m[symbol].risk.cap
                            : 0n
                        }
                      />
                      <p>
                        {decimal(m[symbol].risk.total, precision[symbol], 5)} of{" "}
                        {formatUnits(m[symbol].risk.cap, precision[symbol])} {symbol}
                      </p>
                      <p>
                        {fieldnet ? "Coinbase spot price" : "Price"}{" "}
                        {m[symbol].price ? "valid" : "unavailable"} · Max age{" "}
                        {m[symbol].source[1] % 86400 === 0
                          ? m[symbol].source[1] / 86400 + " days"
                          : m[symbol].source[1] + " s"}
                      </p>
                      <button onClick={() => open({ action: "Liquidate", symbol })}>
                        Liquidate for {symbol}
                      </button>
                    </section>
                  ))}
                </div>
                <p>
                  Below a health factor of 1.00, anyone can repay debt in exchange for collateral. The
                  pool limits most liquidations to half the debt.
                </p>
              </>
            )}
            {page === "Protocol" && (
              <>
                <div className="split addresses">
                  <section className="panel">
                    <h2>
                      <Layers /> Deployment · {d.chainId}
                    </h2>
                    <dl>
                      {(
                        [
                          "pool",
                          "oracle",
                          "admin",
                          "usdc",
                          "weth",
                          "wbtc",
                          "ethFeed",
                          "btcFeed",
                          "uptime",
                        ] as const
                      ).map((key) => (
                        <div key={key}>
                          <dt>{key}</dt>
                          <dd className="hash">
                            {d[key] === zeroAddress ? (
                              "Disabled"
                            ) : explorer ? (
                              <a href={explorer + "/address/" + d[key]}>{d[key]}</a>
                            ) : (
                              <span>{d[key]}</span>
                            )}
                            {d[key] !== zeroAddress && <CopyAddress value={d[key]} />}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                  <section className="panel">
                    <h2>
                      <ShieldCheck /> Risk settings
                    </h2>
                    <dl>
                      {[
                        ["Supply cap", usd(market.supplyCap)],
                        ["Borrow cap", usd(market.borrowCap)],
                        ["Realized losses", usd(market.badDebt)],
                        ["Base APR", pct(m.rates.base)],
                        ["Utilization kink", pct(m.rates.kink)],
                        ["First slope", pct(m.rates.slope1)],
                        ["Second slope", pct(m.rates.slope2)],
                        ...symbols.map((symbol) => [
                          symbol + " feed",
                          m[symbol].price ? "Valid" : "Unavailable",
                        ]),
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {fieldnet && (
                      <p>
                        The operator relays ETH-USD and BTC-USD trades from Coinbase Exchange about every
                        30 seconds. The oracle checks the original trade timestamp and rejects prices
                        older than {m.WETH.source[1]} seconds.
                      </p>
                    )}
                    <p>Explore how utilization changes the APR in the pool’s rate model on Overview.</p>
                  </section>
                </div>
              </>
            )}
            {(page === "Protocol" ||
              (liveTestnet && page === "Overview") ||
              (positions && showPosition)) && (
              <>
                <h2 className="sub">{hosted ? "Sample transactions" : "Recent transactions"}</h2>
                <p>
                  Up to {page === "Overview" ? 5 : 30} pool events from the last{" "}
                  {historyBlocks.toLocaleString("en-US")} blocks
                  {liveTestnet ? " · Updates automatically" : ""}.
                </p>
                <section className="panel">
                  {!m.logs
                    ? "History unavailable."
                    : m.logs.activity
                        .filter(
                          (e) => !positions || e.user.toLowerCase() === historyOwner?.toLowerCase(),
                        )
                        .slice(0, page === "Overview" ? 5 : 30)
                        .map((e) => (
                          <div className="row event" key={e.hash + e.name}>
                            <b>{e.name}</b>
                            <span>
                              {decimal(e.amount, precision[e.symbol], 4)} {e.symbol}
                            </span>
                            <span>#{String(e.block)}</span>
                            <span className="hash" title={e.hash}>
                              {explorer ? (
                                <a href={explorer + "/tx/" + e.hash}>{short(e.hash)}</a>
                              ) : (
                                short(e.hash)
                              )}
                            </span>
                          </div>
                        ))}
                  {m.logs &&
                    !m.logs.activity.some(
                      (e) => !positions || e.user.toLowerCase() === historyOwner?.toLowerCase(),
                    ) &&
                    "No recent transactions."}
                </section>
              </>
            )}
            <footer className={hosted ? "row sample-footer" : "row"}>
              <button className="link" onClick={() => setNetworkOpen(true)}>
                {hosted ? "Snapshot · " : ""}Block {String(m.head)} <ChevronDown />
              </button>
              {hosted ? (
                reader?.address ? (
                  <button className="link" onClick={() => void reader.refresh()}>
                    <RefreshCw />
                    Refresh wallet
                  </button>
                ) : (
                  <span>Read only</span>
                )
              ) : (
                <button className="link" onClick={refresh}>
                  <RefreshCw />
                  Refresh
                </button>
              )}
            </footer>
          </>
        )}
      </main>
      {networkOpen && (
        <Modal title="Network" close={() => setNetworkOpen(false)}>
          <dl>
            <div>
              <dt>Network</dt>
              <dd>{hosted ? "Anvil snapshot" : networkName}</dd>
            </div>
            <div>
              <dt>Chain ID</dt>
              <dd>{d.chainId}</dd>
            </div>
            <div>
              <dt>{hosted ? "Captured block" : "Latest block"}</dt>
              <dd>{m ? String(m.head) : "Unavailable"}</dd>
            </div>
            <div>
              <dt>Price feeds</dt>
              <dd>
                {d.mockFeeds ? "Simulated" : fieldnet ? "Coinbase Exchange via operator" : "Chainlink"}
              </dd>
            </div>
          </dl>
          {hosted ? (
            <p>
              Captured on{" "}
              {new Date(snapshot.timestamp * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC.
              Rates, test balances and activity are fixed at this block. Only your connected wallet’s
              native balance is read from its network. Signing and transactions are disabled.
            </p>
          ) : (
            <p>
              Only test tokens are supported. They have no monetary value.{" "}
              {fieldnet &&
                "Fieldnet is a privately operated test network. Its operator publishes the latest Coinbase Exchange trades onchain."}
            </p>
          )}
          <button
            className="full"
            onClick={() => {
              setNetworkOpen(false);
              go("Protocol");
            }}
          >
            View contracts <Pixel name="arrow" />
          </button>
        </Modal>
      )}
      {picker}
      {modal && !((hosted || liveTestnet) && modal === "Wallet") && (
        <Modal
          busy={!!w.pending}
          close={() => setModal(undefined)}
          title={
            modal === "Wallet"
              ? account
                ? "Connected wallet"
                : "Connect wallet"
              : modal.action + " " + (modal.symbol ?? "USDC")
          }
        >
          {modal === "Wallet" ? (
            !hosted &&
            !liveTestnet &&
            s &&
            (account ? (
              <>
                <div className="row address">
                  <span className="avatar" />
                  <p className="hash">{account}</p>
                  <CopyAddress value={account} />
                </div>
                <button
                  className="full"
                  onClick={() => {
                    w.disconnect();
                    setModal(undefined);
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
                  {s.net.demo
                    ? "This local market uses test tokens and simulated prices. Choose a wallet to continue."
                    : "Connect on Base Sepolia with test tokens only."}
                </p>
                {s.net.demo && (
                  <button
                    className="primary full"
                    onClick={async () => {
                      if (await w.connect(false)) setModal(intent);
                    }}
                  >
                    <img width="32" height="32" alt="" src="/mark.svg" />
                    Use local wallet
                  </button>
                )}
                <button
                  className="full"
                  onClick={async () => {
                    if (await w.connect(true)) setModal(intent);
                  }}
                >
                  <Wallet /> Browser wallet
                </button>
              </>
            ))
          ) : liveTestnet && !account && !w.pending ? (
            <p>Wallet disconnected. Reconnect to continue.</p>
          ) : liveTestnet && failure && !w.pending ? (
            <p role="alert">Market data is unavailable. Refresh before continuing.</p>
          ) : liveTestnet && !m && !w.pending ? (
            <p role="status">Reading your balances…</p>
          ) : (
            !w.notice &&
            m && (
              <Ticket live={s ? { source: s, wallet: w, refresh } : undefined} order={modal} state={m} />
            )
          )}
          {w.status}
          {w.notice && (
            <button className="primary full" onClick={() => setModal(undefined)}>
              Done
            </button>
          )}
        </Modal>
      )}
    </div>
  );
}
// A direct lookup never needs a market manifest. Once a demo is mounted its
// router keeps ownership of navigation, including the pending-transaction guard.
function Site() {
  const [page, setPage] = useState(currentPage);
  const [source, setSource] = useState<Source | null>();
  const standalone = import.meta.env.VITE_READ_ONLY === "true";
  useEffect(() => {
    if (source) return;
    function update() {
      setPage(currentPage());
      if (currentPage() === "Aave") window.scrollTo({ top: 0, behavior: "instant" });
    }
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [source]);
  useEffect(() => {
    if (standalone || source !== undefined || page === "Aave") return;
    const controller = new AbortController();
    fetch("/deployment.json", {
      cache: "no-store",
      signal: controller.signal,
      credentials: "omit",
      redirect: "error",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (
          !liveTestnet &&
          d.chainId === 31337 &&
          !["127.0.0.1", "localhost"].includes(location.hostname)
        )
          throw Error();
        return marketSource(d);
      })
      .then((s) => {
        if (!controller.signal.aborted) setSource(s);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSource(null);
      });
    return () => controller.abort();
  }, [source, page]);
  useEffect(() => {
    if (!source) document.title = page === "Aave" ? "Aave V3 position check · Cairn" : "Cairn";
  }, [source, page]);
  if (!standalone && source) return <LiveMarket s={source} />;
  if (page === "Aave") return <AaveView home={() => navigate("Home")} />;
  if (liveTestnet && source === null)
    return (
      <main className="wrap unavailable">
        <Brand home={() => location.reload()} />
        <h1>Market unavailable</h1>
        <p role="alert">This release could not verify its testnet deployment. Reload to try again.</p>
        <button className="primary" onClick={() => location.reload()}>
          Retry
        </button>
        <AaveLink />
      </main>
    );
  if (standalone || source === null) return <Landing go={navigate} standalone />;
  return (
    <main className="wrap">
      <p role="status">Opening Cairn…</p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(hosted ? <HostedMarket /> : <Site />);
