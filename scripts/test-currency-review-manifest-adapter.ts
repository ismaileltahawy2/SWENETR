#!/usr/bin/env bun
import { readFile } from "node:fs/promises";
import { parseCurrencyDefinitionReviewCandidate } from "../src/lib/commerce/currency-definition-candidate";

const manifestPath = process.argv[2];
if (!manifestPath) {
  throw new Error("usage: bun scripts/test-currency-review-manifest-adapter.ts <manifest.json>");
}

const raw = await readFile(manifestPath, "utf8");
const candidate = parseCurrencyDefinitionReviewCandidate(JSON.parse(raw));
const egp = candidate.definitions.find((definition) => definition.currencyCode === "EGP");

if (!egp || egp.numericCode !== "818" || egp.sourceMinorDigits !== 2) {
  throw new Error("actual review manifest did not preserve the EGP 818/2 source definition");
}
if (candidate.definitions.length !== candidate.distinctCurrencyCodeCount) {
  throw new Error("actual review manifest distinct currency count did not reconcile");
}
if (candidate.definitions.some((definition) => definition.candidateForOwnerReview && definition.sourceMinorDigits === null)) {
  throw new Error("review candidate unexpectedly has unknown minor-unit precision");
}

console.log(JSON.stringify({
  status: "review_candidate_adapter_verified",
  sourceArtifactSha256: candidate.source.artifactSha256,
  sourcePublicationDate: candidate.source.publicationDate,
  sourceRowCount: candidate.rowCount,
  distinctCurrencyCodeCount: candidate.distinctCurrencyCodeCount,
  egp: {
    numericCode: egp.numericCode,
    sourceMinorDigits: egp.sourceMinorDigits,
  },
  operationalReleaseCreated: false,
  databaseSeeded: false,
  commercialCurrencyEnablement: false,
}, null, 2));
