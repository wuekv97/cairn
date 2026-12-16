import { useEffect, useId, useRef } from "react";
import type { AssetSymbol } from "./market";

export function Brand({ home }: { home: () => void }) {
  return (
    <button aria-label="Cairn home" className="logo" onClick={home}>
      <img src="/mark.svg" alt="" width="42" height="40" />
      Cairn
    </button>
  );
}

const paths = {
  arrow: "M1 7h11V5h-2V3H8V1h3v2h2v2h2v2h2v3h-2v2h-2v2h-2v2H8v-2h2v-2h2v-2H1Z",
  up: "M4 1h13v13h-3V6h-2v2h-2v2H8v2H6v2H4v2H1v-3h2v-2h2V9h2V7h2V5h2V4H4Z",
  plus: "M8 1h3v6h6v3h-6v6H8v-6H2V7h6Z",
  down: "M8 0h3v12h2v-2h2V8h2v4h-2v2h-2v2h-2v2H8v-2H6v-2H4v-2H2V8h2v2h2v2h2Z",
  chart: "M1 11h3v5H1zM7 6h3v10H7zM13 1h3v15h-3z",
  close: "M2 1h3v3h3v3h2V4h3V1h3v4h-2v2h-2v3h2v2h2v4h-3v-3h-3v-3H8v3H5v3H2v-4h2v-2h2V7H4V5H2Z",
  diamond: "M7 1h4v3h3v3h3v4h-3v3h-3v3H7v-3H4v-3H1V7h3V4h3Z",
};
export function Pixel({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="pixel" aria-hidden="true" fill="currentColor" viewBox="0 0 18 18">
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

const trees = Array.from({ length: 60 }, (_, i) => ({
  x: i * 8 - 5,
  height: Math.round(
    (8 + Math.sin(i * 17) * 3 + Math.sin(i * 51) * 5) * (1 + 2 * (Math.abs(i - 30) / 30) ** 5),
  ),
}));
export function Grove() {
  const treeId = useId();
  return (
    <svg
      className="grove"
      aria-hidden="true"
      viewBox="0 0 480 48"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
    >
      <defs>
        <path
          id={treeId}
          d="M-1 0h2v4h1v3h1v2h-1v1h2v3h1v1h-2v2h2v2h1v2h-2v1h2v3h2v2H1v6h-2v-6h-7v-2h2v-3h2v-1h-2v-2h1v-2h2v-2h-2v-1h1v-3h2V9h-1V7h1V4h1Z"
        />
      </defs>
      {trees.map(({ x, height }) => (
        <use
          key={x}
          href={"#" + treeId}
          fill="currentColor"
          transform={`translate(${x} ${48 - height}) scale(${height / 25})`}
        />
      ))}
    </svg>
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
          viewBox="0 0 96 14"
          className={"cloud " + key}
          aria-hidden="true"
          shapeRendering="crispEdges"
        >
          <path fill="currentColor" d="M0 10h14V7h14V3h9V0h19v4h8v3h12v3h11v2H0zM90 10h6v2h-6Z" />
        </svg>
      ))}
      <div className="flock">
        {["a", "b", "c", "d", "e"].map((key) => (
          <svg
            key={key}
            className={"bird " + key}
            viewBox="0 0 12 6"
            aria-hidden="true"
            shapeRendering="crispEdges"
          >
            <path d="M0 0h3v1h2v2h2V1h2V0h3v1h-2v1H8v2H7v1H5V4H4V2H2V1H0Z" fill="currentColor" />
          </svg>
        ))}
      </div>
      {!compact && <Grove />}
    </div>
  );
}
