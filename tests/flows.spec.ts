import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { createTestClient, type Hex, http, parseEther, publicActions, walletActions } from "viem";
import { foundry } from "viem/chains";
import { feedAbi, poolAbi, tokenAbi } from "../scripts/abis";
import type { Deployment } from "../src/market";

const d: Deployment = JSON.parse(readFileSync("public/deployment.json", "utf8"));
const client = createTestClient({
  mode: "anvil",
  chain: foundry,
  transport: http(`http://127.0.0.1:${process.env.VITE_ANVIL_PORT || "8545"}`),
  cacheTime: 0,
})
  .extend(publicActions)
  .extend(walletActions);
const pool = { address: d.pool, abi: poolAbi } as const;
const account = (user = d.demo) =>
  client.readContract({ ...pool, functionName: "account", args: [user] });
const balance = () =>
  client.readContract({ address: d.usdc, abi: tokenAbi, functionName: "balanceOf", args: [d.demo] });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
let snapshot: Hex | undefined;

test.beforeEach(async ({ page }) => {
  if (d.chainId !== 31337 || (await client.getChainId()) !== 31337 || !d.mockFeeds)
    throw Error("Run only against a seeded local deployment");
  snapshot = await client.snapshot();
  await page.goto("/#/overview");
  await expect(page.getByRole("heading", { name: "Collateral assets" })).toBeVisible();
});
test.afterEach(async () => {
  if (snapshot) await client.revert({ id: snapshot });
  snapshot = undefined;
});
async function connect(page: Page) {
  await button(page, "Connect wallet").click();
  await button(page, "Use local wallet").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Collateral assets" })).toBeVisible();
}
async function confirm(page: Page, action: string, amount: string) {
  const dialog = page.getByRole("dialog");
  if (amount === "Max") await button(page, "Max").click();
  else await dialog.getByPlaceholder("0.00").fill(amount);
  await dialog.getByRole("button", { name: `Confirm ${action.toLowerCase()}`, exact: true }).click();
  await expect(dialog.getByText("Transaction confirmed")).toBeVisible();
  await button(page, "Close").click();
}
async function trade(page: Page, action: string, amount: string) {
  await button(page, action).click();
  await confirm(page, action, amount);
}

test("wallet, approvals, LP supply, withdrawal, faucet and disconnect", async ({ page }) => {
  await button(page, "Connect wallet").click();
  await button(page, "Browser wallet").click();
  await expect(page.getByRole("alert")).toContainText("No browser wallet");
  await page.keyboard.press("Escape");
  await connect(page);
  const start = await balance();
  const before = await account();
  await trade(page, "Supply", "100");
  expect(await balance()).toBe(start - 100_000000n);
  expect((await account()).supplied).toBeGreaterThanOrEqual(before.supplied + 99_999999n);
  await trade(page, "Withdraw", "20");
  expect(await balance()).toBe(start - 80_000000n);
  await button(page, "Portfolio").click();
  await button(page, "Mint test USDC").click();
  await confirm(page, "faucet", "80");
  expect(await balance()).toBe(start);
  await page.getByRole("banner").getByRole("button", { name: /^0x/i }).click();
  await button(page, "Disconnect").click();
  await expect(page.getByRole("heading", { name: "Connect to view your positions" })).toBeVisible();
});

test("collateral deposit, credit increase, partial and full repayment and redemption", async ({
  page,
}) => {
  await connect(page);
  const start = await account();
  await button(page, "Deposit").first().click();
  await confirm(page, "Deposit", "0.25");
  const after = await account();
  expect(after.eth).toBe(start.eth + parseEther("0.25"));
  expect(after.capacity).toBeGreaterThan(start.capacity);
  await button(page, "Borrow").click();
  const amount = page.getByPlaceholder("0.00");
  await amount.fill("999999999");
  await expect(button(page, "Confirm borrow")).toBeDisabled();
  await confirm(page, "Borrow", "100");
  const drawn = await account();
  expect(drawn.debt).toBeGreaterThanOrEqual(after.debt + 100_000000n);
  expect(drawn.health).toBeLessThan(after.health);
  await button(page, "Portfolio").click();
  await trade(page, "Repay", "50");
  expect((await account()).debt).toBeLessThan(drawn.debt);
  await trade(page, "Repay", "Max");
  expect((await account()).debt).toBe(0n);
  await expect(page.getByText("∞", { exact: true })).toBeVisible();
  await button(page, "Redeem").first().click();
  await confirm(page, "Redeem", "Max");
  expect((await account()).eth).toBe(0n);
  await button(page, "Protocol").click();
  await expect(page.getByText(d.pool, { exact: true })).toBeVisible();
  await expect(page.getByText("Redeem", { exact: true }).first()).toBeVisible();
});

test("permissionless liquidation quotes and execution against a seeded borrower", async ({ page }) => {
  await connect(page);
  await button(page, "Markets").click();
  await button(page, "Liquidate for WBTC").click();
  const before = await account(d.unhealthy);
  expect(before.health).toBeLessThan(10n ** 18n);
  const wallet = await balance();
  await page.getByLabel("Borrower address").fill(d.demo);
  await page.getByPlaceholder("0.00").fill("1000");
  await expect(page.getByText(/No eligible quote/)).toBeVisible();
  await expect(button(page, "Confirm liquidate")).toBeDisabled();
  await page.getByLabel("Borrower address").fill(d.unhealthy);
  await confirm(page, "Liquidate", "1000");
  const updated = await account(d.unhealthy);
  expect(updated.debt).toBeLessThan(before.debt);
  expect(updated.btc).toBeLessThan(before.btc);
  expect(await balance()).toBe(wallet - 1000_000000n);
});

test("oracle outage blocks borrowing and leaves repayment available", async ({ page }) => {
  const before = await account();
  const hash = await client.writeContract({
    address: d.ethFeed,
    abi: feedAbi,
    functionName: "set",
    account: d.demo,
    args: [0n],
  });
  await client.waitForTransactionReceipt({ hash });
  await connect(page);
  await expect(page.getByRole("alert")).toContainText("Price feed unavailable");
  await button(page, "Borrow").click();
  await page.getByPlaceholder("0.00").fill("10");
  await expect(button(page, "Confirm borrow")).toBeDisabled();
  await page.keyboard.press("Escape");
  await button(page, "Portfolio").click();
  await trade(page, "Repay", "100");
  expect(await client.readContract({ ...pool, functionName: "debtOf", args: [d.demo] })).toBeLessThan(
    before.debt,
  );
});

test("injected wallet handles a declined chain switch, a retry and account invalidation", async ({
  page,
}) => {
  await page.addInitScript((demo) => {
    let current = "0x1";
    let attempts = 0;
    const listeners = new Map<string, () => void>();
    Object.defineProperty(window, "ethereum", {
      value: {
        request: async ({ method, params }: { method: string; params?: { chainId: string }[] }) => {
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [demo];
          if (method === "eth_chainId") return current;
          if (method === "wallet_switchEthereumChain" && params?.[0]?.chainId === "0x7a69") {
            attempts++;
            if (attempts === 1) throw Object.assign(new Error("Switch declined"), { code: 4001 });
            current = params[0].chainId;
            listeners.get("chainChanged")?.();
            return null;
          }
          throw Error(`Unexpected request ${method}`);
        },
        on: (event: string, callback: () => void) => listeners.set(event, callback),
        removeListener: (event: string) => listeners.delete(event),
      },
    });
    window.addEventListener("test-account-changed", () => listeners.get("accountsChanged")?.());
  }, d.demo);
  await page.reload();
  await button(page, "Connect wallet").click();
  await button(page, "Browser wallet").click();
  await expect(page.getByRole("alert")).toContainText(/reject|declin/i);
  await button(page, "Browser wallet").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Portfolio").click();
  await expect(page.getByRole("heading", { name: "Loan balance" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-account-changed")));
  await expect(page.getByRole("heading", { name: "Connect to view your positions" })).toBeVisible();
});
