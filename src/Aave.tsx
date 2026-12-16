import { useEffect, useRef, useState } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { Brand, Mountain, Pixel } from "./Alpine";
import { type Position, pool, provider, readPosition, WrongNetwork } from "./basePosition";
import { decimal } from "./network";
import "./aave.css";

const WAD = 10n ** 18n;
const percent = (value: bigint) => decimal(value, 2) + "%";
const money = (value: bigint) =>
  value > 0n && value < 1_000_000n ? "< $0.01" : "$" + decimal(value, 8);

export function AaveLink() {
  return (
    <a className="aave-entry" href="#/aave">
      Check an Aave V3 position on Base <Pixel name="arrow" />
    </a>
  );
}

function Results({ position: p }: { position: Position }) {
  const debt = p.debt > 0n;
  const danger = debt && p.health < WAD;
  const boundary = debt && p.health === WAD;
  const factor = !debt
    ? "No debt"
    : p.health > WAD && p.health < WAD + 10n ** 14n
      ? "> 1.0000"
      : decimal(p.health, 18, 4);
  const ratio = p.collateral ? (p.debt * 10000n) / p.collateral : undefined;
  return (
    <section className="aave-result" aria-label="Account snapshot">
      <div className="row snapshot">
        <h2>Account snapshot</h2>
        <a href={"https://basescan.org/block/" + p.block} target="_blank" rel="noreferrer">
          Block {String(p.block)} <Pixel name="up" />
        </a>
      </div>
      <p className="checked-address">{p.address}</p>
      <div className="halves">
        <section className={"panel health-readout" + (danger || boundary ? " caution" : "")}>
          <h3>Health factor</h3>
          <strong className="big">{factor}</strong>
          <p>
            {!debt
              ? p.collateral
                ? "Aave reports collateral and no outstanding debt."
                : "Aave reports no collateral or debt. Supplies outside collateral are excluded."
              : danger
                ? "Below 1.00. This position may be liquidated."
                : boundary
                  ? "At the liquidation boundary. A drop below 1.00 can trigger liquidation."
                  : "Above the 1.00 liquidation boundary at this block. Prices and interest can change the result."}
          </p>
          {ratio !== undefined && (
            <>
              <div className="loan-scale" aria-hidden="true">
                <i style={{ width: Number(ratio > 10000n ? 10000n : ratio) / 100 + "%" }} />
                <span style={{ left: Number(p.threshold) / 100 + "%" }} />
              </div>
              <div className="axis-labels">
                <span>
                  Current LTV <b>{percent(ratio)}</b>
                </span>
                <span>
                  Liquidation threshold <b>{percent(p.threshold)}</b>
                </span>
              </div>
            </>
          )}
        </section>
        <section className="panel totals">
          <h3>Position in USD</h3>
          <dl>
            <div>
              <dt>Collateral</dt>
              <dd>{money(p.collateral)}</dd>
            </div>
            <div>
              <dt>Outstanding debt</dt>
              <dd>{money(p.debt)}</dd>
            </div>
            <div>
              <dt>Remaining borrowing power</dt>
              <dd>{money(p.available)}</dd>
            </div>
            <div>
              <dt>Maximum LTV</dt>
              <dd>{p.collateral ? percent(p.ltv) : "—"}</dd>
            </div>
          </dl>
          <p>
            Pool liquidity and reserve limits can further restrict borrowing. Check again for a new
            snapshot.
          </p>
        </section>
      </div>
    </section>
  );
}

export function AaveView({ home }: { home: () => void }) {
  const [value, setValue] = useState("");
  const [failure, setFailure] = useState("");
  const [position, setPosition] = useState<Position>();
  const [pending, setPending] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  function edit(next: string) {
    controller.current?.abort();
    controller.current = null;
    setValue(next);
    setPosition(undefined);
    setFailure("");
    setPending(false);
  }
  async function check() {
    if (pending) return;
    const input = value.trim();
    setPosition(undefined);
    if (!isAddress(input) || input === zeroAddress) {
      setFailure(
        "Enter a nonzero, 42-character Base address beginning with 0x. Check uppercase and lowercase letters.",
      );
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    setFailure("");
    try {
      const result = await readPosition(getAddress(input), request.signal);
      if (!request.signal.aborted) setPosition(result);
    } catch (e) {
      if (!request.signal.aborted)
        setFailure(
          e instanceof WrongNetwork
            ? "The provider is not on Base mainnet. No address was sent."
            : "Could not read the Aave pool. The provider may be busy. Try again in a moment.",
        );
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  return (
    <div className="app inspector">
      <Mountain compact />
      <header className="wrap row inspector-bar">
        <Brand home={home} />
        <button className="link" onClick={home}>
          Back to home <Pixel name="arrow" />
        </button>
      </header>
      <main className="wrap">
        <div className="title">
          <h1>Position check</h1>
          <p>Aave V3 · Base mainnet · Read only</p>
        </div>
        <form
          className="panel lookup"
          onSubmit={(event) => {
            event.preventDefault();
            void check();
          }}
        >
          <label htmlFor="base-account">Public wallet address</label>
          <div className="lookup-field">
            <input
              id="base-account"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="lookup-privacy"
              placeholder="0x…"
              value={value}
              onChange={(e) => edit(e.target.value)}
            />
            {value && (
              <button className="link" type="button" onClick={() => edit("")}>
                Clear
              </button>
            )}
            <button type="submit" className="primary" disabled={pending || !provider}>
              {pending ? "Checking…" : position ? "Refresh position" : "Check position"}{" "}
              <Pixel name="arrow" />
            </button>
          </div>
          <p id="lookup-privacy">
            {provider ? (
              <>
                Checking sends this address to <b>{provider}</b>. No wallet connection or signature is
                needed.
              </>
            ) : (
              "The Base provider is unavailable. Check the site configuration."
            )}
          </p>
          {failure && (
            <p className="warning" role="alert">
              {failure}
            </p>
          )}
        </form>
        <div aria-live="polite">{position && <Results position={position} />}</div>
        {!position && (
          <section aria-label="Reading the results" className="risk-guide">
            <div>
              <h2>Collateral and debt</h2>
              <p>
                See what backs the loan and how much the account owes across Aave V3 reserves on Base.
              </p>
            </div>
            <div>
              <h2>Health factor</h2>
              <p>
                Below 1.00, a position may be liquidated. Accounts without debt have no health factor to
                track.
              </p>
            </div>
            <div>
              <h2>Loan to value</h2>
              <p>
                Compare debt as a share of collateral with the account’s weighted liquidation threshold.
              </p>
            </div>
          </section>
        )}
        <footer className="row">
          <a
            href={"https://basescan.org/address/" + pool + "#readProxyContract"}
            target="_blank"
            rel="noreferrer"
          >
            Aave V3 pool <Pixel name="up" />
          </a>
          <a href="https://aave.com/help/borrowing/liquidations" target="_blank" rel="noreferrer">
            Liquidation guide <Pixel name="up" />
          </a>
        </footer>
      </main>
    </div>
  );
}
