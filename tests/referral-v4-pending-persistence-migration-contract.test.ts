import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../migrations/0285_referral_v4_pending_currency_plans.sql", import.meta.url), "utf8");
const planner = readFileSync(new URL("../src/lib/commerce/referral-v4-settlement-plan.ts", import.meta.url), "utf8");
const evidence = readFileSync(new URL("../src/lib/commerce/referral-v3-order-evidence.ts", import.meta.url), "utf8");
const design = readFileSync(new URL("../docs/REFERRAL-V4-PENDING-PERSISTENCE-DESIGN-20261125.md", import.meta.url), "utf8");

test("V4 currency pending schema is distinct from V2 destination and cash ledgers", () => {
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_plans");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_lines");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_budget_surplus_entries");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_plan_commits");
  expect(migration).toContain("unit_domain TEXT NOT NULL CHECK(unit_domain='currency_minor')");
  expect(migration).not.toContain("INSERT INTO commission_allocations");
  expect(migration).not.toContain("INSERT INTO budget_surplus_entries");
  expect(migration).not.toContain("UPDATE commission_pending_vault SET state");
});

test("V4 plan binds to the exact fulfilled V2 source commit and currency snapshot", () => {
  expect(migration).toContain("source_destination_commit_id");
  expect(migration).toContain("source_fulfillment_evidence_sha256=c.evidence_sha256");
  expect(migration).toContain("v.destination_plan_status='snapshot_approved_pending'");
  expect(migration).toContain("o.status='fulfilled'");
  expect(migration).toContain("NEW.currency_definition_version_id=o.currency_definition_version_id");
  expect(migration).toContain("d.approval_status='approved'");
  expect(migration).toContain("json_extract(NEW.plan_json,'$.snapshotCanonicalMaterial')=NEW.evidence_json");
});

test("V4 line schema preserves nullable subpaths for held and surplus outcomes", () => {
  expect(migration).toContain("subpath TEXT CHECK(subpath IS NULL");
  expect(migration).toContain("disposition='held' AND recipient_id IS NULL AND subpath IS NULL");
  expect(migration).toContain("disposition='budget_surplus' AND recipient_id IS NULL AND subpath IS NULL");
  expect(migration).toContain("mechanism='vertical' OR subpath IS NULL OR subpath='horizontal_merchant'");
  expect(migration).toContain("mechanism='horizontal' OR subpath IS NULL OR subpath IN ('vertical_merchant','vertical_customer')");
  expect(migration).toContain("o.customer_user_id IS NULL OR NEW.recipient_id<>o.customer_user_id");
  expect(migration).toContain("JOIN json_each(e.value,'$[6]') b");
  expect(migration).toContain("CAST(b.key AS INTEGER)=NEW.depth_from_root");
  expect(migration).toContain("NEW.disposition_reason<>'verified_absent'");
  expect(migration).toContain("NEW.disposition_reason<>'fractional_remainder'");
});

test("V4 commit proves independent vertical and horizontal conservation and exact line materialization", () => {
  expect(migration).toContain("COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='vertical'");
  expect(migration).toContain("COALESCE(SUM(amount_minor),0) FROM commission_pending_referral_v4_lines l WHERE l.plan_id=p.id AND mechanism='horizontal'");
  expect(migration).toContain("NOT EXISTS (\n   SELECT 1 FROM json_each(p.plan_json,'$.lines') x");
  expect(migration).toContain("commission_pending_referral_v4_budget_surplus_entries");
  expect(migration).toContain("trg_pending_referral_v4_line_insert_guard");
  expect(migration).toContain("trg_pending_referral_v4_surplus_insert_guard");
});

test("V4 pending records are append-only and close inserts after commit", () => {
  expect(migration).toContain("EXISTS (SELECT 1 FROM commission_pending_referral_v4_plan_commits c WHERE c.plan_id=NEW.plan_id)");
  expect(migration).toContain("trg_pending_referral_v4_plan_no_update");
  expect(migration).toContain("trg_pending_referral_v4_plan_no_delete");
  expect(migration).toContain("trg_pending_referral_v4_line_no_update");
  expect(migration).toContain("trg_pending_referral_v4_line_no_delete");
  expect(migration).toContain("trg_pending_referral_v4_surplus_no_update");
  expect(migration).toContain("trg_pending_referral_v4_surplus_no_delete");
  expect(migration).toContain("trg_pending_referral_v4_commit_no_update");
  expect(migration).toContain("trg_pending_referral_v4_commit_no_delete");
});

test("pure V4 planner preserves the canonical evidence and separate unit-domain outputs", () => {
  expect(planner).toContain("REFERRAL_SETTLEMENT_POLICY_V4");
  expect(planner).toContain("snapshotCanonicalMaterial: snapshot.snapshotCanonicalMaterial");
  expect(planner).toContain("totalAccountedMinor !== totalInputMinor");
  expect(planner).toContain("totalInputTahawy !== totalAccountedTahawy");
  expect(evidence).toContain("referral-channel-v3-sole-available-mechanism-transfer");
  expect(evidence).toContain("snapshotCanonicalMaterial: JSON.stringify(digestMaterial)");
});

test("design keeps currency projections and TAHAWY source-pool evidence explicitly separated", () => {
  expect(design).toContain("TAHAWY remains excluded");
  expect(design).toContain("independent immutable source-pool snapshot");
  expect(design).toContain("every V4 surplus line has exactly one matching mirror");
  expect(design).toContain("unfunded");
  expect(planner).toContain("totalInputTahawy !== totalAccountedTahawy");
});
