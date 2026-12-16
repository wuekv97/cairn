import { useEffect, useRef } from "react";
import type { AssetSymbol } from "./market";

export function Brand({ home }: { home: () => void }) {
  return (
    <button aria-label="Cairn home" className="logo" onClick={home}>
      <svg
        className="stones"
        width="32"
        height="32"
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <use href="/mark.svg#cairn" />
      </svg>
      Cairn
    </button>
  );
}

const paths = {
  arrow: "M0 3h5V2H4V1H3V0h2v1h1v1h1v1h1v2H7v1H6v1H5v1H3V7h1V6h1V5H0Z",
  up: "M2 0h6v6H6V4H5v1H4v1H3v1H2v1H0V6h1V5h1V4h1V3h1V2H2Z",
  plus: "M3 0h2v3h3v2H5v3H3V5H0V3h3Z",
  down: "M3 0h2v5h1V4h1V3h1v2H7v1H6v1H5v1H3V7H2V6H1V5H0V3h1v1h1v1h1Z",
};
export function Pixel({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="pixel" aria-hidden="true" fill="currentColor" viewBox="0 0 8 8">
      <path d={paths[name]} />
    </svg>
  );
}

export function Coin({ symbol }: { symbol: AssetSymbol | "USDC" }) {
  return (
    <span aria-hidden className={"coin " + symbol}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        {symbol === "WETH" ? (
          <>
            <path fill="#fff" d="M20 4 10 21l10 5 10-5zM10 23l10 13 10-13-10 5z" />
            <path fill="#becbff" d="M20 4v22l10-5zM20 28v8l10-13z" />
            <path fill="#879bea" d="M10 21l10-5 10 5-10 5z" />
            <path fill="#6072ba" d="M20 16l10 5-10 5z" />
          </>
        ) : symbol === "WBTC" ? (
          <path
            fill="white"
            transform="rotate(14 20 20)"
            fillRule="evenodd"
            d="M15 7h2.5v4H20V7h2.5v4.1c7.5.7 8.3 7 4.2 8.8 5.2 2 3.2 9-4.2 9.3V33H20v-3.7h-2.5V33H15v-3.7h-5l.6-2.9H13V14h-3v-3h5zm3 7v5c8.9 0 8.3-5 0-5zm0 7.4v5c10.2.3 10.1-5.3 0-5z"
          />
        ) : (
          <path
            stroke="white"
            strokeWidth="2.3"
            strokeLinecap="round"
            fill="none"
            d="M15 7a14 14 0 0 0 0 26M25 7a14 14 0 0 1 0 26M24.7 16c-.5-5-9.3-4.5-9.3.1 0 5.6 9.3 2 9.3 7.7 0 4.8-9 5.4-9.8-.1M20 10v2.7M20 27.3V30"
          />
        )}
      </svg>
    </span>
  );
}

export function Grove() {
  return <div className="grove" aria-hidden="true" />;
}

// Each pose is one half of a 17 × 11 sprite. The body stays at the same
// coordinates throughout the stroke. Only the wings move between frames.
const wings = [
  "M0 2h4v1h2v1h2v2H6V5H5V4H3V3H0Z",
  "M1 0h3v1h1v1h1v1h1v1h1v2H6V5H5V3H4V2H3V1H1Z",
  "M0 4h3V3h3v1h2v2H6V5H0Z",
  "M0 6h1V5h3V4h4v2H3v1H0Z",
  "M1 8h1V7h1V6h1V5h2V4h2v2H6v1H4v1H3v1H1Z",
  "M3 9h1V7h1V5h1V4h2v2H7v1H6v2H5v1H3Z",
];
function Flock() {
  return (
    <div className="flock">
      {["a", "b", "c", "d"].map((bird) => (
        <div className={"bird " + bird} key={bird}>
          <svg viewBox="0 0 17 11" fill="currentColor" aria-hidden="true" shapeRendering="crispEdges">
            <path d="M7 5h3v2H7zM8 7h1v1H8z" />
            <g className="wing-strip">
              {wings.map((d, i) => (
                <g key={d} transform={`translate(${i * 17} 0)`}>
                  <path d={d} />
                  <path d={d} transform="translate(17 0) scale(-1 1)" />
                </g>
              ))}
            </g>
          </svg>
        </div>
      ))}
    </div>
  );
}

export function Mountain({ compact = false, paused = false }: { compact?: boolean; paused?: boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = scene.current;
    if (!target || compact || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    function scroll() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        const y = Math.min(900, Math.max(0, window.scrollY));
        target?.style.setProperty("--drift", Math.floor(y / 16) * 3 + "px");
        frame = 0;
      });
    }
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", scroll);
      cancelAnimationFrame(frame);
    };
  }, [compact, paused]);
  return (
    <div
      ref={scene}
      className={"scenery" + (compact ? " compact" : "") + (paused ? " paused" : "")}
      aria-hidden
    >
      <div className="summit" />
      {["one", "two", "three"].map((key) => (
        <svg
          key={key}
          viewBox="0 0 40 6"
          className={"cloud " + key}
          aria-hidden="true"
          shapeRendering="crispEdges"
        >
          <path fill="currentColor" d="M0 5h5V4h5V3h3V2h2V1h7v1h3v2h5v1h6v1H0ZM37 5h3v1h-3Z" />
        </svg>
      ))}
      <Flock />
      {!compact && <div className="timberline" />}
    </div>
  );
}
