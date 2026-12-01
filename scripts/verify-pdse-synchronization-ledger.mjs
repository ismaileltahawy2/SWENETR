import { readFileSync } from "node:fs";
import { verifyPdseSynchronizationLedger } from "./pdse-synchronization-ledger.mjs";

function main() {
  const filePath = process.argv[2];
  const planPath = process.argv[3];
  if (!filePath || !planPath) {
    process.stderr.write("Usage: node scripts/verify-pdse-synchronization-ledger.mjs <ledger.json> <plan.json>\n");
    process.exitCode = 2;
    return;
  }
  try {
    const ledger = JSON.parse(readFileSync(filePath, "utf8"));
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const errors = verifyPdseSynchronizationLedger(ledger, plan);
    if (errors.length) {
      process.stderr.write(`Invalid PDSE synchronization ledger:\n- ${errors.join("\n- ")}\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write("PDSE synchronization ledger verified\n");
  } catch (error) {
    process.stderr.write(`Unable to verify PDSE synchronization ledger: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && process.argv[1].endsWith("verify-pdse-synchronization-ledger.mjs")) main();
