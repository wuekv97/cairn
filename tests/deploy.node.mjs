import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { encodeAbiParameters, parseAbiParameters, toFunctionSelector, toHex, zeroAddress } from "viem";

const sentinel = "endpoint-credential-sentinel";
const sampleKey = "0x" + "17".repeat(32);
const address = (n) => toHex(n, { size: 20 });
const manifest = {
  chainId: 84532,
  block: 8,
  mock: true,
  mockFeeds: false,
  usdc: address(1),
  weth: address(2),
  wbtc: address(3),
  oracle: address(4),
  pool: address(5),
  admin: address(6),
  ethFeed: address(7),
  btcFeed: address(8),
  demo: zeroAddress,
  unhealthy: zeroAddress,
  uptime: zeroAddress,
};
const preflight = ["deploy", "--base-sepolia", "--preflight"];
const deploy = ["deploy", "--base-sepolia"];
const verify = ["check-deployment", "fixture.json"];
const encode = (types, ...values) => encodeAbiParameters(parseAbiParameters(types), values);

// The mock handles only reads. Test deployments with a dummy signer stop before the first transaction.
function response(method, params, mode) {
  if (method === "eth_chainId") return mode === "wrong" ? "0x1" : toHex(84532);
  if (method === "eth_getBlockByNumber") return { number: "0x10", timestamp: "0x1000" };
  if (method === "eth_getBalance") return "0x0";
  if (method === "eth_getCode") {
    assert.equal(params[1], "0x10");
    return mode === "badCode" ? "0xec0304" : "0xec0303";
  }
  assert.equal(method, "eth_call");
  assert.equal(params[1], "0x10");
  const { to, data } = params[0];
  const fn = (signature) => data.startsWith(toFunctionSelector(signature));
  const symbol = to === manifest.usdc ? "USDC" : to === manifest.weth ? "WETH" : "WBTC";
  if (fn("description()")) return encode("string", to === manifest.ethFeed ? "ETH / USD" : "BTC / USD");
  if (fn("decimals()")) return encode("uint8", to === manifest.usdc ? 6 : to === manifest.weth ? 18 : 8);
  if (fn("symbol()")) return encode("string", symbol);
  if (fn("latestRoundData()"))
    return encode(
      "uint80,int256,uint256,uint256,uint80",
      1,
      100000000n,
      4090n,
      mode === "stale" ? 1n : 4095n,
      1,
    );
  if (fn("sources(address)"))
    return encode(
      "address,uint32,uint8",
      data.endsWith("02") ? manifest.ethFeed : manifest.btcFeed,
      1500,
      8,
    );
  if (fn("price(address)")) return encode("uint256", 1000000n);
  if (fn("sequencer()")) return encode("address", zeroAddress);
  if (fn("market()")) return "0x" + "0".repeat(10 * 64);
  for (const key of ["admin", "usdc", "weth", "wbtc", "oracle"])
    if (fn(key + "()")) return encode("address", mode === "badPool" ? zeroAddress : manifest[key]);
  assert.fail("Unexpected method");
}

async function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "cairn-check-"));
  const file = join(cwd, sentinel);
  let mode = "";
  const requests = [];
  const server = createServer(async (req, res) => {
    let bytes = "";
    for await (const chunk of req) bytes += chunk;
    const { id, method, params } = JSON.parse(bytes);
    requests.push(method);
    if (mode === "offline") {
      res.writeHead(500).end(sentinel);
      return;
    }
    const result = response(method, params, mode);
    res.end(JSON.stringify({ id, jsonrpc: "2.0", result }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    rmSync(cwd, { recursive: true, force: true });
  });
  async function run([script, ...args], env = {}, state = "") {
    mode = state;
    requests.length = 0;
    const result = await promisify(execFile)(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), resolve("scripts/" + script + ".ts"), ...args],
      {
        cwd,
        encoding: "utf8",
        timeout: 15000,
        env: {
          PATH: process.env.PATH,
          BASE_SEPOLIA_RPC: "http://127.0.0.1:" + server.address().port + "/" + sentinel,
          ETH_USD_FEED: manifest.ethFeed,
          BTC_USD_FEED: manifest.btcFeed,
          ETH_MAX_AGE: 1500,
          BTC_MAX_AGE: 1500,
          ...env,
        },
      },
    ).catch((error) => error);
    const output = result.stdout + result.stderr;
    assert(!output.includes(sentinel) && !output.includes(sampleKey), "Sensitive diagnostic");
    assert.equal(result.code ?? 0, result.stderr ? 1 : 0);
    return output;
  }
  return { file, cwd, requests, run };
}

test("preflight reads a single block without opening a signing file", async (t) => {
  const { file, run, requests } = await fixture(t);
  assert.match(await run(preflight, { TESTNET_DEPLOYER_KEY_FILE: file }), /preflight passed/);
  assert(!requests.includes("eth_getBalance"));
  assert.match(await run(preflight, {}, "wrong"), /Expected Base Sepolia/);
  assert.deepEqual(requests, ["eth_chainId"]);
  assert.match(await run(preflight, {}, "stale"), /freshness/);
  assert.match(await run(preflight, {}, "offline"), /failed/);
});

test("only one owner-only signing file or one injected key is accepted", async (t) => {
  const { file, run, requests } = await fixture(t);
  const fromFile = { TESTNET_DEPLOYER_KEY_FILE: file };
  const fromEnv = { TESTNET_DEPLOYER_KEY: sampleKey };
  writeFileSync(file, sampleKey + "\n", { mode: 0o600 });
  symlinkSync(file, file + ".link");
  assert.match(await run(deploy, { ...fromFile, ...fromEnv }), /only one/);
  assert.match(await run(deploy, { TESTNET_DEPLOYER_KEY_FILE: file + ".link" }), /owner-only/);
  chmodSync(file, 0o640);
  assert.match(await run(deploy, fromFile), /owner-only/);
  assert.equal(requests.length, 0);
  chmodSync(file, 0o400);
  assert.match(await run(deploy, fromFile), /no test ETH/);
  assert.match(await run(deploy, fromEnv), /no test ETH/);
});

test("manifest verification checks repeated immutable slots, getter bindings and chain before any writes", async (t) => {
  const { cwd, run, requests } = await fixture(t);
  for (const [file, name] of [
    ["Fixtures", "DemoToken"],
    ["CairnPool", "CairnPool"],
    ["CairnOracle", "CairnOracle"],
  ]) {
    const dir = join(cwd, "contracts", "out", file + ".sol");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, name + ".json"),
      JSON.stringify({
        deployedBytecode: {
          object: "0xec0000",
          immutableReferences: {
            a: [
              { start: 1, length: 1 },
              { start: 2, length: 1 },
            ],
          },
        },
      }),
    );
  }
  const file = join(cwd, "fixture.json");
  writeFileSync(file, JSON.stringify(manifest));
  assert.match(await run(verify), /Verified Base Sepolia/);
  assert.match(await run(verify, {}, "badCode"), /Unexpected deployed bytecode/);
  assert.match(await run(verify, {}, "badPool"), /Pool binding mismatch/);
  assert.match(await run(verify, {}, "offline"), /Verification failed/);
  writeFileSync(file, JSON.stringify({ ...manifest, chainId: 31337 }));
  assert.match(await run(verify), /Expected a Base Sepolia manifest/);
  assert.equal(requests.length, 0);
});
