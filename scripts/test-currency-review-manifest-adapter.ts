#!/usr/bin/env bun
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseCurrencyDefinitionReviewCandidate } from "../src/lib/commerce/currency-definition-candidate";

const manifestPath = process.argv[2];
const candidateOutputPath = process.argv[3];
if (!manifestPath || !candidateOutputPath) {
  throw new Error("usage: bun scripts/test-currency-review-manifest-adapter.ts <manifest.json> <candidate-output.json>");
}

const raw = await readFile(manifestPath, "utf8");
const candidate = parseCurrencyDefinitionReviewCandidate(JSON.parse(raw));
const egp = candidate.definitions.find((definition) => definition.currencyCode === "EGP");

const expectedSource = {
  artifactPath: "data/reference/iso-4217/list-one.xml",
  artifactSha256: "33139b438657d1cee116ba737807ea71d19d6de4b90f799a09c56f0cc6a1b0ff",
  artifactByteLength: 47491,
  publicationDate: "2026-09-17",
};
if (
  candidate.source.artifactPath !== expectedSource.artifactPath ||
  candidate.source.artifactSha256 !== expectedSource.artifactSha256 ||
  candidate.source.artifactByteLength !== expectedSource.artifactByteLength ||
  candidate.source.publicationDate !== expectedSource.publicationDate
) {
  throw new Error("actual review manifest source provenance does not match the pinned List One artifact");
}

if (!egp || egp.numericCode !== "818" || egp.sourceMinorDigits !== 2) {
  throw new Error("actual review manifest did not preserve the EGP 818/2 source definition");
}
if (candidate.definitions.length !== candidate.distinctCurrencyCodeCount) {
  throw new Error("actual review manifest distinct currency count did not reconcile");
}
if (candidate.definitions.some((definition) => definition.candidateForOwnerReview && definition.sourceMinorDigits === null)) {
  throw new Error("review candidate unexpectedly has unknown minor-unit precision");
}

const outputDirectory = candidateOutputPath.slice(0, candidateOutputPath.lastIndexOf("/"));
if (outputDirectory) await mkdir(outputDirectory, { recursive: true });
await writeFile(candidateOutputPath, JSON.stringify(candidate, null, 2) + "\n", "utf8");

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
