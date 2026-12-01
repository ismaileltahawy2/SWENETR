import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "bun:test";
import { collectSourceEvidence } from "../scripts/pdse-source-evidence-inventory.mjs";

let temporaryRoot;
afterEach(() => {
  if (temporaryRoot) rmSync(temporaryRoot, { recursive: true, force: true });
  temporaryRoot = undefined;
});

describe("PDSE read-only source evidence inventory", () => {
  test("publishes a schema that preserves the non-authorizing evidence boundary", () => {
    const schema = JSON.parse(readFileSync(new URL("../schemas/pdse-source-evidence-inventory.schema.json", import.meta.url), "utf8"));
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(schema.properties.inventory_id.const).toBe("PDSE-SOURCE-EVIDENCE-INVENTORY");
    expect(schema.properties.version.const).toBe("1.8.0");
    expect(schema.properties.files.items.properties.module_references.items.required)
      .toEqual(["specifier", "kind", "line", "column", "resolution", "target_path"]);
    expect(schema.properties.files.items.properties.module_references.items.properties.kind.enum)
      .toContain("dynamic_import");
    expect(schema.properties.consumer_assignment.const).toBe("not_performed");
    expect(schema.properties.implementation_authorized.const).toBe(false);
    expect(schema.properties.files.items.required).toEqual(["path", "sha256", "bytes", "identifiers", "consumer_markers", "module_references", "reachable_identifier_candidates"]);
    expect(schema.properties.consumer_markers_found.type).toBe("integer");
    expect(schema.properties.consumer_marker_summary.minItems).toBe(15);
    expect(schema.properties.consumer_marker_summary.maxItems).toBe(15);
    expect(schema.properties.module_references_found.type).toBe("integer");
    expect(schema.properties.resolved_module_references.type).toBe("integer");
    expect(schema.properties.unresolved_module_references.type).toBe("integer");
    expect(schema.properties.external_module_references.type).toBe("integer");
    expect(schema.properties.builtin_module_references.type).toBe("integer");
    expect(schema.required).toContain("module_reference_kind_summary");
    expect(schema.properties.module_reference_kind_summary.minItems).toBe(8);
    expect(schema.properties.module_reference_kind_summary.maxItems).toBe(8);
    expect(schema.properties.module_reference_kind_summary.uniqueItems).toBe(true);
    expect(schema.required).toContain("module_reference_resolution_summary");
    expect(schema.properties.module_reference_resolution_summary.minItems).toBe(6);
    expect(schema.properties.module_reference_resolution_summary.maxItems).toBe(6);
    expect(schema.properties.reachable_identifier_candidates_found.type).toBe("integer");
    expect(schema.properties.files_with_reachable_identifiers.type).toBe("integer");
    expect(schema.properties.files.items.properties.reachable_identifier_candidates.items.properties.module_chain.description)
      .toContain("one representative chain");
    expect(schema.properties.files.items.properties.module_references.items.properties.resolution.enum)
      .toEqual(["resolved", "relative_specifier_unresolved", "path_alias_unresolved", "runtime_alias_unresolved", "external_package_unresolved", "builtin_module"]);
    expect(schema.properties.files.items.properties.reachable_identifier_candidates.items.required).toEqual(["source_path", "field", "value", "module_chain"]);
    expect(schema.properties.files.items.properties.module_references.items.properties.target_path.pattern)
      .toMatch(/\\.\\./);
    expect(schema.properties.files.items.properties.reachable_identifier_candidates.items.properties.source_path.pattern)
      .toMatch(/\\.\\./);
    expect(schema.properties.files.items.properties.reachable_identifier_candidates.items.properties.module_chain.items.pattern)
      .toMatch(/\\.\\./);
    for (const pathPattern of [
      schema.properties.files.items.properties.module_references.items.properties.target_path.pattern,
      schema.properties.files.items.properties.reachable_identifier_candidates.items.properties.source_path.pattern,
      schema.properties.files.items.properties.reachable_identifier_candidates.items.properties.module_chain.items.pattern,
    ]) {
      const expression = new RegExp(pathPattern);
      expect(expression.test("src/contracts/policy.ts")).toBe(true);
      expect(expression.test("../outside.ts")).toBe(false);
      expect(expression.test("src/../../outside.ts")).toBe(false);
      expect(expression.test("/absolute/outside.ts")).toBe(false);
    }
    expect(schema.properties.files.items.properties.consumer_markers.items.properties.consumer_id.enum)
      .toEqual(["GOV", "ARC", "FIN", "DB", "BE", "API", "DSN", "UX", "UI", "SEC", "EXT", "QA", "DOC", "REL", "INT"]);
    expect(schema.properties.files.items.properties.identifiers.items.required)
      .toEqual(["field", "value", "line", "column"]);
  });

  test("executes the repository inventory CLI and emits complete evidence records", () => {
    const scriptPath = fileURLToPath(new URL("../scripts/pdse-source-evidence-inventory.mjs", import.meta.url));
    const stdout = execFileSync(process.execPath, [scriptPath], {
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
    });
    const result = JSON.parse(stdout);

    expect(result.inventory_id).toBe("PDSE-SOURCE-EVIDENCE-INVENTORY");
    expect(result.version).toBe("1.8.0");
    expect(result.scanned_roots).toContain("packages");
    expect(result.mode).toBe("read_only_discovery");
    expect(result.consumer_assignment).toBe("not_performed");
    expect(result.implementation_authorized).toBe(false);
    expect(result.consumer_marker_summary).toHaveLength(15);
    expect(result.files_scanned_with_evidence).toBe(result.files.length);
    expect(result.identifiers_found).toBe(
      result.files.reduce((sum, file) => sum + file.identifiers.length, 0)
    );
    expect(result.consumer_markers_found).toBe(
      result.files.reduce((sum, file) => sum + file.consumer_markers.length, 0)
    );
    expect(result.consumer_marker_summary.reduce((sum, item) => sum + item.sightings, 0))
      .toBe(result.consumer_markers_found);
    expect(result.consumer_marker_summary.map((item) => item.consumer_id)).toEqual([
      "API", "ARC", "BE", "DB", "DSN", "DOC", "EXT", "FIN",
      "GOV", "INT", "QA", "REL", "SEC", "UI", "UX",
    ]);
    expect(result.module_references_found).toBe(
      result.resolved_module_references +
      result.unresolved_module_references +
      result.builtin_module_references
    );
    expect(result.external_module_references <= result.unresolved_module_references).toBe(true);
    expect(result.resolved_module_references).toBeGreaterThan(0);
    expect(result.files.length).toBeGreaterThan(0);
    expect(result.module_reference_kind_summary).toHaveLength(8);
    expect(result.module_reference_kind_summary.reduce((sum, item) => sum + item.references, 0))
      .toBe(result.module_references_found);
    expect(result.module_reference_kind_summary.map((item) => item.kind)).toEqual([
      "import", "import_type", "export", "export_type",
      "import_type_query", "import_equals", "require_call", "dynamic_import",
    ]);
    expect(result.module_reference_resolution_summary).toHaveLength(6);
    expect(result.module_reference_resolution_summary.reduce((sum, item) => sum + item.references, 0))
      .toBe(result.module_references_found);
    expect(result.module_reference_resolution_summary.map((item) => item.resolution)).toEqual([
      "resolved", "relative_specifier_unresolved", "path_alias_unresolved",
      "runtime_alias_unresolved", "external_package_unresolved", "builtin_module",
    ]);
    expect(result.reachable_identifier_candidates_found).toBe(
      result.files.reduce((sum, file) => sum + file.reachable_identifier_candidates.length, 0)
    );
    expect(result.files_with_reachable_identifiers).toBe(
      result.files.filter((file) => file.reachable_identifier_candidates.length > 0).length
    );
    expect(result.files.flatMap((file) => file.module_references).every((reference) =>
      reference.resolution === "resolved"
        ? typeof reference.target_path === "string"
        : reference.target_path === null
    )).toBe(true);
    expect(result.files.every((file) =>
      Array.isArray(file.identifiers) &&
      Array.isArray(file.consumer_markers) &&
      Array.isArray(file.module_references) &&
      Array.isArray(file.reachable_identifier_candidates)
    )).toBe(true);
    expect(result.files.some((file) =>
      file.module_references.some((reference) => reference.resolution === "resolved")
    )).toBe(true);
    const configuredAliasReferences = result.files.flatMap((file) => file.module_references)
      .filter((reference) => reference.specifier.startsWith("@/") ||
        reference.specifier.startsWith("@higgsfield-ai/icons/"));
    expect(configuredAliasReferences.length).toBeGreaterThan(0);
    expect(configuredAliasReferences.some((reference) => reference.resolution === "resolved")).toBe(true);
    const repositoryWorkspaceReferences = result.files.flatMap((file) => file.module_references);
    for (const specifier of ["@higgsfield/fnf/media", "@higgsfield/quanta/avatar"]) {
      expect(repositoryWorkspaceReferences.some((reference) =>
        reference.specifier === specifier && reference.resolution === "resolved"
      )).toBe(true);
    }
  });

  test("collects exact contract and registry identifiers with source hashes", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "schemas"), { recursive: true });
    const sourcePath = join(temporaryRoot, "schemas", "order.json");
    const source = JSON.stringify({
      $id: "urn:swenetr:contract:order-persistence:1.0.0",
      contract_id: "ORDER-PERSISTENCE",
      registry_id: "PDSE-ORDER-REGISTRY",
      consumer_id: "DB",
    }, null, 2);
    writeFileSync(sourcePath, source);

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["schemas"],
    });

    expect(result.mode).toBe("read_only_discovery");
    expect(result.consumer_assignment).toBe("not_performed");
    expect(result.review_state).toBe("evidence_pending_owner_review");
    expect(result.implementation_authorized).toBe(false);
    expect(result.files_scanned_with_evidence).toBe(1);
    expect(result.consumer_markers_found).toBe(1);
    expect(result.consumer_marker_summary).toHaveLength(15);
    expect(result.consumer_marker_summary.find((item) => item.consumer_id === "DB").sightings).toBe(1);
    expect(result.consumer_marker_summary.find((item) => item.consumer_id === "FIN").sightings).toBe(0);
    expect(result.identifiers_found).toBe(3);
    expect(result.files[0].path).toBe("schemas/order.json");
    expect(result.files[0].sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.files[0].consumer_markers).toEqual([{ consumer_id: "DB", line: 5, column: 3 }]);
    expect(result.files[0].identifiers.map(({ field, value }) => ({ field, value }))).toEqual([
      { field: "$id", value: "urn:swenetr:contract:order-persistence:1.0.0" },
      { field: "contract_id", value: "ORDER-PERSISTENCE" },
      { field: "registry_id", value: "PDSE-ORDER-REGISTRY" },
    ]);
    expect(result.files[0].identifiers.map((item) => item.line)).toEqual([2, 3, 4]);
    expect(result.files[0].identifiers.every((item) =>
      Number.isInteger(item.column) && item.column === 3
    )).toBe(true);
    expect(readFileSync(sourcePath, "utf8")).toBe(source);
  });

  test("does not parse documentation or SQL text as module source", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "docs"), { recursive: true });
    writeFileSync(join(temporaryRoot, "docs", "example.md"), [
      "Example:",
      'import { fake } from "./not-a-real-module";',
    ].join("\n"));
    writeFileSync(join(temporaryRoot, "docs", "example.sql"), '-- import { fake } from "./not-a-real-module";');

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["docs"],
    });

    expect(result.files).toEqual([]);
    expect(result.module_references_found).toBe(0);
  });

  test("ignores excluded directories and files without exact identifier fields", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "schemas"), { recursive: true });
    mkdirSync(join(temporaryRoot, "schemas", "node_modules"), { recursive: true });
    writeFileSync(join(temporaryRoot, "schemas", "plain.md"), "mentions ORDER-PERSISTENCE only in prose");
    writeFileSync(join(temporaryRoot, "schemas", "node_modules", "ignored.json"), '{"contract_id":"IGNORE"}');

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["schemas"],
    });

    expect(result.files).toEqual([]);
    expect(result.identifiers_found).toBe(0);
  });

  test("records explicit consumer markers without inventing contract dependencies", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), 'export const scope = { consumer_id: "FIN" };');
    writeFileSync(join(temporaryRoot, "src", "unknown.ts"), 'export const scope = { consumer_id: "OTHER" };');

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });

    expect(result.files_scanned_with_evidence).toBe(1);
    expect(result.identifiers_found).toBe(0);
    expect(result.consumer_markers_found).toBe(1);
    expect(result.consumer_marker_summary.find((item) => item.consumer_id === "FIN").sightings).toBe(1);
    expect(result.files[0].identifiers).toEqual([]);
    expect(result.files[0].consumer_markers).toEqual([{ consumer_id: "FIN", line: 1, column: 24 }]);
    expect(result.consumer_assignment).toBe("not_performed");
    expect(result.implementation_authorized).toBe(false);
  });

  test("records external packages, runtime aliases, and builtin module specifiers", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "local.ts"), "export const local = true;");
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), [
      'import React from "react";',
      'import { useQuery } from "@tanstack/react-query";',
      'import { readFile } from "node:fs";',
      'import path from "path";',
      'import Icon from "@/icons/missing";',
      'import Legacy from "~/legacy/missing";',
      'const lazy = import("dynamic-package");',
      'const local = require("./local");',
      'const commonjs = require("commonjs-package");',
      'const builtIn = require("node:path");',
    ].join("\n"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumer = result.files.find((file) => file.path === "src/consumer.ts");

    expect(consumer.module_references.map((reference) => ({
      specifier: reference.specifier,
      resolution: reference.resolution,
      target_path: reference.target_path,
    }))).toEqual([
      { specifier: "react", resolution: "external_package_unresolved", target_path: null },
      { specifier: "@tanstack/react-query", resolution: "external_package_unresolved", target_path: null },
      { specifier: "node:fs", resolution: "builtin_module", target_path: null },
      { specifier: "path", resolution: "builtin_module", target_path: null },
      { specifier: "@/icons/missing", resolution: "runtime_alias_unresolved", target_path: null },
      { specifier: "~/legacy/missing", resolution: "runtime_alias_unresolved", target_path: null },
      { specifier: "./local", resolution: "resolved", target_path: "src/local.ts" },
      { specifier: "commonjs-package", resolution: "external_package_unresolved", target_path: null },
      { specifier: "node:path", resolution: "builtin_module", target_path: null },
    ]);
    expect(result.external_module_references).toBe(3);
    expect(result.builtin_module_references).toBe(3);
    expect(result.unresolved_module_references).toBe(5);
  });

  test("resolves existing relative modules and preserves unresolved references", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    mkdirSync(join(temporaryRoot, "contracts"), { recursive: true });
    mkdirSync(join(temporaryRoot, "src", "features"), { recursive: true });
    mkdirSync(join(temporaryRoot, "src", "real-feature"), { recursive: true });
    mkdirSync(join(temporaryRoot, "src", "contracts"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "helper.ts"), 'import "./contracts/policy.json"; export const helper = true;');
    writeFileSync(join(temporaryRoot, "src", "loop.ts"), 'import "./consumer"; export const loop = true;');
    writeFileSync(join(temporaryRoot, "src", "contracts", "policy.json"), '{"contract_id":"POLICY-CONTRACT"}');
    writeFileSync(join(temporaryRoot, "contracts", "order.ts"), "export const contract = true;");
    writeFileSync(join(temporaryRoot, "src", "types.ts"), "export type Shape = string;");
    writeFileSync(join(temporaryRoot, "src", "features", "index.ts"), "export const feature = true;");
    writeFileSync(join(temporaryRoot, "src", "real-feature", "target.ts"), "export const target = true;");
    writeFileSync(join(temporaryRoot, "src", "modern.mts"), "export const modern = true;");
    writeFileSync(join(temporaryRoot, "src", "widget.jsx"), "export const widget = true;");
    writeFileSync(join(temporaryRoot, "src", "ambient.d.ts"), "export type Ambient = string;");
    symlinkSync(join(temporaryRoot, "src", "real-feature"), join(temporaryRoot, "src", "feature-alias"));
    symlinkSync(join(temporaryRoot, "src", "helper.ts"), join(temporaryRoot, "src", "linked.ts"));
    const source = [
      'import { helper } from "./helper";',
      'export { contract } from "../contracts/order";',
      'import type { Shape } from "./types";',
      'import { missing } from "./missing";',
      'import { feature } from "./features";',
      'import { linked } from "./linked";',
      'import { target } from "./feature-alias/target";',
      'import { modern } from "./modern";',
      'import { widget } from "./widget";',
      'import type { Ambient } from "./ambient";',
      'import { escape } from "../../../outside";',
      'import "./loop";',
      'const lazyModule = import("./lazy");',
      '// import { commented } from "./commented";',
      'type LazyShape = import("./types").Shape;',
      'export type { Shape } from "./types";',
      'import {',
      '  helper as multilineHelper,',
      '} from "./helper"',

    ].join("\n");
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), source);

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumerFile = result.files.find((file) => file.path === "src/consumer.ts");
    expect(consumerFile.module_references.map((item) => ({
      specifier: item.specifier,
      kind: item.kind,
      resolution: item.resolution,
    }))).toEqual([
      { specifier: "./helper", kind: "import", resolution: "resolved" },
      { specifier: "../contracts/order", kind: "export", resolution: "resolved" },
      { specifier: "./types", kind: "import_type", resolution: "resolved" },
      { specifier: "./missing", kind: "import", resolution: "relative_specifier_unresolved" },
      { specifier: "./features", kind: "import", resolution: "resolved" },
      { specifier: "./linked", kind: "import", resolution: "relative_specifier_unresolved" },
      { specifier: "./feature-alias/target", kind: "import", resolution: "relative_specifier_unresolved" },
      { specifier: "./modern", kind: "import", resolution: "resolved" },
      { specifier: "./widget", kind: "import", resolution: "resolved" },
      { specifier: "./ambient", kind: "import_type", resolution: "resolved" },
      { specifier: "../../../outside", kind: "import", resolution: "relative_specifier_unresolved" },
      { specifier: "./loop", kind: "import", resolution: "resolved" },
      { specifier: "./types", kind: "import_type_query", resolution: "resolved" },
      { specifier: "./types", kind: "export_type", resolution: "resolved" },
      { specifier: "./helper", kind: "import", resolution: "resolved" },
    ]);
    expect(consumerFile.module_references.map((item) => item.target_path)).toEqual([
      "src/helper.ts",
      "contracts/order.ts",
      "src/types.ts",
      null,
      "src/features/index.ts",
      null,
      null,
      "src/modern.mts",
      "src/widget.jsx",
      "src/ambient.d.ts",
      null,
      "src/loop.ts",
      "src/types.ts",
      "src/types.ts",
      "src/helper.ts",
    ]);
    expect(consumerFile.module_references.map((item) => item.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 19]);
    expect(result.module_references_found).toBe(17);
    expect(result.resolved_module_references).toBe(13);
    expect(result.unresolved_module_references).toBe(4);
    expect(consumerFile.reachable_identifier_candidates).toEqual([{
      source_path: "src/contracts/policy.json",
      field: "contract_id",
      value: "POLICY-CONTRACT",
      module_chain: ["src/helper.ts", "src/contracts/policy.json"],
    }]);
    expect(result.files.every((file) => Array.isArray(file.reachable_identifier_candidates))).toBe(true);
    expect(consumerFile.identifiers).toEqual([]);
    expect(consumerFile.consumer_markers).toEqual([]);
    expect(result.consumer_assignment).toBe("not_performed");
    expect(result.implementation_authorized).toBe(false);
  });

  test("captures TypeScript import-equals and inline type-only named imports", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "types.ts"), "export type Shape = string;");
    writeFileSync(join(temporaryRoot, "src", "legacy.ts"), "export const legacy = true;");
    writeFileSync(join(temporaryRoot, "src", "dynamic.ts"), "export const dynamic = true;");
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), [
      'import { type Shape } from "./types";',
      'import legacy = require("./legacy");',
      'void import("./dynamic", { with: { type: "json" } });',
      'void require("./legacy");',
      'void module.require("./legacy");',
      'const dynamicName = "./dynamic";',
      'void import(dynamicName);',
    ].join("\n"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumer = result.files.find((file) => file.path === "src/consumer.ts");

    expect(consumer.module_references.map((reference) => ({
      specifier: reference.specifier,
      kind: reference.kind,
      resolution: reference.resolution,
      target_path: reference.target_path,
    }))).toEqual([
      {
        specifier: "./types",
        kind: "import_type",
        resolution: "resolved",
        target_path: "src/types.ts",
      },
      {
        specifier: "./legacy",
        kind: "import_equals",
        resolution: "resolved",
        target_path: "src/legacy.ts",
      },
      {
        specifier: "./dynamic",
        kind: "dynamic_import",
        resolution: "resolved",
        target_path: "src/dynamic.ts",
      },
      {
        specifier: "./legacy",
        kind: "require_call",
        resolution: "resolved",
        target_path: "src/legacy.ts",
      },
      {
        specifier: "./legacy",
        kind: "require_call",
        resolution: "resolved",
        target_path: "src/legacy.ts",
      },
    ]);
  });

  test("resolves modern ESM and CommonJS TypeScript declaration extensions", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "esm-types.d.mts"), "export type EsmType = string;");
    writeFileSync(join(temporaryRoot, "src", "common-types.d.cts"), "export type CommonType = string;");
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), [
      'import type { EsmType } from "./esm-types";',
      'import type { CommonType } from "./common-types";',
    ].join("\n"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumer = result.files.find((file) => file.path === "src/consumer.ts");

    expect(consumer.module_references.map((reference) => ({
      specifier: reference.specifier,
      kind: reference.kind,
      resolution: reference.resolution,
      target_path: reference.target_path,
    }))).toEqual([
      {
        specifier: "./esm-types",
        kind: "import_type",
        resolution: "resolved",
        target_path: "src/esm-types.d.mts",
      },
      {
        specifier: "./common-types",
        kind: "import_type",
        resolution: "resolved",
        target_path: "src/common-types.d.cts",
      },
    ]);
  });

  test("resolves workspace package exports from local package manifests", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "packages", "sample", "src", "components", "button"), { recursive: true });
    mkdirSync(join(temporaryRoot, "src"), { recursive: true });
    writeFileSync(join(temporaryRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: {
        module: "ESNext",
        moduleResolution: "Bundler",
      },
    }));
    writeFileSync(join(temporaryRoot, "packages", "sample", "package.json"), JSON.stringify({
      name: "@sample/ui",
      exports: {
        ".": "./src/index.ts",
        "./feature": "./src/feature.ts",
        "./components/*": "./src/components/*/index.ts",
        "./escape": "../../../outside.ts",
      },
    }));
    writeFileSync(join(temporaryRoot, "packages", "sample", "src", "index.ts"), "export const root = true;");
    writeFileSync(join(temporaryRoot, "packages", "sample", "src", "feature.ts"), "export const feature = true;");
    writeFileSync(join(temporaryRoot, "packages", "sample", "src", "components", "button", "index.ts"), "export const button = true;");
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), [
      'import { root } from "@sample/ui";',
      'import { feature } from "@sample/ui/feature";',
      'import { button } from "@sample/ui/components/button";',
      'import { escape } from "@sample/ui/escape";',
    ].join("\n"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumer = result.files.find((file) => file.path === "src/consumer.ts");

    expect(consumer.module_references.map((reference) => ({
      specifier: reference.specifier,
      resolution: reference.resolution,
      target_path: reference.target_path,
    }))).toEqual([
      {
        specifier: "@sample/ui",
        resolution: "resolved",
        target_path: "packages/sample/src/index.ts",
      },
      {
        specifier: "@sample/ui/feature",
        resolution: "resolved",
        target_path: "packages/sample/src/feature.ts",
      },
      {
        specifier: "@sample/ui/components/button",
        resolution: "resolved",
        target_path: "packages/sample/src/components/button/index.ts",
      },
    ]);
  });

  test("resolves only path aliases explicitly declared by tsconfig", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "src", "contracts"), { recursive: true });
    mkdirSync(join(temporaryRoot, "src", "real"), { recursive: true });
    writeFileSync(join(temporaryRoot, "src", "real", "target.ts"), "export const target = true;");
    symlinkSync(join(temporaryRoot, "src", "real"), join(temporaryRoot, "src", "linked"), "dir");
    writeFileSync(join(temporaryRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: {
        module: "ESNext",
        moduleResolution: "Bundler",
        paths: { "@/*": ["src/*"] },
      },
    }));
    writeFileSync(join(temporaryRoot, "src", "contracts", "policy.ts"), 'export const contract_id = "ALIASED-CONTRACT";');
    writeFileSync(join(temporaryRoot, "src", "consumer.ts"), [
      'import { contract_id } from "@/contracts/policy";',
      'import { target } from "@/linked/target";',
    ].join("\n"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    });
    const consumer = result.files.find((file) => file.path === "src/consumer.ts");

    expect(consumer.module_references).toEqual([
      {
        specifier: "@/contracts/policy",
        kind: "import",
        line: 1,
        column: 29,
        resolution: "resolved",
        target_path: "src/contracts/policy.ts",
      },
      {
        specifier: "@/linked/target",
        kind: "import",
        line: 2,
        column: 24,
        resolution: "path_alias_unresolved",
        target_path: null,
      },
    ]);
    expect(consumer.reachable_identifier_candidates).toEqual([{
      source_path: "src/contracts/policy.ts",
      field: "contract_id",
      value: "ALIASED-CONTRACT",
      module_chain: ["src/contracts/policy.ts"],
    }]);
  });

  test("treats absent optional scan roots as empty instead of symlinks", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["schemas", "migrations", "drizzle"],
    });

    expect(result.files).toEqual([]);
    expect(result.files_scanned_with_evidence).toBe(0);
  });

  test("rejects a symlinked tsconfig instead of reading outside the repository", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    const externalConfigRoot = mkdtempSync(join(tmpdir(), "pdse-config-"));
    writeFileSync(join(externalConfigRoot, "tsconfig.json"), JSON.stringify({
      compilerOptions: { paths: { "@/*": ["outside/*"] } },
    }));
    symlinkSync(join(externalConfigRoot, "tsconfig.json"), join(temporaryRoot, "tsconfig.json"), "file");

    expect(() => collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["src"],
    })).toThrow("tsconfig.json must not be a symbolic link");

    rmSync(externalConfigRoot, { recursive: true, force: true });
  });

  test("rejects scan roots that traverse symbolic-link directories", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    const target = join(temporaryRoot, "outside-target");
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "escape.json"), '{"contract_id":"OUTSIDE-CONTRACT"}');
    symlinkSync(target, join(temporaryRoot, "linked"), "dir");

    expect(() => collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["linked"],
    })).toThrow("Scan root traverses a symbolic link");
  });

  test("rejects scan roots that escape the repository", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    expect(() => collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["../outside"],
    })).toThrow("Scan root escapes repository root");
  });

  test("deduplicates repeated and overlapping scan roots", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "schemas", "nested"), { recursive: true });
    writeFileSync(join(temporaryRoot, "schemas", "nested", "contract.json"), '{"contract_id":"NESTED-CONTRACT"}');

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["./schemas", "schemas/nested", "schemas"],
    });

    expect(result.scanned_roots).toEqual(["schemas"]);
    expect(result.files.map((file) => file.path)).toEqual(["schemas/nested/contract.json"]);
    expect(result.identifiers_found).toBe(1);
  });

  test("does not allow explicit roots to bypass excluded directory rules", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "node_modules", "sample"), { recursive: true });
    writeFileSync(join(temporaryRoot, "node_modules", "sample", "index.ts"), 'export const contract_id = "EXCLUDED-CONTRACT";');

    const result = collectSourceEvidence({
      repositoryRoot: temporaryRoot,
      roots: ["node_modules/sample"],
    });

    expect(result.scanned_roots).toEqual([]);
    expect(result.files).toEqual([]);
  });

  test("returns deterministic evidence ordering", () => {
    temporaryRoot = mkdtempSync(join(tmpdir(), "pdse-evidence-"));
    mkdirSync(join(temporaryRoot, "schemas"), { recursive: true });
    writeFileSync(join(temporaryRoot, "schemas", "z.json"), '{"contract_id":"Z-CONTRACT"}');
    writeFileSync(join(temporaryRoot, "schemas", "a.json"), '{"contract_id":"A-CONTRACT"}');

    const first = collectSourceEvidence({ repositoryRoot: temporaryRoot, roots: ["schemas"] });
    const second = collectSourceEvidence({ repositoryRoot: temporaryRoot, roots: ["schemas"] });
    expect(first).toEqual(second);
    expect(first.files.map((file) => file.path)).toEqual(["schemas/a.json", "schemas/z.json"]);
  });
});
