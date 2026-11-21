import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";
import {
  buildPdseP0AFinancialLineageProjection,
  verifyPdseP0AFinancialLineageMap,
} from "../scripts/verify-pdse-p0a-financial-lineage-map.mjs";

const sourceMap = JSON.parse(readFileSync(new URL("../schemas/pdse-domain-source-evidence-map.json", import.meta.url), "utf8"));
const map = JSON.parse(readFileSync(new URL("../schemas/pdse-p0a-financial-lineage-map.json", import.meta.url), "utf8"));

describe("PDSE P0-A financial source-to-consumer lineage", () => {
  test("validates the audited monetary and currency-definition flows without granting implementation authority", () => {
    expect(verifyPdseP0AFinancialLineageMap(map, sourceMap)).toEqual([]);
    expect(map.flows.map((flow) => flow.flow_id)).toEqual([
      "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION",
      "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
      "P0A-FX-REPORTING-CONVERSION",
      "P0A-MERCHANT-INVENTORY-AND-ORDER-LIST",
      "P0A-MERCHANT-SALES-KPI",
      "P0A-OWNER-BUDGET-SURPLUS",
      "P0A-PUBLIC-STOREFRONT-PRICE",
      "P0A-TAHAWY-AGGREGATION-CONTEXT",
      "P0A-ASSOCIATION-PAIRED-LEDGER-CONSERVATION",
      "P0A-CURRENCY-PRECISION-READ-DISPLAY",
      "P0A-CURRENCY-DEFINITION-REGISTRY",
    ]);
    expect(map.policy).toEqual({
      implementation_authorized: false,
      writes_authorized: false,
      migrations_authorized: false,
      ownership_authorized: false,
      production_authorized: false,
    });
    const allocation = map.flows.find((flow) =>
      flow.flow_id === "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION"
    );
    expect(allocation.nodes.find((node) => node.node_id === "allocation-release-provenance-gap").kind)
      .toBe("unverified_gap");
    expect(allocation.nodes.find((node) => node.node_id === "commission-allocation-row").symbol)
      .toMatch(/no minor digits or definition release ID/);
    const checkout = map.flows.find((flow) =>
      flow.flow_id === "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT"
    );
    expect(checkout.nodes.find((node) => node.node_id === "checkout-precision-migration")).toMatchObject({
      kind: "schema_migration",
      file_id: "MIG-PRODUCT-ORDER-PRECISION",
      status: "source_verified",
    });
    expect(checkout.nodes.find((node) => node.node_id === "checkout-migration-test")).toMatchObject({
      kind: "test_source",
      file_id: "TEST-MIGRATION-HISTORICAL-BACKFILL",
      status: "partial_test_only",
    });
    const tahawy = map.flows.find((flow) =>
      flow.flow_id === "P0A-TAHAWY-AGGREGATION-CONTEXT"
    );
    expect(tahawy.nodes.find((node) => node.node_id === "tahawy-source-precision-migration")).toMatchObject({
      kind: "schema_migration",
      file_id: "MIG-TAHAWY-PRECISION-SNAPSHOT",
    });
    expect(tahawy.limitations.join(" ")).toMatch(/release ID|definition release/i);

    const readDisplay = map.flows.find((flow) =>
      flow.flow_id === "P0A-CURRENCY-PRECISION-READ-DISPLAY"
    );
    expect(readDisplay.nodes.find((node) => node.node_id === "currency-release-read-display-gap").symbol)
      .toMatch(/aggregates group by currency and numeric digits/);
    expect(readDisplay.nodes.find((node) => node.node_id === "customer-orders-currency-display")).toMatchObject({
      kind: "ui_consumer",
      file_id: "UI-CUSTOMER-ORDERS",
      status: "consumer_verified",
    });
    expect(readDisplay.nodes.find((node) => node.node_id === "customer-orders-query-tests")).toMatchObject({
      kind: "test_source",
      file_id: "TEST-CUSTOMER-ORDER-QUERIES",
      status: "partial_test_only",
    });
    expect(readDisplay.nodes.find((node) => node.node_id === "ai-task-currency-display")).toMatchObject({
      kind: "ui_consumer",
      file_id: "UI-AI-WORKSPACE",
      status: "consumer_verified",
    });
    expect(readDisplay.nodes.find((node) => node.node_id === "ai-task-currency-formatter")).toMatchObject({
      kind: "presentation_formatter",
      file_id: "SRC-AI-TASK-CURRENCY-FORMATTER",
      status: "source_verified",
    });
    const fx = map.flows.find((flow) => flow.flow_id === "P0A-FX-REPORTING-CONVERSION");
    expect(fx.nodes.find((node) => node.node_id === "fx-source-order-precision")).toMatchObject({
      kind: "api_projection",
      file_id: "SRC-COMMERCE-API",
    });
    expect(fx.nodes.find((node) => node.node_id === "fx-target-runtime-precision")).toMatchObject({
      kind: "pure_validator",
      file_id: "SRC-CURRENCY-MINOR-UNITS",
    });
    expect(fx.nodes.find((node) => node.node_id === "fx-ui-gap").symbol)
      .toMatch(/no verified rendered storefront/);
  });


  test("keeps the currency-definition candidate non-operational and its release gates explicit", () => {
    const registry = map.flows.find((flow) => flow.flow_id === "P0A-CURRENCY-DEFINITION-REGISTRY");
    expect(registry.nodes.find((node) => node.node_id === "iso4217-list-one-candidate-artifact")).toMatchObject({
      kind: "reference_artifact",
      file_id: "ARTIFACT-ISO4217-LIST-ONE-CANDIDATE",
      status: "candidate_only",
    });
    expect(registry.nodes.filter((node) => node.kind === "unverified_gap").map((node) => node.node_id)).toEqual([
      "official-six-artifact-origin-gap",
      "currency-source-reuse-rights-gap",
      "currency-registry-persistence-gap",
      "currency-owner-approval-activation-gap",
      "currency-writer-release-propagation-gap",
    ]);
    expect(registry.nodes.find((node) => node.node_id === "iso4217-list-one-artifact-validator")).toMatchObject({
      kind: "pure_validator",
      file_id: "SRC-ISO4217-LIST-ONE-VALIDATOR",
      status: "source_verified",
    });
    expect(registry.nodes.find((node) => node.node_id === "currency-artifact-ci-pipeline")).toMatchObject({
      kind: "verification_pipeline",
      file_id: "CI-CIRCLECI",
      status: "source_verified",
    });
    expect(registry.nodes.find((node) => node.node_id === "cldr49-currency-precision-candidate")).toMatchObject({
      kind: "reference_artifact",
      file_id: "ARTIFACT-CLDR49-CURRENCY-DATA",
      status: "candidate_only",
    });
    expect(registry.nodes.find((node) => node.node_id === "cldr49-currency-precision-validator")).toMatchObject({
      kind: "pure_validator",
      file_id: "SRC-CLDR49-CURRENCY-VALIDATOR",
      status: "source_verified",
    });
    expect(registry.limitations.join(" ")).toMatch(/not the ISO 4217 Maintenance Agency/);
    expect(registry.limitations.join(" ")).toMatch(/does not prove direct capture from the official SIX endpoint/);
    expect(registry.limitations.join(" ")).toMatch(/field-level commercial reuse rights remain separate open gates/);
  });

  test("projects only flows intersecting the impacted domain layers", () => {
    const finance = buildPdseP0AFinancialLineageProjection(
      map, ["finance"], sourceMap, "a".repeat(64),
    );
    expect(finance.affected_flow_ids).toEqual([
      "P0A-COMMISSION-ALLOCATION-DESCENDANT-PRECISION",
      "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
      "P0A-FX-REPORTING-CONVERSION",
      "P0A-MERCHANT-INVENTORY-AND-ORDER-LIST",
      "P0A-MERCHANT-SALES-KPI",
      "P0A-OWNER-BUDGET-SURPLUS",
      "P0A-PUBLIC-STOREFRONT-PRICE",
      "P0A-TAHAWY-AGGREGATION-CONTEXT",
      "P0A-ASSOCIATION-PAIRED-LEDGER-CONSERVATION",
      "P0A-CURRENCY-PRECISION-READ-DISPLAY",
      "P0A-CURRENCY-DEFINITION-REGISTRY",
    ]);
    expect(finance.implementation_authorized).toBe(false);
    expect(finance.writes_authorized).toBe(false);
    expect(finance.migrations_authorized).toBe(false);

    const uiOnly = buildPdseP0AFinancialLineageProjection(
      map, ["ui"], sourceMap, "b".repeat(64),
    );
    expect(uiOnly.affected_flow_ids).toEqual([
      "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT",
      "P0A-FX-REPORTING-CONVERSION",
      "P0A-MERCHANT-INVENTORY-AND-ORDER-LIST",
      "P0A-MERCHANT-SALES-KPI",
      "P0A-OWNER-BUDGET-SURPLUS",
      "P0A-PUBLIC-STOREFRONT-PRICE",
      "P0A-TAHAWY-AGGREGATION-CONTEXT",
      "P0A-CURRENCY-PRECISION-READ-DISPLAY",
    ]);
  });

  test("requires every schema migration node to link partial test-source evidence", () => {
    const tampered = structuredClone(map);
    const checkout = tampered.flows.find((flow) =>
      flow.flow_id === "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT"
    );
    checkout.edges = checkout.edges.filter((edge) =>
      !(edge.from === "checkout-precision-migration" && edge.to === "checkout-migration-test")
    );
    expect(verifyPdseP0AFinancialLineageMap(tampered, sourceMap)).toContain(
      "flow P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT schema migration checkout-precision-migration must link to partial test-source evidence",
    );
  });

  test("rejects unsupported node kinds rather than silently classifying migration evidence", () => {
    const tampered = structuredClone(map);
    tampered.flows.find((flow) => flow.flow_id === "P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT")
      .nodes.find((node) => node.node_id === "checkout-precision-migration").kind = "unknown_schema";
    expect(verifyPdseP0AFinancialLineageMap(tampered, sourceMap)).toContain(
      "flow P0A-CUSTOMER-CHECKOUT-ORDER-SNAPSHOT node 5 has invalid identity or evidence metadata",
    );
  });

  test("rejects a node that claims a layer outside its source-file assignment", () => {
    const tampered = structuredClone(map);
    tampered.flows.find((flow) => flow.flow_id === "P0A-PUBLIC-STOREFRONT-PRICE")
      .nodes.find((node) => node.node_id === "storefront-api").layer_ids.push("L10");
    expect(verifyPdseP0AFinancialLineageMap(tampered, sourceMap)).toContain(
      "flow P0A-PUBLIC-STOREFRONT-PRICE node storefront-api claims a layer not assigned to its source file",
    );
  });

  test("rejects source line ranges beyond the pinned source file", () => {
    const tampered = structuredClone(map);
    tampered.flows.find((flow) => flow.flow_id === "P0A-PUBLIC-STOREFRONT-PRICE")
      .nodes.find((node) => node.node_id === "storefront-api").line_end = 999999;
    expect(verifyPdseP0AFinancialLineageMap(tampered, sourceMap)).toContain(
      "flow P0A-PUBLIC-STOREFRONT-PRICE node storefront-api line range exceeds its pinned source file",
    );
  });

  test("rejects a gap represented as if it were a verified source file", () => {
    const tampered = structuredClone(map);
    tampered.flows.find((flow) => flow.flow_id === "P0A-MERCHANT-SALES-KPI")
      .nodes.find((node) => node.node_id === "merchant-kpi-tuple-gap").file_id = "SRC-COMMERCE-API";
    expect(verifyPdseP0AFinancialLineageMap(tampered, sourceMap)).toContain(
      "flow P0A-MERCHANT-SALES-KPI gap node merchant-kpi-tuple-gap must not claim a verified file or line range",
    );
  });

  test("rejects unknown source IDs and dangling lineage edges", () => {
    const tampered = structuredClone(map);
    const ownerFlow = tampered.flows.find((flow) => flow.flow_id === "P0A-OWNER-BUDGET-SURPLUS");
    ownerFlow.nodes.find((node) => node.node_id === "surplus-api").file_id = "SRC-NOT-REAL";
    ownerFlow.edges[0].to = "missing-node";
    const errors = verifyPdseP0AFinancialLineageMap(tampered, sourceMap);
    expect(errors).toContain("flow P0A-OWNER-BUDGET-SURPLUS node surplus-api references an unknown source file");
    expect(errors).toContain("flow P0A-OWNER-BUDGET-SURPLUS edge 1 has invalid endpoints or status");
  });
});
