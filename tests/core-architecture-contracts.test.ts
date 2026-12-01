import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const schemaDirectory = join(import.meta.dir, "../schemas");
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(join(schemaDirectory, name), "utf8")) as T;

type CoreArchitecture = {
  planes: Array<{ id: string }>;
  contexts: Array<{
    id: string;
    plane: string;
    owns: string[];
    must_not_own: string[];
  }>;
};
type AggregateCatalog = {
  aggregates: Array<{
    id: string;
    owner: string;
    identity: string;
    invariant: string;
    status: string;
  }>;
};
type JourneyMap = {
  actors: string[];
  journeys: Array<{
    id: string;
    actors: string[];
    surfaces: string[];
    implemented_evidence?: string[];
    missing_or_unverified?: string[];
  }>;
};

const architecture = load<CoreArchitecture>("swenetr-core-architecture-v1.json");
const catalog = load<AggregateCatalog>("swenetr-core-entity-aggregate-catalog-v1.json");
const identity = load<Record<string, unknown> & {
  implementation_authorized: boolean;
  schema_changes_authorized: boolean;
  runtime_permission_changes_authorized: boolean;
  principal_types: Array<{ id: string }>;
}>("swenetr-identity-authorization-model-v1.json");
const lifecycle = load<Record<string, unknown> & {
  implementation_authorized: boolean;
  schema_migrations_authorized: boolean;
  financial_writes_authorized: boolean;
  production_release_authorized: boolean;
}>("swenetr-order-route-inventory-state-machines-v1.json");
const finance = load<Record<string, unknown> & {
  implementation_authorized: boolean;
  schema_migrations_authorized: boolean;
  financial_writes_authorized: boolean;
  settlement_authorized: boolean;
  production_release_authorized: boolean;
  commercial_policy: {
    historical_policy_applicability: string;
    historical_source_facts_mutable: boolean;
    historical_adjustment_mode: string;
    historical_adjustment_execution_status: string;
  };
}>("swenetr-financial-source-of-truth-v1.json");
const internalContracts = load<{
  contract_kinds: string[];
  invariants: string[];
  delivery_semantics: unknown;
  non_authorization: boolean;
}>("swenetr-internal-contracts-v1.json");
const ai = load<{ non_authorization: boolean; hard_prohibitions: string[] }>(
  "swenetr-ai-operating-architecture-v1.json",
);
const integrations = load<{ non_authorization: boolean; default_disabled: boolean }>(
  "swenetr-integration-capability-gateway-v1.json",
);
const journeys = load<JourneyMap>("swenetr-role-journeys-ui-map-v1.json");
const reconciliation = load<{
  non_authorization: boolean;
  inspected_paths: string[];
  route_surface_inventory: Array<{ file: string }>;
}>("swenetr-core-source-reconciliation-v1.json");

test("core architecture has seven unique planes and fifteen correctly assigned contexts", () => {
  const planeIds = architecture.planes.map((plane) => plane.id);
  expect(planeIds).toHaveLength(7);
  expect(new Set(planeIds).size).toBe(planeIds.length);

  const contextIds = architecture.contexts.map((context) => context.id);
  expect(contextIds).toHaveLength(15);
  expect(new Set(contextIds).size).toBe(contextIds.length);

  for (const context of architecture.contexts) {
    expect(planeIds).toContain(context.plane);
    expect(context.owns.length).toBeGreaterThan(0);
    expect(context.must_not_own.length).toBeGreaterThan(0);
    expect(context.owns.filter((fact) => context.must_not_own.includes(fact))).toEqual([]);
  }
});

test("aggregate catalog defines twenty-nine unique, owned and invariant-bearing aggregates", () => {
  const ids = catalog.aggregates.map((aggregate) => aggregate.id);
  expect(ids).toHaveLength(29);
  expect(new Set(ids).size).toBe(ids.length);

  for (const aggregate of catalog.aggregates) {
    expect(aggregate.owner.trim().length).toBeGreaterThan(0);
    expect(aggregate.identity.trim().length).toBeGreaterThan(0);
    expect(aggregate.invariant.trim().length).toBeGreaterThan(0);
    expect(aggregate.status.trim().length).toBeGreaterThan(0);
  }
});

test("identity, lifecycle and financial architecture documents do not authorize implementation or money movement", () => {
  expect(identity.implementation_authorized).toBe(false);
  expect(identity.schema_changes_authorized).toBe(false);
  expect(identity.runtime_permission_changes_authorized).toBe(false);

  expect(lifecycle.implementation_authorized).toBe(false);
  expect(lifecycle.schema_migrations_authorized).toBe(false);
  expect(lifecycle.financial_writes_authorized).toBe(false);
  expect(lifecycle.production_release_authorized).toBe(false);

  expect(finance.implementation_authorized).toBe(false);
  expect(finance.schema_migrations_authorized).toBe(false);
  expect(finance.financial_writes_authorized).toBe(false);
  expect(finance.settlement_authorized).toBe(false);
  expect(finance.production_release_authorized).toBe(false);
  expect(finance.commercial_policy.historical_policy_applicability).toBe(
    "retroactive_to_eligible_historical_transactions",
  );
  expect(finance.commercial_policy.historical_source_facts_mutable).toBe(false);
  expect(finance.commercial_policy.historical_adjustment_mode).toBe(
    "append_only_compensating_entries",
  );
  expect(finance.commercial_policy.historical_adjustment_execution_status).toBe(
    "read_only_analysis_only_no_adjustment_writer",
  );
});

test("internal contracts distinguish command, query and event without enabling an outbox implementation", () => {
  expect(internalContracts.contract_kinds.includes("command")).toBe(true);
  expect(internalContracts.contract_kinds.includes("query")).toBe(true);
  expect(internalContracts.contract_kinds.includes("event")).toBe(true);
  expect(internalContracts.invariants).toContain(
    "Commands express intent; events record committed facts",
  );
  expect(internalContracts.delivery_semantics).toBeDefined();
  expect(internalContracts.non_authorization).toBe(true);
});

test("AI and integration architecture remain bounded and disabled by default", () => {
  expect(ai.non_authorization).toBe(true);
  expect(ai.hard_prohibitions.length).toBeGreaterThan(0);
  expect(integrations.non_authorization).toBe(true);
  expect(integrations.default_disabled).toBe(true);
});

test("role journey map uses declared actors, unique journeys and real source paths for implementation evidence", () => {
  const actorIds = new Set(journeys.actors);
  const journeyIds = journeys.journeys.map((journey) => journey.id);
  expect(journeyIds).toHaveLength(10);
  expect(new Set(journeyIds).size).toBe(journeyIds.length);

  for (const journey of journeys.journeys) {
    expect(journey.actors.length).toBeGreaterThan(0);
    expect(journey.surfaces.length).toBeGreaterThan(0);
    for (const actor of journey.actors) expect(actorIds.has(actor)).toBe(true);
    expect(new Set(journey.missing_or_unverified ?? []).size).toBe(
      (journey.missing_or_unverified ?? []).length,
    );

    for (const evidence of journey.implemented_evidence ?? []) {
      if (evidence.startsWith("src/")) {
        expect(existsSync(join(import.meta.dir, "..", evidence))).toBe(true);
      }
    }
  }
});

test("source reconciliation references existing inspected files and route modules", () => {
  expect(reconciliation.non_authorization).toBe(true);
  for (const path of reconciliation.inspected_paths) {
    expect(existsSync(join(import.meta.dir, "..", path))).toBe(true);
  }
  for (const route of reconciliation.route_surface_inventory) {
    expect(existsSync(join(import.meta.dir, "..", route.file))).toBe(true);
  }
});
