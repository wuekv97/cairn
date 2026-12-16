import { useState } from "react";
import type { Point, Snapshot } from "./market";
import { decimal } from "./network";
export const pct = (v: bigint) => decimal(v, 16) + "%";
export const usd = (v?: bigint) => (v === undefined ? "Unavailable" : "$" + decimal(v));
const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export function History({ points, market }: { points?: Point[]; market: Snapshot["market"] }) {
  const [days, setDays] = useState(7);
  const [hover, setHover] = useState<number>();
  const end = points?.at(-1)?.time ?? 0;
  const series = points?.filter((p) => end - p.time <= days * 86400 + 180) ?? [];
  const values = series.map((p) => p.borrowed);
  const lo = values.reduce((a, b) => (a < b ? a : b), market.borrowed);
  const hi = values.reduce((a, b) => (a > b ? a : b), market.borrowed);
  const step = (hi - lo) / 4n + 1n;
  const floor = lo > step ? lo - step : 0n;
  const range = hi + step - floor;
  const t0 = series[0]?.time ?? 0;
  const x = (t: number) => 4 + (668 * (t - t0)) / (end - t0 || 1);
  const y = (v: bigint) => 174 - Number(((v - floor) * 16800n) / range) / 100;
  const line = series.map((p, i) => (i ? "L" : "M") + x(p.time) + " " + y(p.borrowed)).join(" ");
  const focus = hover === undefined ? undefined : series[hover];
  return (
    <section className="plot panel">
      <div className="row">
        <div>
          <span className="label">Total borrowed</span>
          <strong className="big">{usd(focus?.borrowed ?? market.borrowed)}</strong>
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
      {series.length > 1 ? (
        <>
          <div className="graph">
            <svg
              viewBox="0 0 680 185"
              preserveAspectRatio="none"
              role="img"
              aria-label={
                "Borrowed at pool checkpoints from " + usd(values[0]) + " to " + usd(values.at(-1))
              }
            >
              <defs>
                <pattern
                  id="stripes"
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(32)"
                >
                  <path d="M0 0V6" stroke="#90b29a" strokeWidth="2" opacity=".52" />
                </pattern>
              </defs>
              {[8, 63, 118, 173].map((v) => (
                <path key={v} d={"M0 " + v + "H680"} stroke="#d7dfd8" strokeDasharray="3 4" />
              ))}
              <path d={line + " L672 174 H4Z"} fill="url(#stripes)" />
              <path d={line} fill="none" stroke="#347254" strokeWidth="2.6" strokeLinejoin="round" />
              {focus && (
                <path d={"M" + x(focus.time) + " 0v174"} stroke="#739782" strokeDasharray="3 3" />
              )}
              <circle
                cx={x(focus?.time ?? end)}
                cy={y(focus?.borrowed ?? values.at(-1)!)}
                r="5"
                fill="#204c38"
                strokeWidth="2"
                stroke="white"
              />
            </svg>
            <input
              aria-label="Inspect historical borrowing"
              type="range"
              min={0}
              max={series.length - 1}
              value={hover ?? series.length - 1}
              onChange={(e) => setHover(+e.target.value)}
              onBlur={() => setHover(undefined)}
              onPointerLeave={() => setHover(undefined)}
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
            {[0, 1, 2, 3, 4].map((i) => {
              const t = t0 + ((end - t0) * i) / 4;
              return (
                <span key={t}>
                  {days === 1 ? new Date(t * 1000).toISOString().slice(11, 16) : date(t)}
                </span>
              );
            })}
          </div>
          <small>
            {focus
              ? new Date(focus.time * 1000).toUTCString()
              : "UTC · " + usd(lo) + " – " + usd(hi) + " · Up to 180 checkpoints"}
          </small>
        </>
      ) : (
        <p>
          {points
            ? "Waiting for more pool checkpoints."
            : "History unavailable. Check your RPC log limits."}
        </p>
      )}
    </section>
  );
}
export function Gauge({ market: m, kink }: { market: Snapshot["market"]; kink: bigint }) {
  const value = Number(m.utilization / 1000000000000n) / 1e6;
  return (
    <section className="gauge panel">
      <div className="row">
        <span>Pool utilization</span>
        <small style={{ color: "#ffce88" }}>Rate kink · {pct(kink)}</small>
      </div>
      <div className="meter">
        <svg viewBox="0 0 300 154" role="img" aria-label={"Utilization " + pct(m.utilization)}>
          {Array.from({ length: 73 }, (_, i) => (
            <path
              key={String(i * 2.5)}
              transform={"rotate(" + i * 2.5 + " 150 150)"}
              d="M8 150H30"
              stroke={i / 72 < value ? "#c6ee9e" : "#547265"}
              strokeWidth="3.6"
            />
          ))}
          <path
            d="M1 150H36"
            stroke="#ffce88"
            strokeWidth="3"
            transform={"rotate(" + Number(kink / 1000000000000n) * 0.00018 + " 150 150)"}
          />
        </svg>
        <strong>{pct(m.utilization)}</strong>
      </div>
      <div className="row">
        <span>Supply APR</span>
        <b>{pct(m.supplyAPR)}</b>
      </div>
      <div className="row">
        <span>Borrow APR</span>
        <b>{pct(m.borrowAPR)}</b>
      </div>
    </section>
  );
}
