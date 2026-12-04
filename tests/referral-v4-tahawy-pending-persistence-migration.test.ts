import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const migration=readFileSync(new URL("../migrations/0308_referral_v4_pending_tahawy_plans.sql",import.meta.url),"utf8");
const writer=readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-writer.ts",import.meta.url),"utf8");
const fulfillment=readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts",import.meta.url),"utf8");

test("V4 TAHAWY uses a distinct exact TEXT unit domain and does not create a second canonical journal",()=>{
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_tahawy_plans");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_tahawy_lines");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_tahawy_budget_surplus_entries");
  expect(migration).toContain("CREATE TABLE commission_pending_referral_v4_tahawy_plan_commits");
  expect(migration).toContain("unit_domain TEXT NOT NULL CHECK(unit_domain='tahawy_units')");
  expect(migration).toContain("amount_tahawy TEXT NOT NULL");
  expect(migration).not.toContain("REAL");
  expect(migration).not.toContain("CAST(amount_tahawy AS");
  expect(migration).not.toContain("INSERT INTO commission_ledger_entries");
  expect(migration).not.toContain("INSERT INTO commission_allocations");
  expect(migration).not.toContain("UPDATE commission_pending_vault SET state");
});

test("V4 TAHAWY source pools bind to exact immutable vault values and both V4 evidence commits",()=>{
  expect(migration).toContain("NEW.vertical_pool_tahawy=v.referral_tree_share_tahawy");
  expect(migration).toContain("NEW.horizontal_pool_tahawy=v.transaction_referral_share_tahawy");
  expect(migration).toContain("$.snapshot.tahawyComponents.referralTree");
  expect(migration).toContain("$.snapshot.tahawyComponents.transactionReferral");
  expect(migration).toContain("NEW.evidence_json=cp.evidence_json");
  expect(migration).toContain("$.snapshotCanonicalMaterial')=NEW.evidence_json");
  expect(migration).toContain("NEW.evidence_sha256=cc.evidence_sha256");
  expect(migration).toContain("NEW.source_fulfillment_evidence_sha256=dc.evidence_sha256");
  expect(migration).toContain("JOIN commission_pending_tahawy_plan_commits tc");
});

test("V4 TAHAWY lines are unique projections of canonical pending TAHAWY lines",()=>{
  expect(migration).toContain("trg_pending_referral_v4_tahawy_line_insert_guard");
  expect(migration).toContain("t.component=NEW.mechanism");
  expect(migration).toContain("t.amount_tahawy=NEW.amount_tahawy");
  expect(migration).toContain("t.depth_from_root IS NEW.depth_from_root");
  expect(migration).toContain("V4 TAHAWY line must uniquely project an exact canonical pending TAHAWY entitlement");
  expect(migration).toContain("FROM commission_pending_tahawy_lines t");
  expect(migration).toContain("NOT EXISTS (\n   SELECT 1 FROM commission_pending_tahawy_lines t");
  expect(migration).toContain("l.amount_tahawy=t.amount_tahawy");
  expect(migration).toContain("trg_pending_referral_v4_tahawy_surplus_insert_guard");
});

test("V4 TAHAWY plan and commit are append-only and require complete row materialization",()=>{
  expect(migration).toContain("trg_pending_referral_v4_tahawy_plan_insert_guard");
  expect(migration).toContain("trg_pending_referral_v4_tahawy_commit_guard");
  expect(migration).toContain("trg_order_events_require_v4_tahawy_referral_commit");
  expect(migration).toContain("V4 TAHAWY referral projection is committed");
  expect(migration).toContain("NEW.line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_lines");
  expect(migration).toContain("NEW.surplus_line_count=(SELECT COUNT(*) FROM commission_pending_referral_v4_tahawy_budget_surplus_entries");
  for(const name of [
    "plan_no_update","plan_no_delete","line_no_update","line_no_delete",
    "surplus_no_update","surplus_no_delete","commit_no_update","commit_no_delete",
  ]) expect(migration).toContain("trg_pending_referral_v4_tahawy_"+name);
});

test("writer stages BigInt-only TAHAWY values and fulfillment commits both domains in one batch",()=>{
  expect(writer).toContain("buildReferralV4SettlementPlanTahawy");
  expect(writer).toContain("input.verticalPoolTahawy.toString()");
  expect(writer).toContain("input.horizontalPoolTahawy.toString()");
  expect(writer).toContain("line.amountTahawy");
  expect(writer).not.toContain("Number(line.amountTahawy)");
  expect(fulfillment).toContain("buildCommissionReferralV4PendingTahawyPlan(db as never");
  expect(fulfillment).toContain("v4TahawyCommitIndex");
  expect(fulfillment).toContain("v4TahawyCommitValid");
});
