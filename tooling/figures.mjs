import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

// These plates use local artwork, type and the unaltered browser capture.
const output = process.argv[2] ?? "portfolio-assets";
const data = (file, type = "font/woff2") =>
  `data:${type};base64,${readFileSync(file).toString("base64")}`;
const font = (family, face = "wght-normal") =>
  data(`node_modules/@fontsource-variable/${family}/files/${family}-latin-${face}.woff2`);
const summit = data("public/summit.webp", "image/webp");
const mark = data("public/mark.svg", "image/svg+xml");
const screen = data("portfolio-assets/overview-1440.png", "image/png");
const brand = `<div class="brand"><img src="${mark}" alt="">Cairn</div>`;

const pixel = data("node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2");
const seal = `<svg viewBox="0 0 42 42" shape-rendering="crispEdges">
  <path fill="#fdf1d5" d="M13 0h16v2h5v3h3v3h3v5h2v16h-2v5h-3v3h-3v3h-5v2H13v-2H8v-3H5v-3H2v-5H0V13h2V8h3V5h3V2h5Z"/>
  <path stroke="#de762e" stroke-width="1" fill="none" d="M13.5 3.5h15v2h4v2h2v2h2v4h2v15h-2v4h-2v2h-2v2h-4v2h-15v-2h-4v-2h-2v-2h-2v-4h-2v-15h2v-4h2v-2h2v-2h4Z"/>
</svg>`;
const style = `
@font-face{font-family:Newsreader;src:url("${font("newsreader", "standard-normal")}");font-weight:200 800}
@font-face{font-family:Newsreader;font-style:italic;src:url("${font("newsreader", "standard-italic")}");font-weight:200 800}
@font-face{font-family:Pixel;src:url("${pixel}")}
@font-face{font-family:DM;src:url("${font("dm-sans")}");font-weight:100 1000}
*{box-sizing:border-box}
:root{--ink:#083d36;--copper:#a64914;--paper:#fbf6e8;--hair:#afbeb1}
body{margin:0;color:var(--ink);background:var(--paper);font:24px/1.35 DM,sans-serif}
main{width:1600px;height:1000px;position:relative;isolation:isolate;padding:61px 80px 56px}
h1,h2,.brand{font-family:Newsreader,serif;font-weight:470;margin:0;line-height:1;letter-spacing:-.043em}
h1{font-size:82px;margin-top:55px}
h2{font-size:42px}
p{margin:0;color:#3b5a50;letter-spacing:-.02em;text-wrap:pretty}
em{font-weight:410}
.brand{display:flex;align-items:center;font-size:53px;letter-spacing:-.06em;gap:.22em;font-weight:570}
.brand img{width:.9em;height:.9em;margin-top:-.14em}
header,footer{display:flex;align-items:center;justify-content:space-between}
.small{font:26px/1 Pixel;letter-spacing:.06em;text-transform:uppercase}
footer{position:absolute;bottom:55px;left:80px;right:80px;padding-top:23px;border-top:1.5px solid var(--hair);font-size:21px}
footer b{font-weight:600}
.frieze{position:absolute;inset:0 0 auto auto;width:870px;z-index:-1;mix-blend-mode:multiply;
  mask-image:linear-gradient(90deg,transparent 0%,black 65%),linear-gradient(180deg,#000 42%,transparent);
  mask-composite:intersect}
.plate header{justify-content:start;gap:32px}
.plate header .small{border-left:1.5px solid var(--hair);padding:5px 0 5px 32px;color:var(--copper)}
.deck{font-size:25px;margin-top:8px;max-width:1260px}
.cover{background:#032f2c;color:#fff4d8;padding:82px 74px}
.cover .print{width:100%;height:auto;position:absolute;inset:0;image-rendering:pixelated;z-index:-1}
.cover .trees{position:absolute;left:0;top:380px;color:#032f2c;width:600px;height:165px;z-index:-1}
.cover .brand{font-size:143px;letter-spacing:-.05em;gap:.12em;color:var(--ink);margin:38px 0 0 -7px}
.cover .brand img{width:.82em;height:.82em}
.cover .byline{color:#985018;font-size:33px;display:flex;align-items:center;gap:14px}
.cover .byline:before{content:"";width:12px;height:12px;background:#ff741e;box-shadow:4px 4px #a44c19}
.cover article{position:absolute;top:602px;left:74px}
.cover h1{font-size:61px;line-height:1.05;font-weight:440;letter-spacing:-.03em;margin:0}
.cover h1 em{font:400 76px/.94 Pixel;letter-spacing:-.014em;color:#ff994e}
.cover p{font-size:22px;color:#c3dfcf;line-height:1.35;margin-top:30px}
.cover .screen{position:absolute;right:74px;bottom:67px;width:990px;box-shadow:0 0 0 4px #042c27,12px 12px 0 4px #011b18}
.crest svg{position:absolute;inset:0;width:100%;z-index:-1}
.crest img{width:51%}
.pool,.condition{clip-path:polygon(0 16px,8px 16px,8px 8px,16px 8px,16px 0,calc(100% - 16px) 0,calc(100% - 16px) 8px,calc(100% - 8px) 8px,calc(100% - 8px) 16px,100% 16px,100% calc(100% - 16px),calc(100% - 8px) calc(100% - 16px),calc(100% - 8px) calc(100% - 8px),calc(100% - 16px) calc(100% - 8px),calc(100% - 16px) 100%,16px 100%,16px calc(100% - 8px),8px calc(100% - 8px),8px calc(100% - 16px),0 calc(100% - 16px))}
.map{position:relative;margin-top:57px;display:grid;grid-template-columns:309px 1fr 428px 1fr 309px;
  grid-template-rows:218px 218px;row-gap:36px;align-items:center}
.map article{align-self:start;border-top:1.5px solid var(--hair);padding-top:25px}
.map p{font-size:22px;line-height:1.34;margin-top:10px}
.map .flow{padding:0 14px;display:flex;flex-direction:column;justify-content:center;gap:13px;margin-top:-22px;
  font-size:17px;line-height:1.2;letter-spacing:-.02em;text-align:center;font-weight:620;color:var(--copper)}
.flow svg{width:100%;height:15px;display:block;stroke:currentColor;fill:none;stroke-width:2.5}
.map .pool{grid-area:1/3/3/4;background:var(--ink);color:var(--paper);align-self:stretch;
  display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:33px;isolation:isolate}
.pool .crest{display:grid;place-items:center;position:relative;width:126px;height:126px}
.pool h2{font-size:56px;margin-top:21px}
.pool p{color:#e2eee5;max-width:330px;font-size:21px}
.pool .small{margin-top:22px;color:#ffa35c;font-size:22px}
.ledger{display:grid;grid-template-columns:690px 1fr;gap:90px;margin-top:55px}
.ledger article{border-top:1px solid var(--hair);display:grid;grid-template-columns:85px 1fr;
  padding:15px 0;align-items:baseline}
.ledger article i{font:35px/1 Pixel;color:var(--copper)}
.ledger h2{font-size:36px;letter-spacing:-.026em}
.ledger p{font-size:21px;line-height:1.32;margin-top:6px}
.outcomes{align-self:stretch;display:flex;align-items:center;flex-direction:column;position:relative}
.outcomes .condition{background:var(--ink);color:white;display:grid;place-content:center;
  text-align:center;width:100%;padding:29px 20px 24px}
.condition .small{color:#ffab69;margin-bottom:18px;font-size:24px}
.condition h2{font-size:36px}
.outcomes .split{display:grid;grid-template-columns:1fr 1fr;gap:26px;width:100%}
.split div{background:#e8ede2;padding:27px 24px;min-height:167px}
.split div:last-child{background:#f1e7d9}
.split h2{font-size:32px}
.outcomes .note{padding:17px 0;border-top:1.5px solid var(--hair);margin-top:22px;width:100%}
.note p{font-size:20px}
.branch{height:84px;width:100%;display:block}
.branch text{font:27px Pixel;fill:var(--copper);letter-spacing:.04em}
`;
const crest = `<div class="crest">${seal}<img src="${mark}" alt=""></div>`;
const trees = `<svg class="trees" viewBox="0 0 200 55" shape-rendering="crispEdges">
  <defs><path id="pine" fill="currentColor" d="M-1 0h2v4h1v3h1v2h-1v1h2v3h1v1h-2v2h2v2h1v2h-2v1h2v3h2v2H1v6h-2v-6h-7v-2h2v-3h2v-1h-2v-2h1v-2h2v-2h-2v-1h1v-3h2V9h-1V7h1V4h1Z"/></defs>
  ${Array.from({ length: 34 }, (_, i) => {
    const height = Math.round((16 + 6 * Math.cos(i * 23)) * (1.7 - Math.sin(i / 10)));
    return `<use href="#pine" transform="translate(${i * 6} ${51 - height}) scale(${height / 25})"/>`;
  }).join("")}
  <path fill="currentColor" d="M0 50h200v5H0Z"/>
</svg>`;
const cover = `
<main class="cover">
  <img class="print" src="${summit}" alt="">
  ${trees}
  <div class="byline small">Halcyon Labs</div>
  ${brand}
  <article>
    <h1>Collateralized<br><em>USDC lending</em></h1>
    <p>One borrowing limit for<br>WETH and WBTC collateral.</p>
  </article>
  <img class="screen" src="${screen}" alt="Cairn market overview">
</main>`;

function plate(index, label, title, deck, body, note) {
  return `<main class="plate">
    <img class="frieze" src="${summit}" alt="">
    <header>${brand}<span class="small">${label}</span></header>
    <h1>${title}</h1><p class="deck">${deck}</p>
    ${body}
    <footer><span>${note}</span><span class="small">Halcyon Labs &ensp; / &ensp; ${index}</span></footer>
  </main>`;
}
const arrow = (left) =>
  `<svg viewBox="0 0 169 15"><path transform="${left ? "translate(169 0) scale(-1 1)" : ""}" d="M1 7.5H166m-9-6h3v3h3v3h3v1h-3v3h-3v3h-3"/></svg>`;
const exchange = (right, left) => `<div class="flow">${right}${arrow(false)}${arrow(true)}${left}</div>`;
const architecture = plate(
  "01",
  "System architecture",
  "Inside the <em>USDC pool</em>",
  "WETH and WBTC secure a single line of credit for each borrower.",
  `<section class="map">
    <article><h2>Suppliers</h2><p>Deposit USDC for a share of the pool. Withdrawals depend on available cash.</p></article>
    ${exchange("Supply USDC", "Withdraw USDC")}
    <div class="pool">${crest}<h2>CairnPool</h2><p>Records collateral, supplier shares and debt shares. Interest accrues with utilization.</p><span class="small">Cash + outstanding debt</span></div>
    ${exchange("Request price", "USD per token")}
    <article><h2>CairnOracle</h2><p>Checks price, freshness and any configured sequencer delay before returning a quote.</p></article>
    <article><h2>Borrowers</h2><p>Post collateral and draw within the credit limit. Repaying USDC reduces debt.</p></article>
    ${exchange("WETH or WBTC", "USDC loan")}
    ${exchange("Seized collateral", "USDC payment")}
    <article><h2>Liquidators</h2><p>Pay down an unhealthy position in exchange for one collateral asset and its bonus.</p></article>
  </section>`,
  "<b>During a price outage</b> &ensp; Borrowers can still repay debt or deposit collateral.",
);
const contracts = plate(
  "02",
  "Smart contracts",
  "When a loan <em>falls short</em>",
  "CairnPool.liquidate() exchanges USDC for collateral in one transaction.",
  `<section class="ledger"><div>
    <article><i>01</i><div><h2>Value the collateral</h2><p>CairnOracle validates prices. The pool compares debt with the weighted liquidation threshold.</p></div></article>
    <article><i>02</i><div><h2>Limit repayment</h2><p>The caller’s limit, the close factor and available collateral each cap the USDC payment.</p></div></article>
    <article><i>03</i><div><h2>Apply the bonus</h2><p>Round the seizure down and check the caller’s minimum before reducing collateral.</p></div></article>
    <article><i>04</i><div><h2>Settle the payment</h2><p>Burn debt shares, credit pool cash and check both collateral balances.</p></div></article>
  </div>
  <div class="outcomes">
    <div class="condition"><span class="small">If the borrower still owes USDC</span><h2>Is there any collateral left?</h2></div>
    <svg class="branch" viewBox="0 0 660 94" preserveAspectRatio="none" stroke="#965228" stroke-width="2.8" fill="none">
      <path d="M330 0V30H158V82m-6-9v3h3v3h3v3h1v-3h3v-3h3v-3M330 30H502V82m-6-9v3h3v3h3v3h1v-3h3v-3h3v-3"/>
      <text x="173" y="61" stroke="none">YES</text><text x="517" y="61" stroke="none">NO</text>
    </svg>
    <div class="split">
      <div><h2>Keep the loan open</h2><p>The remaining debt continues to accrue interest.</p></div>
      <div><h2>Recognize the loss</h2><p>Write off the shortfall now. The value of supplier shares falls.</p></div>
    </div>
    <div class="note"><p>The pool collects USDC from the liquidator and transfers the seized asset. Both transfers must succeed.</p></div>
  </div></section>`,
  "<b>Atomic settlement</b> &ensp; Suppliers cannot withdraw between collateral exhaustion and the write-off.",
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    deviceScaleFactor: 1.25,
  });
  for (const [name, content] of Object.entries({ cover, architecture, contracts })) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>${style}</style>${content}`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode()));
      const figure = document.querySelector("section");
      if (
        figure &&
        figure.getBoundingClientRect().bottom >
          document.querySelector("footer").getBoundingClientRect().top
      )
        throw Error("Diagram overlaps its caption");
    });
    await page.screenshot({ path: join(output, `${name}.png`) });
  }
} finally {
  await browser.close();
}
