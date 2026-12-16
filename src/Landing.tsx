import { Minus, Pause, Play, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Brand, Coin, Grove, Mountain, Pixel } from "./Alpine";
import { pct, usd } from "./Chart";
import type { Snapshot } from "./market";
import { units } from "./network";
import "./landing.css";

const questions = [
  [
    "How much can I borrow?",
    "Multiply the market value of each deposit by its maximum loan-to-value ratio (LTV). The pool adds the results and subtracts your debt. Available cash and the borrow cap can limit your draw further.",
  ],
  [
    "Can I use real funds?",
    "No. This build uses freely mintable test assets with no backing. Prices on Anvil are simulated. No independent professional audit has been performed.",
  ],
  [
    "When can I withdraw my USDC?",
    "You can withdraw your share up to the pool’s available cash. If most cash is on loan, you may need to wait for repayments or new deposits. Bad debt can reduce the value of your shares.",
  ],
  [
    "What happens if collateral prices fall?",
    "A price drop can reduce your health factor. Below 1.00, a liquidator may repay some or all of your debt and claim collateral plus a bonus. Adding collateral or repaying debt improves your position.",
  ],
  [
    "Who controls the pool?",
    "The pool contract holds the assets. A fixed administrator can change rates, caps and collateral limits immediately or pause new borrowing. Repayments remain available during a pause.",
  ],
];
const periods = [30, 90, 365];
function Planner({ m, go }: { m?: Snapshot; go: (p: string) => void }) {
  const [borrow, setBorrow] = useState(false);
  const [value, setValue] = useState("10000");
  const [days, setDays] = useState(365);
  const apr = borrow ? m?.market.borrowAPR : m?.market.supplyAPR;
  let amount = 0n;
  try {
    amount = units(value);
  } catch {
    /* Keep intermediate keyboard values editable. */
  }
  const estimate =
    amount > 0n && apr !== undefined ? (amount * apr * BigInt(days)) / (365n * 10n ** 18n) : undefined;
  const valid = amount > 0n && amount <= 100_000_000_000_000n;
  return (
    <section className="estimate">
      <fieldset className="segment" aria-label="Interest direction">
        {["Supply", "Borrow"].map((kind, i) => (
          <button key={kind} aria-pressed={borrow === !!i} onClick={() => setBorrow(!!i)}>
            {kind}
          </button>
        ))}
      </fieldset>
      <div className="row">
        <label htmlFor="plan-amount">Amount</label>
        <span className="current-rate">
          {apr !== undefined ? pct(apr) + " APR" : "Rate unavailable"}
        </span>
      </div>
      <div className="amount-field">
        <input
          id="plan-amount"
          autoComplete="off"
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={!valid}
        />
        <Coin symbol="USDC" />
        USDC
      </div>
      {!valid && (
        <p role="alert">Enter a positive amount up to 100 million USDC, with up to 6 decimals.</p>
      )}
      <div className="row period">
        <span>Time horizon</span>
        <div className="actions">
          {periods.map((d) => (
            <button key={d} aria-pressed={d === days} onClick={() => setDays(d)}>
              {d === 365 ? "1 year" : d + " days"}
            </button>
          ))}
        </div>
      </div>
      <div className="row result">
        <span>Estimated interest {borrow ? "paid" : "earned"}</span>
        <strong aria-live="polite">{valid && estimate !== undefined ? usd(estimate) : "—"}</strong>
      </div>
      <p>
        Simple interest at the current rate, before fees and losses. The actual rate varies with demand.
      </p>
      <button className="primary full" onClick={() => go(borrow ? "Markets" : "Overview")}>
        {borrow ? "See collateral terms" : "View the pool"} <Pixel name="arrow" />
      </button>
    </section>
  );
}
export function Landing({
  go,
  m,
  error,
  refresh,
}: {
  go: (page: string) => void;
  m?: Snapshot;
  error?: string;
  refresh?: () => void;
}) {
  const market = m?.market;
  const [faq, setFaq] = useState<number>();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const sections = document.querySelectorAll(".reveal");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add("entered");
            observer.unobserve(entry.target);
          }
      },
      { threshold: 0.08 },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const launch = () => go("Overview");
  return (
    <div className="landing" id="home">
      <header className="wrap">
        <Brand
          home={() =>
            window.scrollTo({
              top: 0,
              behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
            })
          }
        />
        <nav aria-label="Explore Cairn">
          <a href="#market">Market</a>
          <a href="#guide">Calculator</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button className="primary launch" onClick={launch}>
          Launch app <Pixel name="up" />
        </button>
      </header>
      <main>
        <div className="vista">
          <Mountain paused={paused} />
          <div className="wrap">
            <h1>
              Onchain
              <br />
              <span className="lettering">
                <span>lending.</span>
                <svg
                  viewBox="0 0 48 12"
                  fill="currentColor"
                  aria-hidden="true"
                  shapeRendering="crispEdges"
                >
                  <path d="M0 0h2v10H0Z" />
                  <path fillRule="evenodd" d="M3 2h7v5H5v1h5v2H3ZM5 4v1h3V4Z" />
                  <path d="M11 2h7v8h-2V4h-3v6h-2Z" />
                  <path fillRule="evenodd" d="M19 2h5V0h2v10h-7ZM21 4v4h3V4Z" />
                  <path d="M27 0h2v2h-2ZM27 3h2v7h-2Z" />
                  <path d="M30 2h7v8h-2V4h-3v6h-2Z" />
                  <path fillRule="evenodd" d="M38 2h7v9h-1v1h-6v-2h5V9h-5ZM40 4v3h3V4Z" />
                  <path className="pixel-stop" d="M46 8h2v2h-2Z" />
                </svg>
              </span>
            </h1>
            <p>Supply USDC to earn interest, or use WETH and WBTC to borrow it.</p>
            <div className="actions">
              <button className="primary" onClick={launch}>
                Explore market <Pixel name="up" />
              </button>
              <a className="text-cta" href="#guide">
                How it works <Pixel name="down" />
              </a>
            </div>
          </div>
          <button
            className="motion"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? "Play landscape" : "Pause landscape"}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        </div>
        <section id="market" aria-label="Current USDC rates and collateral terms">
          <div className="wrap">
            {error && (
              <p className="warning" role="alert">
                {error} {refresh && <button onClick={refresh}>Retry</button>}
              </p>
            )}
            <dl className="figures">
              {[
                ["USDC supply APR", market && pct(market.supplyAPR)],
                ["USDC borrow APR", market && pct(market.borrowAPR)],
                ["WETH max LTV", m && pct(m.WETH.risk.ltv)],
                ["WBTC max LTV", m && pct(m.WBTC.risk.ltv)],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{v ?? "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <div id="guide" className="wrap editorial reveal">
          <section>
            <h2>
              How interest
              <br /> <em>works</em>
            </h2>
            <ol>
              <li>
                <div>
                  <h3>Supplying USDC</h3>
                  <p>
                    Borrowers pay interest into the pool. Your share grows as interest accrues. You can
                    withdraw up to the amount of cash available.
                  </p>
                </div>
              </li>
              <li>
                <div>
                  <h3>Borrowing USDC</h3>
                  <p>
                    The more USDC is on loan, the higher the rate. Interest adds to your debt and reduces
                    the margin before liquidation.
                  </p>
                </div>
              </li>
            </ol>
            <button className="link" onClick={() => go("Protocol")}>
              View protocol settings <Pixel name="up" />
            </button>
          </section>
          <Planner m={m} go={go} />
        </div>
        <section id="faq" className="reveal">
          <div className="wrap editorial">
            <div>
              <h2>Questions</h2>
            </div>
            <div className="answers">
              {questions.map(([q, a], i) => (
                <div key={q}>
                  <h3>
                    <button
                      aria-controls={"answer" + i}
                      aria-expanded={faq === i}
                      onClick={() => setFaq(faq === i ? undefined : i)}
                    >
                      {q} {faq === i ? <Minus /> : <Plus />}
                    </button>
                  </h3>
                  <p id={"answer" + i} hidden={faq !== i}>
                    {a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="end">
        <Grove />
        <div className="wrap row">
          <Brand home={() => window.scrollTo(0, 0)} />
          <div className="actions">
            <a href="#home">Back to top</a>
            <button onClick={launch}>
              Launch app <Pixel name="up" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
