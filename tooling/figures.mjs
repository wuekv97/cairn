import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const plan = {
  name: "Cairn",
  bg: "#e7eddf",
  ink: "#183c2c",
  accent: "#396b4c",
  panel: "#f9faf5",
  line: "#9faf9e",
  radius: 22,
  cover:
    '<main>BRAND<h1 style="margin-top:210px;font-size:70px">Collateralized<br>lending</h1><p style="font-size:31px;max-width:455px">A USDC pool secured by<br>WETH and WBTC.</p><div style="background:#204b38;position:absolute;inset:0 0 0 565px;border-radius:130px 0 0 130px"></div><div style="position:absolute;left:610px;top:104px;width:940px;height:792px;display:grid;align-content:center">SCREEN</div><small style="position:absolute;bottom:75px;">HALCYON LABS<br>ANVIL &nbsp; / &nbsp; TEST ASSETS</small></main><style>img{width:955px;left:0;top:96px;border-radius:15px}</style>',
  diagrams: [
    [
      "architecture",
      "A loan from deposit to repayment",
      [
        ["Wallet", "The owner selects an asset and approves an amount for the pool."],
        ["Pool custody", "The pool checks the amount received and credits collateral."],
        ["Price check", "The oracle validates the feed, timestamp and configured uptime."],
        ["Credit decision", "The pool checks the credit limit, cash and debt cap before transfer."],
        ["Debt shares", "A draw mints shares. Projected interest changes the payoff amount."],
        ["Settlement", "Repayment retires debt. A keeper can close an unhealthy position."],
      ],
      "Only test assets are deployed. Liquidation requires an external transaction.",
    ],
    [
      "contracts",
      "How the pool accounts for a loss",
      [
        ["CairnOracle", "Read both required USD prices and normalize to six decimals."],
        ["CairnPool.account", "Compare projected debt with the weighted liquidation threshold."],
        ["previewLiquidation", "Limit payment by collateral and close factor. Round seizure down."],
        ["liquidate", "Check minimum seizure. Burn debt shares and reduce collateral."],
        ["Loss recognition", "With both legs exhausted, remove the unbacked receivable immediately."],
        [
          "Supplier claim",
          "The pool collects USDC and transfers collateral. LP claims reflect the loss.",
        ],
      ],
      "All liquidation effects revert together if either token transfer fails.",
    ],
  ],
  font: "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.25 });
const file = (name) =>
  "data:" +
  (name.endsWith("png") ? "image/png" : "font/woff2") +
  ";base64," +
  readFileSync(name).toString("base64");
const base = file("portfolio-assets/overview-1440.png");
const logo = readFileSync("public/mark.svg", "utf8");
const screen = '<img alt="Local demonstration" src="' + base + '">';
const style =
  '<style>@font-face{font-family:brand;src:url("' +
  file(plan.font) +
  '")}*{box-sizing:border-box}body{margin:0;color:' +
  plan.ink +
  ";background:" +
  plan.bg +
  ";font:24px/1.35 brand,sans-serif;overflow:hidden}header{font-weight:650;font-size:46px;letter-spacing:-2px;display:flex;gap:14px;align-items:center}header svg{width:62px}h1{font-size:70px;font-weight:550;letter-spacing:-3px;line-height:1.04;margin:32px 0}main{padding:80px}small,b{font:20px/1.5 monospace;letter-spacing:1px}b{color:" +
  plan.accent +
  "}img{position:absolute;box-shadow:0 40px 90px #0003}footer{position:absolute;bottom:64px;left:80px;right:80px;border-top:1px solid " +
  plan.line +
  ";padding-top:22px;display:flex;justify-content:space-between}article{width:410px;position:absolute;padding:26px 28px;border:1px solid " +
  plan.line +
  ";border-radius:" +
  plan.radius +
  "px;height:228px;background:" +
  plan.panel +
  "}h2{font-size:32px;margin:12px 0;font-weight:560;letter-spacing:-.8px}article p{font-size:21px;margin:0;line-height:1.37}section{display:flex;align-items:center;justify-content:space-between}.arrows{position:absolute;inset:0}</style>";
const brand = "<header>" + logo + plan.name + "</header>";
async function render(name, content) {
  await page.setContent(
    '<!DOCTYPE html><html lang="en"><meta charset="utf-8">' +
      style +
      "<body>" +
      content +
      "</body></html>",
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((img) => img.decode()));
  });
  await page.screenshot({ path: "portfolio-assets/" + name + ".png" });
}
await render("cover", plan.cover.replace("BRAND", brand).replace("SCREEN", screen));
for (const [name, heading, parts, caption] of plan.diagrams) {
  const boxes = parts
    .map(
      ([title, text], i) =>
        '<article style="left:' +
        (80 + (i < 3 ? i : 5 - i) * 515) +
        "px;top:" +
        (i < 3 ? 286 : 610) +
        'px"><b>0' +
        (i + 1) +
        "</b><h2>" +
        title +
        "</h2><p>" +
        text +
        "</p></article>",
    )
    .join("");
  const paths = [
    "M501 400h80m-12 -12 12 12 -12 12",
    "M1016 400h80m-12 -12 12 12 -12 12",
    "M1315 526v70m-12 -12 12 12 12 -12",
    "M1096 724h-80m12 -12 -12 12 12 12",
    "M581 724h-80m12 -12 -12 12 12 12",
  ];
  const arrows =
    '<svg class="arrows" viewBox="0 0 1600 1000" stroke="' +
    plan.accent +
    '" fill="none" stroke-width="3">' +
    paths.map((d) => '<path d="' + d + '"/>').join("") +
    "</svg>";
  await render(
    name,
    "<main><section>" +
      brand +
      "<small>HALCYON LABS &nbsp; / &nbsp; " +
      name.toUpperCase() +
      "</small></section><h1>" +
      heading +
      "</h1>" +
      arrows +
      boxes +
      "<footer><small>" +
      caption +
      "</small><small>" +
      plan.name +
      "</small></footer></main>",
  );
}
await browser.close();
