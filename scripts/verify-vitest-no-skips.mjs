import fs from "node:fs";
import path from "node:path";

const reportPath = process.argv[2];
if (!reportPath) {
  console.error("Usage: node scripts/verify-vitest-no-skips.mjs <vitest-json-report>");
  process.exit(1);
}

const resolved = path.resolve(reportPath);
if (!fs.existsSync(resolved)) {
  console.error(`Vitest JSON report not found at: ${resolved}`);
  process.exit(1);
}

const raw = fs.readFileSync(resolved, "utf8");
const report = JSON.parse(raw);

const totalTests = Number(report.numTotalTests ?? 0);
const passedTests = Number(report.numPassedTests ?? 0);
const failedTests = Number(report.numFailedTests ?? 0);
const pendingTests = Number(report.numPendingTests ?? 0);
const todoTests = Number(report.numTodoTests ?? 0);

console.log(
  `Vitest gate check (${path.basename(resolved)}): total=${totalTests}, passed=${passedTests}, failed=${failedTests}, skipped/pending=${pendingTests}, todo=${todoTests}`,
);

if (totalTests === 0) {
  console.error("QA-01 CI gate failed: zero tests were executed.");
  process.exit(1);
}

if (failedTests > 0 || !report.success) {
  console.error(`QA-01 CI gate failed: ${failedTests} failing test(s) detected.`);
  process.exit(1);
}

if (pendingTests > 0 || todoTests > 0) {
  console.error(
    `QA-01 CI gate failed: silent or pending test skips are disallowed in CI (pending=${pendingTests}, todo=${todoTests}).`,
  );
  process.exit(1);
}

console.log("QA-01 CI gate passed: zero failed and zero skipped tests.");
