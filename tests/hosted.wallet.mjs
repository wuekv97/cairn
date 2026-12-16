// Run this against the VITE_WALLET_READONLY production build, never against a live chain.
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const server = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5320");
assert.equal(server.hostname, "127.0.0.1");
const browser = await chromium.launch();
const first = "0x" + "1".repeat(40);
const second = "0x" + "2".repeat(40);
const unexpected = [];
const errors = [];
const scripts = [];
async function open(mode, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (
      url.origin !== server.origin ||
      url.pathname.includes("deployment.json") ||
      req.method() !== "GET"
    ) {
      unexpected.push(req.url());
      return route.abort();
    }
    return route.continue();
  });
  page.on("response", (response) => {
    if (response.url().endsWith(".js")) scripts.push(response.text());
  });
  await page.addInitScript(
    ({ first, mode }) => {
      window.calls = [];
      if (mode === "none") return;
      const listeners = new Map();
      const wallet = {
        on(key, fn) {
          listeners.set(key, fn);
        },
        removeListener(key, fn) {
          if (listeners.get(key) === fn) listeners.delete(key);
        },
        async request({ method, params }) {
          window.calls.push({ method, params });
          if (method === "eth_requestAccounts") {
            if (window.decline) throw Error("declined");
            return [first];
          }
          if (method === "eth_chainId") return window.chain ?? "0x2105";
          if (method === "eth_getBalance")
            return params[0] === first ? "0xde0b6b3a7640000" : "0x1bc16d674ec80000";
          throw Error(method);
        },
      };
      window.emit = (name, data) => listeners.get(name)?.(data);
      window.ethereum = wallet;
      if (mode === "discovery")
        window.addEventListener("eip6963:requestProvider", () => {
          for (const [provider, name] of [
            [wallet, "Alpine Wallet"],
            [
              {
                request: () => {
                  window.calls.push({ method: "wrong provider" });
                },
              },
              "Other Wallet",
            ],
          ]) {
            window.dispatchEvent(
              new CustomEvent("eip6963:announceProvider", { detail: { provider, info: { name } } }),
            );
          }
        });
    },
    { first, mode },
  );
  await page.goto(server.href);
  await expect(page.getByText(/Sample market · [0-9]+ [A-Za-z]+ [0-9]{4}/)).toBeAttached();
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function widthCheck(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Page overflow");
}
async function preview(page, name, input, expected) {
  await button(page, name).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#size").fill(input);
  await expect(dialog).toContainText(expected);
  await expect(button(dialog, "Transactions disabled")).toBeDisabled();
  await button(dialog, "Max").click();
  await expect(dialog.locator("#size")).not.toHaveValue("");
  await expect(dialog.getByText(/Approve up to|Confirm |Mint test/)).toHaveCount(0);
  await button(dialog, "Close").click();
}
try {
  const page = await open("discovery");
  const calls = () => page.evaluate(() => window.calls);
  await button(page, "Connect wallet").click();
  await expect(button(page, "Other Wallet")).toBeVisible();
  assert.deepEqual(await calls(), []);
  await button(page, "Alpine Wallet").click();
  await expect(page.getByRole("heading", { name: "Market overview" })).toBeVisible();
  await expect(page.locator(".graph")).toBeVisible();
  await button(page, "3D").click();
  await page.getByLabel("Chart metric").selectOption("cash");
  await button(page, "Snapshot network details").click();
  await expect(page.getByRole("dialog")).toContainText("Anvil snapshot");
  await button(page, "Close").click();
  await preview(page, "Supply", "10", "Estimated supply");
  await preview(page, "Borrow", "100", "Estimated debt");
  await preview(page, "Withdraw", "20", "Estimated supply");
  await button(page, "Markets").click();
  await preview(page, "Deposit", "1", "Estimated collateral");
  await preview(page, "Liquidate for WBTC", "1000", "1000 USDC for at least 0.01301411 WBTC");
  await button(page, "Protocol").click();
  await expect(page.getByText("Sample transactions")).toBeVisible();
  await button(page, "Portfolio").click();
  const account = page.locator(".native-wallet");
  await expect(account).toContainText(first);
  await expect(account).toContainText("1 ETH");
  await expect(page.getByText("Sample position")).toBeVisible();
  await preview(page, "Repay", "1000", "Estimated debt");
  await preview(page, "Redeem", "1", "Estimated collateral");
  assert.deepEqual(
    (await calls()).map((call) => call.method),
    ["eth_requestAccounts", "eth_chainId", "eth_getBalance"],
  );
  await page.evaluate((address) => window.emit("accountsChanged", [address]), second);
  await expect(account).toContainText(second);
  await expect(account).toContainText("2 ETH");
  assert.deepEqual((await calls()).at(-1).params, [second, "latest"]);
  await page.evaluate(() => {
    window.chain = "0x89";
    window.emit("chainChanged", window.chain);
  });
  await expect(account).toContainText("2 POL");
  await expect(account).toContainText("Polygon");
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await widthCheck(page);
  }
  await page.evaluate(() => window.emit("disconnect"));
  await expect(account).toHaveCount(0);
  assert.deepEqual(
    (await calls()).slice(3).map((call) => call.method),
    ["eth_chainId", "eth_getBalance", "eth_chainId", "eth_getBalance"],
  );
  const legacy = await open("legacy", 390);
  await expect(button(legacy, "Connect wallet")).toBeInViewport();
  await button(legacy, "Explore market").click();
  await button(legacy, "Connect wallet").click();
  assert.deepEqual(await legacy.evaluate(() => window.calls), []);
  await legacy.evaluate(() => {
    window.decline = true;
  });
  await button(legacy, "Browser wallet").click();
  await expect(legacy.getByRole("alert")).toContainText("declined");
  await legacy.evaluate(() => {
    window.decline = false;
  });
  await button(legacy, "Browser wallet").click();
  await button(legacy, "0x1111…1111").click();
  await expect(legacy.getByRole("dialog")).toContainText("1 ETH");
  await button(legacy, "Disconnect").click();
  await expect(button(legacy, "Connect wallet")).toBeVisible();
  const offline = await open("none", 320);
  await expect(button(offline, "Launch app").first()).toBeInViewport();
  await button(offline, "Connect wallet").click();
  await expect(offline.getByText(/No browser wallet detected/)).toBeVisible();
  await button(offline, "Preview without wallet").click();
  await preview(offline, "Borrow", "10", "Estimated debt");
  await button(offline, "Portfolio").click();
  await expect(offline.getByText("Sample position")).toBeVisible();
  await widthCheck(offline);
  await offline.getByRole("link", { name: /Aave V3/ }).click();
  await expect(offline.getByRole("textbox")).toHaveValue("");
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  assert(scripts.length > 0);
  for (const script of await Promise.all(scripts)) {
    assert(
      !/eth_send|eth_sign|personal_sign|wallet_switchEthereumChain|wallet_addEthereumChain|wallet_sendCalls|127\.0\.0\.1|localhost|\/deployment\.json|Use local wallet|Mint test/.test(
        script,
      ),
      "Unexpected signer or local dependency in production JS",
    );
  }
  console.log("Hosted wallet checks passed. Seven previews, no writes, no external traffic.");
} finally {
  await browser.close();
}
