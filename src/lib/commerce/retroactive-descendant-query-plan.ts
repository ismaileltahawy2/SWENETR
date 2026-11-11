/**
 * Closed, read-only query-plan descriptors for retroactive descendant scans.
 * This module does not execute SQL or claim a database snapshot.
 */
import {
  RETROACTIVE_DESCENDANT_FAMILIES,
  type RetroactiveDescendantFamilyId,
} from "./retroactive-descendant-family-ids";
import {
  RETROACTIVE_DESCENDANT_FAMILY_MAP,
  type RetroactiveDescendantFamilyMapping,
} from "./retroactive-descendant-family-map";

export type RetroactiveDescendantQueryPlan = {
  familyId: RetroactiveDescendantFamilyId;
  source: { kind: "table" | "view"; name: string; migration: string };
  allocationScope: "direct" | "parent_join_required";
  cursor: readonly string[];
  lineagePath?: readonly string[];
  discriminator?: {
    column: string;
    equals?: string;
    notEquals?: string;
    oneOf?: readonly string[];
  };
  readOnly: true;
  executionAuthorized: false;
};

export type RetroactiveDescendantPlanResult =
  | { status: "ready"; plan: RetroactiveDescendantQueryPlan }
  | { status: "blocked"; familyId: RetroactiveDescendantFamilyId; reason: string };

function toPlan(
  familyId: RetroactiveDescendantFamilyId,
  mapping: Exclude<RetroactiveDescendantFamilyMapping, { status: "not_verified" }>,
): RetroactiveDescendantQueryPlan {
  const source = mapping.status === "verified_view"
    ? { kind: "view" as const, name: mapping.view, migration: mapping.migration }
    : { kind: "table" as const, name: mapping.table, migration: mapping.migration };
  return {
    familyId,
    source,
    allocationScope: mapping.allocationScope,
    cursor: mapping.cursor,
    ...(mapping.lineagePath ? { lineagePath: mapping.lineagePath } : {}),
    ...("discriminator" in mapping ? { discriminator: mapping.discriminator } : {}),
    readOnly: true,
    executionAuthorized: false,
  };
}

export function buildRetroactiveDescendantQueryPlan(
  familyId: RetroactiveDescendantFamilyId,
): RetroactiveDescendantPlanResult {
  const mapping = RETROACTIVE_DESCENDANT_FAMILY_MAP[familyId];
  if (mapping.status === "not_verified") {
    return { status: "blocked", familyId, reason: mapping.reason };
  }
  return { status: "ready", plan: toPlan(familyId, mapping) };
}

export function buildRetroactiveDescendantQueryPlanInventory(): RetroactiveDescendantPlanResult[] {
  return RETROACTIVE_DESCENDANT_FAMILIES.map(buildRetroactiveDescendantQueryPlan);
}
