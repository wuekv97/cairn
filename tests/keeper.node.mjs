import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

function runKeeper(chainId) {
  const cwd = mkdtempSync(join(tmpdir(), "cairn-keeper-"));
  const sentinel = "offline-endpoint-marker";
  try {
    mkdirSync(join(cwd, "public"));
    writeFileSync(join(cwd, "public", "deployment.json"), JSON.stringify({ chainId, block: 0 }));
    const result = spawnSync(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), resolve("scripts/keeper.ts")],
      {
        cwd,
        encoding: "utf8",
        timeout: 15_000,
        env: {
          PATH: process.env.PATH,
          BASE_SEPOLIA_RPC: `http://127.0.0.1:1/${sentinel}`,
        },
      },
    );
    assert.equal(result.status, 1);
    assert.ok(
      !result.stderr.includes(sentinel) && !result.stdout.includes(sentinel),
      "Unsafe RPC diagnostic",
    );
    return result.stderr;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("offline RPC results in a redacted diagnostic", () => {
  assert.match(runKeeper(84532), /^Keeper failed\./);
});
test("unsupported manifest is rejected before transport", () => {
  assert.match(runKeeper(1), /^Unsupported deployment\./);
});
