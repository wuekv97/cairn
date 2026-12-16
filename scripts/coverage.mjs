import { readFileSync } from "node:fs";

const files = ["src/CairnOracle.sol", "src/CairnPool.sol"];
const report = readFileSync("contracts/lcov.info", "utf8").split("end_of_record");
for (const file of files) {
  const record = report.find((text) => text.split("\n").includes("SF:" + file));
  if (!record) throw Error("Missing coverage for " + file);
  const branches = record.split("\n").filter((line) => line.startsWith("BRDA:"));
  const covered = branches.filter((line) => Number(line.split(",").at(-1)) > 0);
  console.log(file, covered.length, "/", branches.length, "branches");
  if (!branches.length || covered.length / branches.length < 0.95) process.exitCode = 1;
}
