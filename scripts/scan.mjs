import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { delimiter, resolve } from "node:path";

const scan = spawnSync("slither", [".", "--exclude-dependencies", "--json", "-", "--fail-none"], {
  cwd: "contracts",
  encoding: "utf8",
  maxBuffer: 10_000_000,
  env: { ...process.env, PATH: resolve("node_modules/.bin") + delimiter + process.env.PATH },
});
if (scan.error) throw scan.error;
if (scan.status !== 0) throw new Error(scan.stderr || "Slither failed");
const report = JSON.parse(scan.stdout);
if (!report.success) throw new Error(report.error);
mkdirSync(".local", { recursive: true });
writeFileSync(".local/slither.json", scan.stdout);
const detectors = report.results.detectors ?? [];
// This expression only carries fractional interest. Keep the result visible and match narrowly.
const known =
  /^CairnPool\._accrue\(\) \(src\/CairnPool\.sol#\d+-\d+\) uses a weak PRNG: "remainder = amount % \(YEAR \* WAD\) \(src\/CairnPool\.sol#\d+\)"$/;
for (const item of detectors) {
  console.log(item.impact, item.check, item.description.split("\n")[0]);
  if (item.impact !== "High") continue;
  if (item.check === "weak-prng" && known.test(item.description.trim())) continue;
  process.exitCode = 1;
}
console.log(detectors.length, "findings. See .local/slither.json and docs/contracts-findings.md.");
