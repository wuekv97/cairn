import { ChevronDown, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { Coin, Pixel } from "./Alpine";
import type { Point, Snapshot } from "./market";
import { decimal, liveTestnet, Modal } from "./network";
export function pct(v: bigint) {
  if (v > 0n && v < 10n ** 12n) return "<0.0001%";
  return decimal(v, 16, v > 0n && v < 10n ** 14n ? 4 : 2) + "%";
}
export const usd = (v?: bigint) => (v === undefined ? "Unavailable" : "$" + decimal(v));
const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fields = { borrowed: "Total borrowed", supply: "Total supplied", cash: "Available liquidity" };
type Field = keyof typeof fields;
const WAD = 10n ** 18n;
const fmt = (v: bigint, step: bigint) => {
  for (const [prefix, exp] of [
    ["B", 15],
    ["M", 12],
    ["k", 9],
  ] as const) {
    const scale = 10n ** BigInt(exp);
    if (v >= scale && step >= scale / 100n)
      return (
        "$" +
        decimal(v, exp, step >= scale ? 0 : step >= scale / 10n ? 1 : 2).replace(/\.0+$/, "") +
        prefix
      );
  }
  return "$" + decimal(v, 6, step >= 1000000n ? 0 : step >= 10000n ? 2 : 6);
};
function ticks(low: bigint, high: bigint) {
  const delta = high - low;
  const goal = (delta + 3n) / 4n || 1n;
  const power = 10n ** BigInt(String(goal).length - 1);
  const step = ([1n, 2n, 3n, 4n, 5n, 6n, 8n, 10n].find((i) => power * i >= goal) ?? 10n) * power;
  const base = (low / step) * step;
  const count = Number((high - base + step - 1n) / step);
  return {
    floor: base,
    range: step * BigInt(Math.max(count, 2)),
    step,
    grid: Array.from({ length: Math.max(count, 2) + 1 }, (_, i) => base + step * BigInt(i)),
  };
}
export function History({ points, market }: { points?: Point[]; market: Snapshot["market"] }) {
  const [days, setDays] = useState(7);
  const [metric, choose] = useState<Field>("borrowed");
  const [hover, setHover] = useState<number>();
  const end = points?.at(-1)?.time ?? 0;
  const series = points?.filter((p) => end - p.time <= days * 86400 + 180) ?? [];
  const values = series.map((p) => (metric === "cash" ? p.supply - p.borrowed : p[metric]));
  const current = market[metric];
  const lo = values.reduce((a, b) => (a < b ? a : b), current);
  const hi = values.reduce((a, b) => (a > b ? a : b), current);
  const { floor, range, step, grid } = ticks(lo, hi);
  const t0 = series[0]?.time ?? 0;
  const x = (t: number) => (t - t0) / (end - t0 || 1);
  const y = (v: bigint) => 1 - Number(((v - floor) * 100000n) / range) / 100000;
  const line = series
    .map((p, i) => (i ? "L" : "M") + x(p.time) * 720 + " " + y(values[i]) * 188)
    .join(" ");
  const idx = hover !== undefined && series[hover] ? hover : series.length - 1;
  const focus = series[idx];
  const diff = values[0] && current - values[0];
  const diffType = diff < 0n ? "negative" : "positive";
  const ticksShown = liveTestnet && end - t0 < 600 ? 3 : days === 7 ? 8 : days === 1 ? 5 : 4;
  const dateTime = focus ? new Date(focus.time * 1000).toISOString().slice(11, 16) : "";
  return (
    <section className="plot panel">
      <div className="row">
        <div className="select-label">
          {fields[metric]} <ChevronDown size={16} />
          <select
            aria-label="Chart metric"
            value={metric}
            onChange={(e) => {
              choose(e.target.value as Field);
              setHover(undefined);
            }}
          >
            {Object.entries(fields).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="segment">
          {[1, 3, 7].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                setHover(undefined);
                setDays(n);
              }}
            >
              {n}D
            </button>
          ))}
        </div>
      </div>
      <div className="value-line">
        <strong className="big">{usd(current)}</strong>
        {diff !== undefined && !!values[0] && series.length > 1 && (
          <span className={diffType} title="Change since the first visible checkpoint">
            {diff < 0n ? <TrendingDown size={15} /> : <TrendingUp size={15} />}
            {diff < 0n ? "−" : "+"}
            {pct(((diff < 0n ? -diff : diff) * WAD) / values[0])}
          </span>
        )}
      </div>
      {series.length > 1 ? (
        <>
          <div className="graph">
            {grid.map((v) => (
              <div className="gridline" key={String(v)} style={{ top: y(v) * 100 + "%" }}>
                <span>{fmt(v, step)}</span>
              </div>
            ))}
            <svg
              viewBox="0 0 720 188"
              preserveAspectRatio="none"
              role="img"
              aria-label={
                fields[metric] +
                " at pool checkpoints from " +
                usd(values[0]) +
                " to " +
                usd(values.at(-1))
              }
            >
              <defs>
                <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#539d72" stopOpacity=".3" />
                  <stop offset="1" stopColor="#62af81" stopOpacity=".015" />
                </linearGradient>
                <pattern id="dots" width="7" height="7" patternUnits="userSpaceOnUse">
                  <path d="M0 0h1.7v1.7H0Z" fill="#488465" opacity=".27" />
                </pattern>
              </defs>
              <path d={line + " L720 188H0Z"} fill="url(#wash)" />
              <path d={line + " L720 188H0Z"} fill="url(#dots)" />
              <path
                d={line}
                fill="none"
                stroke="#146753"
                strokeWidth="2.35"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div
              className={"cursor" + (hover === undefined ? " idle" : "")}
              style={{ left: x(focus.time) * 100 + "%" }}
            >
              <span style={{ top: y(values[idx]) * 100 + "%" }} />
              {hover !== undefined && (
                <div
                  className="quote"
                  style={{ transform: "translateX(-" + x(focus.time) * 100 + "%)" }}
                >
                  <b>{usd(values[idx])}</b>
                  {date(focus.time)} · {dateTime} UTC
                </div>
              )}
            </div>
            <input
              aria-label={"Inspect " + fields[metric].toLowerCase()}
              type="range"
              min={0}
              max={series.length - 1}
              value={idx}
              aria-valuetext={usd(values[idx]) + " " + date(focus.time) + " " + dateTime + " UTC"}
              onChange={(e) => setHover(+e.target.value)}
              onBlur={() => setHover(undefined)}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") setHover(undefined);
              }}
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                const t = t0 + ((end - t0) * (e.clientX - box.x)) / box.width;
                setHover(
                  series.reduce(
                    (best, p, i) => (Math.abs(p.time - t) < Math.abs(series[best].time - t) ? i : best),
                    0,
                  ),
                );
              }}
            />
          </div>
          <div className="row axis">
            {Array.from({ length: ticksShown }, (_, i) => {
              const t = t0 + ((end - t0) * i) / (ticksShown - 1);
              return (
                <span key={t}>
                  {days === 1 || end - t0 < 86400
                    ? new Date(t * 1000).toISOString().slice(11, liveTestnet && end - t0 < 600 ? 19 : 16)
                    : date(t)}
                </span>
              );
            })}
          </div>
        </>
      ) : (
        <p>
          {points
            ? liveTestnet && !points.length
              ? "No pool activity yet. Mint test tokens in Portfolio, then supply USDC to start the market."
              : "Waiting for more pool checkpoints."
            : "History unavailable. Check your RPC log limits."}
        </p>
      )}
    </section>
  );
}
export function Meter({ value, mark }: { value: bigint; mark?: bigint }) {
  const amount = Number((value * 10000n) / WAD) / 100;
  return (
    <div className="meter" aria-hidden>
      <span style={{ width: Math.max(0, Math.min(100, amount)) + "%" }} />
      {mark !== undefined && <i style={{ left: Number((mark * 10000n) / WAD) / 100 + "%" }} />}
    </div>
  );
}
export function Pool({ market: m, rates }: { market: Snapshot["market"]; rates: Snapshot["rates"] }) {
  const [model, setModel] = useState(false);
  const [util, setUtil] = useState<bigint>();
  const u = util ?? m.utilization;
  const { base, kink, slope1, slope2 } = rates;
  const rate =
    u <= kink ? base + (u * slope1) / kink : base + slope1 + ((u - kink) * slope2) / (WAD - kink);
  return (
    <>
      <section className="pool panel">
        <div className="row">
          <h2>
            <Coin symbol="USDC" />
            USDC pool
          </h2>
          <button
            className="link"
            onClick={() => {
              setUtil(undefined);
              setModel(true);
            }}
          >
            Rate model <Pixel name="up" />
          </button>
        </div>
        <div className="rate-pair">
          <div>
            <span>Supply APR</span>
            <strong>{pct(m.supplyAPR)}</strong>
          </div>
          <div>
            <span>Borrow APR</span>
            <strong>{pct(m.borrowAPR)}</strong>
          </div>
        </div>
        <div className="utilization">
          <div className="row">
            <span>Utilization</span>
            <b>{pct(m.utilization)}</b>
          </div>
          <Meter value={m.utilization} mark={kink} />
        </div>
        <div className="row">
          <span>Total supplied</span>
          <b>{usd(m.supply)}</b>
        </div>
        <div className="row">
          <span>Available liquidity</span>
          <b>{usd(m.cash)}</b>
        </div>
      </section>
      {model && (
        <Modal title="Rate model" close={() => setModel(false)}>
          <p>
            The pool charges a variable rate. The orange marker shows where the slope changes at{" "}
            {pct(kink)} utilization.
          </p>
          <div className="row">
            <label htmlFor="utilization">Model utilization</label>
            <b>{pct(u)}</b>
          </div>
          <Meter value={u} mark={kink} />
          <input
            type="range"
            className="model-range"
            id="utilization"
            min={0}
            max={10000}
            step={1}
            value={Number(u / 10n ** 14n)}
            aria-valuetext={pct(u)}
            onChange={(e) => setUtil(BigInt(e.target.value) * 10n ** 14n)}
          />
          <dl>
            <div>
              <dt>Supply APR</dt>
              <dd>{pct((rate * u) / WAD)}</dd>
            </div>
            <div>
              <dt>Borrow APR</dt>
              <dd>{pct(rate)}</dd>
            </div>
          </dl>
          <button className="full" onClick={() => setUtil(undefined)}>
            Use current utilization · {pct(m.utilization)}
          </button>
        </Modal>
      )}
    </>
  );
}
