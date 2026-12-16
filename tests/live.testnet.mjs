// Integration test against disposable local chains only. No signing key is needed.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import {
  createTestClient,
  defineChain,
  http,
  publicActions,
  toHex,
  walletActions,
  zeroAddress,
} from "viem";

const executable = (name) => join(process.cwd(), "node_modules/.bin", name);
const temp = mkdtempSync(join(tmpdir(), "cairn-live-test-"));
const browser = await chromium.launch();
const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const origin = "http://127.0.0.1:39582";
const allowed = new Set([
  "eth_chainId",
  "eth_getLogs",
  "eth_getBlockByNumber",
  "eth_getBalance",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getCode",
  "eth_call",
  "eth_estimateGas",
  "eth_blockNumber",
]);
async function unusedPort() {
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function exercise(chainId) {
  const field = chainId === 827449;
  const port = await unusedPort();
  const rpc = "http://127.0.0.1:" + port;
  const anvil = spawn(
    executable("anvil"),
    ["--silent", "--host", "127.0.0.1", "--port", String(port), "--chain-id", String(chainId)],
    { stdio: "ignore" },
  );
  const chain = defineChain({
    id: chainId,
    name: "Isolated EVM",
    nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const client = createTestClient({
    chain,
    mode: "anvil",
    transport: http(rpc, { retryCount: 0 }),
    cacheTime: 0,
    pollingInterval: 100,
  })
    .extend(publicActions)
    .extend(walletActions);
  const page = await browser.newPage({
    viewport: { width: field ? 390 : 1440, height: 890 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(7500);
  try {
    for (let i = 0; i < 80; i++) {
      if (await client.getChainId().catch(() => 0)) break;
      await delay(60);
    }
    assert.equal(anvil.exitCode, null);
    assert.equal(await client.getChainId(), chainId);
    assert.match(await client.request({ method: "web3_clientVersion" }), /anvil/i);
    await client.setBlockTimestampInterval({ interval: 2 });
    const [admin, user] = await client.getAddresses();
    async function deploy(file, name, args) {
      const artifact = JSON.parse(
        readFileSync("contracts/out/" + file + ".sol/" + name + ".json", "utf8"),
      );
      const hash = await client.deployContract({
        account: admin,
        abi: artifact.abi,
        bytecode: artifact.bytecode.object,
        args,
      });
      const receipt = await client.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, "success");
      return receipt.contractAddress;
    }
    const usdc = await deploy("Fixtures", "DemoToken", ["USDC", 6]);
    const weth = await deploy("Fixtures", "DemoToken", ["WETH", 18]);
    const wbtc = await deploy("Fixtures", "DemoToken", ["WBTC", 8]);
    const ethFeed = await deploy("Fixtures", "DemoFeed", [3200n * 10n ** 8n, 8]);
    const btcFeed = await deploy("Fixtures", "DemoFeed", [80000n * 10n ** 8n, 8]);
    const oracle = await deploy("CairnOracle", "CairnOracle", [
      [weth, wbtc],
      [ethFeed, btcFeed],
      [3600, 3600],
      zeroAddress,
    ]);
    const pool = await deploy("CairnPool", "CairnPool", [usdc, weth, wbtc, oracle, admin]);
    const manifest = {
      chainId,
      block: 0,
      usdc,
      weth,
      wbtc,
      ethFeed,
      btcFeed,
      admin,
      oracle,
      pool,
      uptime: zeroAddress,
      demo: zeroAddress,
      unhealthy: zeroAddress,
      mock: true,
      mockFeeds: false,
    };
    const source = join(temp, "deployment.json");
    const dest = join(temp, "dist");
    writeFileSync(source, JSON.stringify(manifest));
    const env = {
      ...process.env,
      VITE_LIVE_TESTNET: "true",
      VITE_FIELDNET: String(field),
      VITE_WALLET_READONLY: "false",
      VITE_READ_ONLY: "false",
      VITE_BASE_RPC: "/rpc",
      CAIRN_DEPLOYMENT_FILE: source,
    };
    execFileSync(executable("vite"), ["build", "--outDir", dest, "--emptyOutDir"], { env });
    const scripts = readdirSync(join(dest, "assets"))
      .filter((file) => file.endsWith(".js"))
      .map((file) => readFileSync(join(dest, "assets", file), "utf8"))
      .join("");
    assert(
      !/Use local wallet|Anvil snapshot|Sample position|Sample transactions|Preview without wallet|127\.0\.0\.1|localhost|Sample market|Transactions disabled/.test(
        scripts,
      ),
      "Non-live path found in release JS",
    );
    assert.deepEqual(JSON.parse(readFileSync(join(dest, "deployment.json"), "utf8")), manifest);
    if (field) await client.setBalance({ address: user, value: 0n });
    const errors = [];
    let spoof = false;
    const sent = [];
    const claims = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== origin) {
        errors.push(url.origin);
        return route.abort();
      }
      if (url.pathname === "/rpc") {
        const body = req.postDataJSON();
        for (const row of Array.isArray(body) ? body : [body]) {
          if (!allowed.has(row.method)) {
            errors.push(row.method);
            return route.abort();
          }
        }
        const response = await fetch(rpc, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return route.fulfill({ json: await response.json() });
      }
      if (url.pathname === "/faucet") {
        const payload = req.postDataJSON();
        claims.push(payload);
        if (!field || payload.address.toLowerCase() !== user.toLowerCase()) return route.abort();
        const hash = await client.sendTransaction({ account: admin, to: user, value: 2n * 10n ** 16n });
        return route.fulfill({ json: { hash } });
      }
      if (spoof && url.pathname === "/deployment.json")
        return route.fulfill({ json: { ...manifest, block: 1 } });
      return route.fulfill({ path: join(dest, url.pathname === "/" ? "index.html" : url.pathname) });
    });
    await page.exposeFunction("walletSend", async (tx) => {
      assert.equal(tx.from.toLowerCase(), user.toLowerCase());
      assert.equal(tx.chainId, toHex(chainId));
      assert([usdc, weth, wbtc, pool].includes(tx.to));
      sent.push(tx.to);
      return client.request({ method: "eth_sendTransaction", params: [tx] });
    });
    await page.addInitScript(
      ({ user, field, chainId }) => {
        window.calls = [];
        let current = "0x1";
        const listeners = new Map();
        const provider = {
          on(key, fn) {
            listeners.set(key, fn);
          },
          removeListener(key) {
            listeners.delete(key);
          },
          async request({ method, params }) {
            window.calls.push({ method, params });
            if (method === "eth_accounts" || method === "eth_requestAccounts") return [user];
            if (method === "eth_chainId") return current;
            if (method === "wallet_switchEthereumChain") {
              if (field && !window.added) throw Object.assign(Error("Unknown chain"), { code: 4902 });
              if (params[0].chainId !== "0x" + chainId.toString(16)) throw Error("Wrong target");
              current = params[0].chainId;
              return null;
            }
            if (method === "wallet_addEthereumChain") {
              window.added = params[0];
              return null;
            }
            if (method === "eth_sendTransaction") {
              const hash = await window.walletSend(params[0]);
              if (window.invalidate) listeners.get("accountsChanged")?.([]);
              return hash;
            }
            throw Error(method);
          },
        };
        if (field)
          window.addEventListener("eip6963:requestProvider", () =>
            window.dispatchEvent(
              new CustomEvent("eip6963:announceProvider", {
                detail: { provider, info: { name: "Summit Wallet" } },
              }),
            ),
          );
        else window.ethereum = provider;
      },
      { user, field, chainId },
    );
    await page.goto(origin + "/");
    const connect = button(page, "Connect wallet");
    await connect.click();
    const choice = button(page, field ? "Summit Wallet" : "Browser wallet");
    await expect(choice).toBeVisible();
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    await choice.click();
    await expect(page.getByText(/No pool activity yet/)).toBeVisible({ timeout: 8000 });
    if (field) {
      const added = await page.evaluate(() => window.added);
      assert.equal(added.rpcUrls[0], "https://relayloom.app/rpc");
      assert.equal(added.nativeCurrency.symbol, "TETH");
    }
    await button(page, "Portfolio").click();
    if (field) {
      await button(page, "Get test gas").click();
      await expect(page.locator(".test-account")).toContainText("0.02 TETH");
      assert.equal(claims.length, 1);
    }
    async function trade(action, amount, confirm = action) {
      await button(page, action).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("#size").fill(amount);
      await button(dialog, "Confirm " + confirm.toLowerCase()).click();
      await expect(dialog.getByText("Transaction confirmed")).toBeVisible({ timeout: 10000 });
      await button(dialog, "Done").click();
    }
    await trade("Mint test USDC", "1000", "faucet");
    await expect(page.getByText(/Wallet · \$1,000.00 USDC/)).toBeVisible();
    await trade("Supply", "500");
    await expect(page.getByText(/\$500.00 supplied/)).toBeVisible();
    await trade("Mint test WETH", "2", "faucet");
    await trade("Deposit", "1");
    await expect(page.getByText("$3,200.00").first()).toBeVisible();
    await trade("Borrow", "100");
    await expect(page.getByText("$100.00").first()).toBeVisible();
    await button(page, "Overview").click();
    await expect(page.locator(".graph")).toBeVisible();
    const block = page.locator("footer button").first();
    const initial = await block.innerText();
    await client.mine({ blocks: 1 });
    await expect(block).not.toHaveText(initial, { timeout: 10000 });
    for (const name of ["Overview", "Markets", "Portfolio", "Protocol"]) {
      await button(page, name).click();
      await expect(page.locator("footer")).toBeVisible();
      await page.setViewportSize({ width: 320, height: 900 });
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + " mobile overflow",
      );
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await expect(page.getByText("Borrow", { exact: true }).last()).toBeVisible();
    assert.deepEqual(sent, [usdc, usdc, pool, weth, weth, pool, pool]);
    await page.evaluate(() => {
      window.invalidate = true;
    });
    await button(page, "Supply").click();
    await page.getByRole("dialog").locator("#size").fill("10");
    await button(page, "Confirm supply").click();
    await expect(page.getByRole("dialog")).toContainText(/wallet changed|Wallet disconnected/);
    assert.equal(sent.length, 8, "A session change must prevent the second signature");
    spoof = true;
    await page.reload();
    await expect(page.getByText("Market unavailable")).toBeVisible();
    assert.deepEqual(errors, []);
    console.log("Isolated live test passed on", chainId);
  } catch (e) {
    console.error((await page.locator("body").innerText()).slice(-900));
    throw e;
  } finally {
    await page.close();
    anvil.kill("SIGTERM");
  }
}
try {
  await exercise(827449);
  await exercise(84532);
} finally {
  await browser.close();
  rmSync(temp, { recursive: true, force: true });
}
