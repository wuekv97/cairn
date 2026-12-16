import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { maxUint256, toHex } from "viem";

// Fixtures are local to the network boundary. Production never supplies a fallback position.
const account = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const WAD = 10n ** 18n;
const usd = 10n ** 8n;
const words = (...values: bigint[]) =>
  "0x" + values.map((n) => toHex(n, { size: 32 }).slice(2)).join("");
const normal = words(4000n * usd, 2000n * usd, 1000n * usd, 8000n, 7500n, (16n * WAD) / 10n);

async function fixture(page: Page) {
  const rpc = { chain: "0x2105", result: normal, methods: [] as string[], calls: [] as unknown[] };
  await page.addInitScript(() => {
    Object.defineProperty(window, "ethereum", {
      value: {
        request() {
          document.body.dataset.wallet = "called";
          throw Error("No wallet access");
        },
      },
    });
  });
  await page.route("https://**", async (route) => {
    const data = route.request().postDataJSON();
    rpc.methods.push(data.method);
    if (data.method === "eth_call") rpc.calls.push(data.params);
    const result =
      data.method === "eth_chainId"
        ? rpc.chain
        : data.method === "eth_blockNumber"
          ? "0x121"
          : rpc.result;
    await route.fulfill({ json: { jsonrpc: "2.0", id: data.id, result } });
  });
  return rpc;
}

test("A missing deployment offers a private, manual Aave lookup", async ({ page }) => {
  const rpc = await fixture(page);
  await page.route("**/deployment.json", (route) => route.fulfill({ status: 404 }));
  await page.goto("/");
  await expect(page.getByText("Read only", { exact: true })).toBeVisible();
  await expect(page.getByText("USDC supply APR")).toHaveCount(0);
  await page.getByRole("banner").getByRole("button", { name: "Check position" }).click();
  await expect(page).toHaveURL("/#/aave");
  await expect(page.getByRole("button", { name: "Connect wallet" })).toHaveCount(0);
  const input = page.getByLabel("Public wallet address");
  await input.fill("0xdead");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("nonzero");
  await input.fill(account);
  expect(rpc.methods).toEqual([]);
  await page.getByRole("button", { name: "Check position" }).click();
  await expect(page.getByText("1.6000")).toBeVisible();
  await expect(page.getByText("$4,000.00")).toBeVisible();
  await expect(page.getByText("50.00%")).toBeVisible();
  await expect(page.getByText("75.00%")).toBeVisible();
  await expect(page.getByText("80.00%")).toBeVisible();
  await expect(page.getByText("Block 289")).toBeVisible();
  expect(rpc.methods).toEqual(["eth_chainId", "eth_blockNumber", "eth_call"]);
  expect(rpc.calls).toEqual([
    [
      {
        to: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5",
        data: "0xbf92857c" + account.slice(2).toLowerCase().padStart(64, "0"),
      },
      "0x121",
    ],
  ]);
  await expect(page.locator("body")).not.toHaveAttribute("data-wallet", "called");
  expect(page.url()).not.toContain(account);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    account,
  );
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => [v.id, v.nodes[0].html, v.nodes[0].failureSummary])).toEqual([]);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(input).toHaveValue("");
  await expect(page.getByText("Account snapshot")).toHaveCount(0);
});

test("Base-only checks fail closed and keep risk accurate at the boundary", async ({ page }) => {
  const rpc = await fixture(page);
  let manifests = 0;
  await page.route("**/deployment.json", (route) => {
    manifests++;
    return route.abort();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/aave");
  const input = page.getByLabel("Public wallet address");
  await expect(input).toBeVisible();
  if (process.env.CAPTURE === "1") {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "portfolio-assets/aave-390.png", animations: "disabled" });
  }
  await input.fill(account);
  rpc.chain = "0x14a34";
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("No address was sent");
  expect(rpc.methods).toEqual(["eth_chainId"]);
  rpc.chain = "0x2105";
  rpc.result = words(1000n * usd, 800n * usd, 0n, 8000n, 7500n, WAD - 1n);
  await input.press("Enter");
  await expect(page.getByText("0.9999")).toBeVisible();
  await expect(page.getByText(/This position may be liquidated/)).toBeVisible();
  rpc.result = words(1000n * usd, 800n * usd, 0n, 8000n, 7500n, WAD);
  await page.getByRole("button", { name: "Refresh position" }).click();
  await expect(page.getByText(/At the liquidation boundary/)).toBeVisible();
  rpc.result = words(0n, 0n, 0n, 0n, 0n, maxUint256);
  await input.press("Enter");
  await expect(page.getByText("No debt", { exact: true })).toBeVisible();
  await expect(page.getByText(/no collateral or debt/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toEqual(390);
  rpc.result = "0x00";
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not read");
  await expect(page.getByText("Account snapshot")).toHaveCount(0);
  expect(manifests).toBe(0);
});

test("The demo portfolio opens Aave without forwarding a connected wallet", async ({ page }) => {
  const rpc = await fixture(page);
  await page.goto("/");
  await page.getByRole("link", { name: /Check an Aave/ }).click();
  await expect(page.getByLabel("Public wallet address")).toHaveValue("");
  await page.getByRole("button", { name: "Back to home" }).click();
  await page.getByRole("banner").getByRole("button", { name: "Launch app" }).click();
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await page.getByRole("button", { name: "Use local wallet" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Portfolio" }).click();
  await expect(page.getByText("Loan balance")).toBeVisible();
  await page.getByRole("link", { name: /Check an Aave/ }).click();
  await expect(page.getByLabel("Public wallet address")).toHaveValue("");
  expect(rpc.methods).toEqual([]);
  if (process.env.CAPTURE === "1") {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "portfolio-assets/aave-1440.png", animations: "disabled" });
  }
  await page.goBack();
  await expect(page.getByText("Loan balance")).toBeVisible();
});
