import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";

const base = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5173");
if (base.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(base.hostname))
  throw Error("The demo recorder accepts a local HTTP server only");
const url = base.origin;
const browser = await chromium.launch();
const size = { width: 1440, height: 900 };
const context = await browser.newContext({
  viewport: size,
  timezoneId: "UTC",
  locale: "en-US",
  recordVideo: { dir: ".local/recording", size },
});
const page = await context.newPage();
const video = page.video();
const button = (name) => page.getByRole("button", { name, exact: true }).first();
const click = async (name, pause = 2000) => {
  const item = button(name);
  await item.hover();
  await wait(380);
  await item.click();
  await wait(pause);
};
const type = async (item, value) => {
  await item.fill("");
  await item.pressSequentially(value, { delay: 90 });
  await wait(1000);
};
const confirmed = async () => {
  await page.getByText("Transaction confirmed", { exact: true }).waitFor({ timeout: 15000 });
  await wait(2300);
  await click("Done");
};
let ready = false;
try {
  await page.goto(url);
  await page.locator("footer").waitFor();
  const deployment = await page.request.get(url + "/deployment.json");
  if ((await deployment.json()).chainId !== 31337) throw Error("Local demonstration only");
  const start = Date.now();
  await page.evaluate(() => document.fonts.ready);
  await wait(3800);
  await click("Launch app", 2500);
  await click("Connect wallet");
  await click("Use local wallet", 2700);
  const transaction = async (name, amount) => {
    await click(name, 1500);
    await type(page.getByPlaceholder("0.00"), amount);
    await wait(1500);
    await click("Confirm " + name.toLowerCase(), 300);
    await confirmed();
  };
  await transaction("Deposit", "1.25");
  await click("Portfolio", 4400);
  await transaction("Borrow", "1200");
  await wait(3500);
  await transaction("Repay", "1200");
  await wait(3300);
  await click("Protocol", 5200);
  await page.mouse.wheel(0, 490);
  await wait(3900);
  await click("Overview", 3100);

  await wait(Math.max(3200, 68000 - (Date.now() - start)));
  ready = true;
} finally {
  await context.close();
  await browser.close();
  if (ready) {
    mkdirSync("portfolio-assets", { recursive: true });
    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      await video.path(),
      "-ss",
      "0.85",
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "16",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "portfolio-assets/demo.mp4",
    ]);
  }
}
