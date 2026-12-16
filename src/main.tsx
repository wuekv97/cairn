import "@fontsource-variable/dm-sans";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./style.css";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Layers,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { formatUnits, zeroAddress } from "viem";
import { Gauge, History, pct, usd } from "./Chart";
import { type AssetSymbol, marketSource, precision, type Source, symbols } from "./market";
import { decimal, Modal, message, short, useData, useWallet } from "./network";
import { type Order, Ticket } from "./Order";

const pages = ["Overview", "Markets", "Portfolio", "Protocol"];
function Coin({ symbol }: { symbol: AssetSymbol | "USDC" }) {
  return (
    <span aria-hidden className={"coin " + symbol}>
      {symbol === "WETH" ? (
        <svg aria-hidden="true" width="22" height="28" viewBox="0 0 20 30" fill="white">
          <path d="M10 1 1 16l9 5 9-5Z" />
          <path d="M1 18l9 11 9-11-9 5Z" />
          <path d="M10 1v20l9-5Z" fill="#b5c5fd" />
        </svg>
      ) : symbol === "WBTC" ? (
        "₿"
      ) : (
        "$"
      )}
    </span>
  );
}
function App({ s }: { s: Source }) {
  const { d, net } = s;
  const [page, setPage] = useState(pages[0]);
  const [modal, setModal] = useState<Order | "Wallet">();
  const [version, setVersion] = useState(0);
  const w = useWallet(net, () => setVersion((x) => x + 1));
  const {
    data: m,
    refresh,
    failure,
  } = useData(() => s.load(w.address), String(w.address), 6000, version);
  function open(order: Order | "Wallet") {
    w.clear();
    setModal(w.address ? order : "Wallet");
  }
  function go(name: string) {
    setPage(name);
    window.scrollTo(0, 0);
  }
  const a = m?.account;
  const health = a ? (a.debt ? decimal(a.health, 18) : "∞") : "Unavailable";
  const account = w.address;
  const market = m?.market;
  const explorer = net.chain.blockExplorers?.default.url;
  const positions = page === "Portfolio";
  return (
    <>
      <header className="mast">
        <div className="wrap">
          <button className="logo" onClick={() => go("Overview")}>
            <img alt="" src="/mark.svg" />
            Cairn
          </button>
          <nav>
            {pages.map((p) => (
              <button key={p} aria-current={p === page ? "page" : undefined} onClick={() => go(p)}>
                {p}
              </button>
            ))}
          </nav>
          <div className="wallet">
            <span className="chain">
              <i />
              {net.demo ? "Local demo" : net.chain.name}
            </span>
            <button className="primary" onClick={() => open("Wallet")}>
              <Wallet size={17} />
              {account ? short(account) : "Connect wallet"}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="row title">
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
            <p>
              {net.chain.name} · Test assets{" "}
              {d.mockFeeds ? "and simulated prices · Local demo" : "with external price feeds"}
            </p>
          </div>
          <div className="actions">
            <button onClick={() => open({ action: "Supply" })}>
              <ArrowDownLeft />
              Supply
            </button>
            <button className="primary" onClick={() => open({ action: "Borrow" })}>
              Borrow
              <ArrowUpRight />
            </button>
          </div>
        </div>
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
                  <Gauge market={market} kink={m.rates.kink} />
                </div>
                <section className="summary">
                  <div className="currency">
                    <Coin symbol="USDC" />
                    <div>
                      <b>USDC</b>
                      <span>Liquidity pool</span>
                    </div>
                  </div>
                  <div>
                    <span>Total supplied</span>
                    <strong>{usd(market.supply)}</strong>
                  </div>
                  <div>
                    <span>Available liquidity</span>
                    <strong>{usd(market.cash)}</strong>
                  </div>
                  <div>
                    <span>Your supply</span>
                    <strong>{account ? usd(m.supplied) : "—"}</strong>
                  </div>
                  <button onClick={() => open({ action: "Withdraw" })}>
                    Withdraw <ArrowUpRight />
                  </button>
                </section>
              </>
            )}
            {positions &&
              (!account ? (
                <section className="panel">
                  <h2>Connect to view your positions</h2>
                  <p>Inspect collateral, outstanding debt and available credit.</p>
                  <button className="primary" onClick={() => open("Wallet")}>
                    Connect wallet
                  </button>
                </section>
              ) : (
                <>
                  <section className="split">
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
                    <div className="panel">
                      <h2>Health factor</h2>
                      <strong className="big">{health}</strong>
                      {a && (
                        <meter
                          min="0"
                          max="3"
                          low={1}
                          high={1.5}
                          optimum={3}
                          value={a.health > 3n * 10n ** 18n ? 3 : Number(a.health / 10n ** 14n) / 1e4}
                        />
                      )}
                      <p>
                        Below 1.00, anyone can liquidate your collateral. This value changes with prices
                        and interest.
                      </p>
                      <hr />
                      <div className="row">
                        <b>{usd(m.supplied)} supplied</b>
                        <button onClick={() => open({ action: "Withdraw" })}>Withdraw</button>
                      </div>
                    </div>
                  </section>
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
                </>
              ))}
            {page !== "Protocol" && (!positions || account) && (
              <>
                <div className="row sub">
                  <h2>{positions ? "Your collateral" : "Collateral assets"}</h2>
                  {page === "Overview" && (
                    <button className="link" onClick={() => go("Markets")}>
                      View markets <ArrowRight />
                    </button>
                  )}
                </div>
                <div className="assets">
                  <div className="asset heading">
                    <span>Asset</span>
                    <span>Oracle price</span>
                    <span>{positions ? "Your deposits" : "Max LTV"}</span>
                    <span>{positions ? "Wallet" : "Liquidation LTV"}</span>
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
                          {positions ? formatUnits(r.deposited, precision[symbol]) : pct(r.risk.ltv)}
                        </div>
                        <div>
                          <small>{positions ? "Wallet" : "Liquidation LTV"}</small>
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
                            <ChevronRight />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {page === "Markets" && (
              <>
                <h2 className="sub">Exposure & liquidation</h2>
                <div className="halves">
                  {symbols.map((symbol) => (
                    <section className="panel" key={symbol}>
                      <h2>{symbol} deposits</h2>
                      <p>
                        {decimal(m[symbol].risk.total, precision[symbol], 5)} of{" "}
                        {formatUnits(m[symbol].risk.cap, precision[symbol])} {symbol}
                      </p>
                      <p>
                        Price {m[symbol].price ? "valid" : "unavailable"} · Max age{" "}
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
                  Liquidations require a transaction from an external keeper. Below 1.00 health, the pool
                  allows up to half of the debt or full close for deep or small loans.
                </p>
              </>
            )}
            {page === "Protocol" && (
              <>
                <div className="split">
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
                              d[key]
                            )}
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
                    <p>Rates rise faster past the amber mark on the utilization gauge.</p>
                  </section>
                </div>
              </>
            )}
            {(page === "Protocol" || (positions && account)) && (
              <>
                <h2 className="sub">Recent transactions</h2>
                <p>Up to 30 events in the last 9,000 blocks.</p>
                <section className="panel">
                  {!m.logs
                    ? "History unavailable."
                    : m.logs.activity
                        .filter((e) => !positions || e.user.toLowerCase() === account?.toLowerCase())
                        .slice(0, 30)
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
                      (e) => !positions || e.user.toLowerCase() === account?.toLowerCase(),
                    ) &&
                    "No recent transactions."}
                </section>
              </>
            )}
            <footer className="row">
              <span>
                Block {String(m.head)} · {net.chain.name}
              </span>
              <button className="link" onClick={refresh}>
                <RefreshCw />
                Refresh
              </button>
            </footer>
          </>
        )}
      </main>
      {modal && (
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
            account ? (
              <>
                <p className="hash">{account}</p>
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
                <p>
                  {net.demo
                    ? "Use the seeded Anvil account for local transactions. No real funds are involved."
                    : "Connect your browser wallet on Base Sepolia."}
                </p>
                {net.demo && (
                  <button
                    className="primary full"
                    onClick={async () => {
                      if (await w.connect(false)) setModal(undefined);
                    }}
                  >
                    Use demo wallet
                  </button>
                )}
                <button
                  className="full"
                  onClick={async () => {
                    if (await w.connect(true)) setModal(undefined);
                  }}
                >
                  Browser wallet
                </button>
              </>
            )
          ) : (
            m && <Ticket source={s} order={modal} state={m} wallet={w} />
          )}
          {w.status}
        </Modal>
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
fetch("/deployment.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((d) => root.render(<App s={marketSource(d)} />))
  .catch((e) =>
    root.render(<main>Deployment unavailable. Run the deployment script and reload. {message(e)}</main>),
  );
