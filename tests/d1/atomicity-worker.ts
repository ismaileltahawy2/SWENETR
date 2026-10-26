import { cancelPendingOrder } from "../../src/lib/commerce/cancellation";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { fulfillAcceptedOrder } from "../../src/lib/commerce/fulfillment";
import { reverseBeneficiaryEarning } from "../../src/lib/commerce/beneficiary-reversal";

type TestEnv = { DB: D1Database };
type BindValue = string | number | null;

async function run(db: D1Database, sql: string, values: BindValue[] = []) {
  return db.prepare(sql).bind(...values).run();
}
async function first<T>(db: D1Database, sql: string, values: BindValue[] = []) {
  return db.prepare(sql).bind(...values).first<T>();
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function createMerchant(db: D1Database, id: string) {
  await run(db, "INSERT INTO users (id,full_name,email,password_hash,password_salt,role) VALUES (?,?,?,?,?,'merchant')",
    [id, id, id + "@example.test", "test-hash", "test-salt"]);
}
async function createProduct(db: D1Database, id: string, ownerId: string, identityId: string | null = null) {
  await run(db, "INSERT INTO products (id,owner_id,title,category,price_minor,currency,stock,status,canonical_product_id) VALUES (?,?,?,'Test',10000,'EGP',2,'active',?)",
    [id, ownerId, id, identityId]);
}
async function createOrder(db: D1Database, id: string, productId: string, merchantId: string, identityId: string | null = null, referralCode: string | null = null, referralUserId: string | null = null) {
  await run(db, "INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,canonical_product_id,referral_code,referral_user_id) VALUES (?,?,?,?,?,?,1,10000,10000,'EGP','accepted',?,?,?)",
    [id, productId, merchantId, "Test Buyer", "01000000000", "Isolated D1 test", identityId, referralCode, referralUserId]);
}
async function createAllocation(db: D1Database, id: string, orderId: string) {
  await run(db, "INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,'EGP',10000,100,50,40,10,NULL,'pending')",
    [id, orderId, "commission:" + orderId]);
}

export default {
  async fetch(request: Request, env: TestEnv): Promise<Response> {
    if (new URL(request.url).pathname !== "/__test/run") {
      return new Response("not found", { status: 404 });
    }
    try {
      const db = env.DB;

      // D1 batch rollback: first statement can succeed, second must fail on unique order allocation.
      await createMerchant(db, "d1-rollback-merchant");
      await createProduct(db, "d1-rollback-product", "d1-rollback-merchant");
      await createOrder(db, "d1-rollback-order", "d1-rollback-product", "d1-rollback-merchant");
      await createAllocation(db, "d1-rollback-allocation", "d1-rollback-order");
      let batchFailed = false;
      try {
        await db.batch([
          db.prepare("UPDATE orders SET status='fulfilled' WHERE id=? AND status='accepted'").bind("d1-rollback-order"),
          db.prepare("INSERT INTO commission_allocations (id,order_id,idempotency_key,currency,gross_minor,commission_minor,project_share_minor,referral_share_minor,association_pool_minor,referral_user_id,status) VALUES (?,?,?,'EGP',10000,100,50,40,10,NULL,'pending')")
            .bind("d1-rollback-duplicate", "d1-rollback-order", "commission:d1-rollback-order"),
        ]);
      } catch {
        batchFailed = true;
      }
      const rollbackOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-rollback-order"]);
      const rollbackAllocations = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-rollback-order"]);
      assert(batchFailed, "duplicate allocation should fail the D1 batch");
      assert(rollbackOrder?.status === "accepted", "D1 batch failure must roll back the earlier fulfillment update");
      assert(rollbackAllocations?.count === 1, "failed batch must not add a duplicate allocation");

      // The safe sequence: allocation first, then fulfillment, with the DB trigger enforcing the invariant.
      await createMerchant(db, "d1-safe-merchant");
      await createProduct(db, "d1-safe-product", "d1-safe-merchant");
      await createOrder(db, "d1-safe-order", "d1-safe-product", "d1-safe-merchant");
      const safeResult = await fulfillAcceptedOrder(db, "d1-safe-merchant", "d1-safe-order");
      assert(safeResult.ok, "actual fulfillment service should succeed on an accepted order");
      const safeOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-safe-order"]);
      const safeAllocationCount = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-safe-order"]);
      assert(safeOrder?.status === "fulfilled", "allocation-first fulfillment should complete the order");
      assert(safeAllocationCount?.count === 1, "actual fulfillment service should write exactly one allocation");

      // The referral-surplus reason used by fulfillment must be accepted by the DB CHECK,
      // while preserving the one-entry-per-allocation/bucket/reason idempotency constraint.
      await createMerchant(db, "d1-referral-surplus-merchant");
      await createProduct(db, "d1-referral-surplus-product", "d1-referral-surplus-merchant");
      await createOrder(db, "d1-referral-surplus-order", "d1-referral-surplus-product", "d1-referral-surplus-merchant");
      await createAllocation(db, "d1-referral-surplus-allocation", "d1-referral-surplus-order");
      await run(db,
        "INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) VALUES (?,?,'referral',40,'EGP','no_qualifying_referral_mechanism')",
        ["d1-referral-surplus-entry", "d1-referral-surplus-allocation"]);
      const referralSurplusReason = await first<{reason:string;amount:number}>(db,
        "SELECT reason,amount_minor AS amount FROM budget_surplus_entries WHERE id=?", ["d1-referral-surplus-entry"]);
      assert(referralSurplusReason?.reason === "no_qualifying_referral_mechanism" && referralSurplusReason.amount === 40,
        "the database must accept the explicit reason for a conclusively ineligible referral bucket");
      let duplicateReferralSurplusRejected = false;
      try {
        await run(db,
          "INSERT INTO budget_surplus_entries (id,allocation_id,source_bucket,amount_minor,currency,reason) VALUES (?,?,'referral',40,'EGP','no_qualifying_referral_mechanism')",
          ["d1-referral-surplus-duplicate", "d1-referral-surplus-allocation"]);
      } catch {
        duplicateReferralSurplusRejected = true;
      }
      assert(duplicateReferralSurplusRejected,
        "the same referral surplus reason must not be recorded twice for one allocation");

      // Every Association pool unit must be rewarded, held for unresolved review, or sent to budget surplus.
      const safePool = await first<{association_pool_minor:number}>(db,
        "SELECT association_pool_minor FROM commission_allocations WHERE order_id=?", ["d1-safe-order"]);
      const safeRewards = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM association_pool_rewards WHERE order_id=?", ["d1-safe-order"]);
      const safeAssociationReserve = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='association'", ["d1-safe-order"]);
      const safeAssociationSurplus = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND source_bucket='association'", ["d1-safe-order"]);
      assert(safePool?.association_pool_minor === (safeRewards?.amount ?? 0) + (safeAssociationReserve?.amount ?? 0) + (safeAssociationSurplus?.amount ?? 0),
        "Association rewards, unresolved-review reserve, and budget surplus must conserve the pool exactly");

      // The Association share is confirmed unclaimed and goes to surplus; missing referral code alone does not prove both referral mechanisms ineligible.
      await createMerchant(db, "d1-surplus-seller");
      await run(db, "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,'new',?,'verified')",
        ["d1-surplus-identity", "SurplusBrand", "SurplusModel", "surplusbrand-surplusmodel"]);
      await createProduct(db, "d1-surplus-product", "d1-surplus-seller", "d1-surplus-identity");
      await createOrder(db, "d1-surplus-order", "d1-surplus-product", "d1-surplus-seller", "d1-surplus-identity");
      const surplusFulfillment = await fulfillAcceptedOrder(db, "d1-surplus-seller", "d1-surplus-order");
      assert(surplusFulfillment.ok, "verified product with no eligible Association peers should fulfill");
      const surplusAmounts = await first<{referral:number;association:number}>(db,
        "SELECT COALESCE(SUM(CASE WHEN source_bucket='referral' THEN amount_minor ELSE 0 END),0) AS referral, COALESCE(SUM(CASE WHEN source_bucket='association' THEN amount_minor ELSE 0 END),0) AS association FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)",
        ["d1-surplus-order"]);
      const surplusReserveCount = await first<{count:number}>(db,
        "SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)",
        ["d1-surplus-order"]);
      assert(surplusAmounts?.referral === 0, "missing referral code alone must not classify the referral share as surplus");
      assert(surplusAmounts?.association === 10, "verified Association pool with no eligible merchants must flow directly to budget surplus");
      assert(surplusReserveCount?.count === 1, "unresolved referral share must remain held for review while confirmed Association surplus is settled");
       const unclaimedReferralReserve = await first<{amount:number;reason:string}>(db,
         "SELECT amount_minor AS amount, reason FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='referral'",
         ["d1-surplus-order"]);
       assert(unclaimedReferralReserve?.amount === 40 && unclaimedReferralReserve.reason === "held_for_review",
         "missing referral code must leave the referral share held because merchant-reroute eligibility is not independently resolved");
      const surplusEntry = await first<{id:string}>(db,
        "SELECT id FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND source_bucket='association'",
        ["d1-surplus-order"]);
      assert(!!surplusEntry?.id, "budget surplus must have an auditable ledger entry");
      let surplusUpdateRejected = false;
      try {
        await run(db, "UPDATE budget_surplus_entries SET amount_minor=1 WHERE id=?", [surplusEntry!.id]);
      } catch {
        surplusUpdateRejected = true;
      }
      assert(surplusUpdateRejected, "budget surplus financial entries must be immutable");
      let surplusDeleteRejected = false;
      try {
        await run(db, "DELETE FROM budget_surplus_entries WHERE id=?", [surplusEntry!.id]);
      } catch {
        surplusDeleteRejected = true;
      }
      assert(surplusDeleteRejected, "budget surplus ledger entries must not be deletable");

      // A database-resolved referral owner is persisted on the order and retained for review,
      // not paid merely because a valid code was supplied.
      await createMerchant(db, "d1-valid-referral-owner");
      await run(db, "UPDATE users SET referral_code=? WHERE id=?", ["SWN-VALID-OWNER", "d1-valid-referral-owner"]);
      await createMerchant(db, "d1-valid-referral-seller");
      await createProduct(db, "d1-valid-referral-product", "d1-valid-referral-seller");
      await createOrder(db, "d1-valid-referral-order", "d1-valid-referral-product", "d1-valid-referral-seller", null, "SWN-VALID-OWNER", "d1-valid-referral-owner");
      const persistedReferral = await first<{referral_code:string|null;referral_user_id:string|null}>(db,
        "SELECT referral_code,referral_user_id FROM orders WHERE id=?", ["d1-valid-referral-order"]);
      assert(persistedReferral?.referral_code === "SWN-VALID-OWNER", "order must snapshot the normalized referral code");
      assert(persistedReferral?.referral_user_id === "d1-valid-referral-owner", "order must persist the database-resolved referral owner id");
      const validReferralFulfillment = await fulfillAcceptedOrder(db, "d1-valid-referral-seller", "d1-valid-referral-order");
      assert(validReferralFulfillment.ok, "order with a valid resolved referral owner should fulfill");
      const validReferralAllocation = await first<{referral_user_id:string|null}>(db,
        "SELECT referral_user_id FROM commission_allocations WHERE order_id=?", ["d1-valid-referral-order"]);
      assert(validReferralAllocation?.referral_user_id === "d1-valid-referral-owner", "commission allocation must snapshot the resolved referral owner");
      const validReferralReserve = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='referral'",
        ["d1-valid-referral-order"]);
      const validReferralSurplus = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND source_bucket='referral'",
        ["d1-valid-referral-order"]);
      assert(validReferralReserve?.amount === 40, "valid referral owner remains held until the entitlement rules are verified");
      assert(validReferralSurplus?.amount === 0, "valid referral owner must not be misclassified as surplus");
      const unresolvedDecisions = await first<{count:number;unresolved:number;zeroAmount:number;missingBeneficiary:number;missingEvidence:number;correctReason:number}>(db,
        "SELECT COUNT(*) AS count, SUM(CASE WHEN decision='unresolved' THEN 1 ELSE 0 END) AS unresolved, SUM(CASE WHEN amount_minor=0 THEN 1 ELSE 0 END) AS zeroAmount, SUM(CASE WHEN beneficiary_id IS NULL THEN 1 ELSE 0 END) AS missingBeneficiary, SUM(CASE WHEN source_evidence_ref IS NULL THEN 1 ELSE 0 END) AS missingEvidence, SUM(CASE WHEN reason_code='trusted_evidence_adapter_not_implemented' AND rule_version='referral-entitlement-v1' AND length(trim(idempotency_key))>0 THEN 1 ELSE 0 END) AS correctReason FROM referral_entitlement_decisions WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)",
        ["d1-valid-referral-order"]);
      assert(unresolvedDecisions?.count === 2 && unresolvedDecisions.unresolved === 2,
        "fulfillment must persist one unresolved decision for each referral mechanism");
      assert(unresolvedDecisions.zeroAmount === 2 && unresolvedDecisions.missingBeneficiary === 2 &&
        unresolvedDecisions.missingEvidence === 2 && unresolvedDecisions.correctReason === 2,
        "audit-only unresolved decisions must have zero amount, no beneficiary/evidence, and complete audit metadata");
      const decisionMechanisms = await first<{count:number}>(db,
        "SELECT COUNT(DISTINCT mechanism) AS count FROM referral_entitlement_decisions WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND mechanism IN ('generation_tree','merchant_reroute')",
        ["d1-valid-referral-order"]);
      assert(decisionMechanisms?.count === 2, "both independent referral mechanisms must be recorded");
      const firstDecision = await first<{id:string;allocation_id:string;mechanism:string;currency:string}>(db,
        "SELECT id,allocation_id,mechanism,currency FROM referral_entitlement_decisions WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) ORDER BY mechanism LIMIT 1",
        ["d1-valid-referral-order"]);
      assert(!!firstDecision?.id, "an audit decision row must be available for immutability checks");
      let decisionUpdateRejected = false;
      try {
        await run(db, "UPDATE referral_entitlement_decisions SET decision='qualifies' WHERE id=?", [firstDecision!.id]);
      } catch {
        decisionUpdateRejected = true;
      }
      assert(decisionUpdateRejected, "audit-only decision rows must be immutable; reviewed outcomes require a new revision");
      let decisionDeleteRejected = false;
      try {
        await run(db, "DELETE FROM referral_entitlement_decisions WHERE id=?", [firstDecision!.id]);
      } catch {
        decisionDeleteRejected = true;
      }
      assert(decisionDeleteRejected, "referral decision history must not be deletable");
      let skippedRevisionRejected = false;
      try {
        await run(db,
          "INSERT INTO referral_entitlement_decisions (id,allocation_id,mechanism,revision,decision,beneficiary_id,amount_minor,currency,source_evidence_ref,reason_code,rule_version,idempotency_key) VALUES (?,?,?,3,'unresolved',NULL,0,?,NULL,'test_revision_gap','referral-entitlement-v1','d1-invalid-revision-gap')",
          ["d1-invalid-revision", firstDecision!.allocation_id, firstDecision!.mechanism, firstDecision!.currency]);
      } catch {
        skippedRevisionRejected = true;
      }
      assert(skippedRevisionRejected, "reviewed referral decisions must append strictly sequential revisions without skipping history");
      const unresolvedEarnings = await first<{count:number}>(db,
        "SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND mechanism IN ('generation_tree','merchant_reroute')",
        ["d1-valid-referral-order"]);
      assert(unresolvedEarnings?.count === 0, "unresolved referral decisions must not create beneficiary ledger earnings");
      const retryReferralFulfillment = await fulfillAcceptedOrder(db, "d1-valid-referral-seller", "d1-valid-referral-order");
      assert(!retryReferralFulfillment.ok, "a repeated fulfillment call must not allocate or decide a fulfilled order again");
      const retryCounts = await first<{allocations:number;decisions:number;reserves:number}>(db,
        "SELECT (SELECT COUNT(*) FROM commission_allocations WHERE order_id=?) AS allocations, (SELECT COUNT(*) FROM referral_entitlement_decisions WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)) AS decisions, (SELECT COUNT(*) FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='referral') AS reserves",
        ["d1-valid-referral-order","d1-valid-referral-order","d1-valid-referral-order"]);
      assert(retryCounts?.allocations === 1 && retryCounts.decisions === 2 && retryCounts.reserves === 1,
        "fulfillment retry must not duplicate allocation, unresolved decisions, or held referral reserve");

      // Cancellation of a referral-attributed order restores stock once and creates no financial allocation.
      await createMerchant(db, "d1-cancel-referral-owner");
      await run(db, "UPDATE users SET referral_code=? WHERE id=?", ["SWN-CANCEL-OWNER", "d1-cancel-referral-owner"]);
      await createMerchant(db, "d1-cancel-referral-seller");
      await createProduct(db, "d1-cancel-referral-product", "d1-cancel-referral-seller");
      await createOrder(db, "d1-cancel-referral-order", "d1-cancel-referral-product", "d1-cancel-referral-seller", null, "SWN-CANCEL-OWNER", "d1-cancel-referral-owner");
      await run(db, "UPDATE products SET stock=stock-1 WHERE id=?", ["d1-cancel-referral-product"]);
      const cancelReferralResult = await cancelPendingOrder(db, "d1-cancel-referral-seller", "d1-cancel-referral-order");
      assert(cancelReferralResult.ok, "a pending referral-attributed order should be cancellable by its seller");
      const cancelledReferralOrder = await first<{status:string;commission_status:string}>(db,
        "SELECT status,commission_status FROM orders WHERE id=?", ["d1-cancel-referral-order"]);
      const cancelledReferralStock = await first<{stock:number}>(db,
        "SELECT stock FROM products WHERE id=?", ["d1-cancel-referral-product"]);
      const cancelledReferralFinancials = await first<{allocations:number;reserves:number;surplus:number}>(db,
        "SELECT (SELECT COUNT(*) FROM commission_allocations WHERE order_id=?) AS allocations, (SELECT COUNT(*) FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)) AS reserves, (SELECT COUNT(*) FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)) AS surplus",
        ["d1-cancel-referral-order", "d1-cancel-referral-order", "d1-cancel-referral-order"]);
      assert(cancelledReferralOrder?.status === "cancelled" && cancelledReferralOrder.commission_status === "cancelled",
        "cancelling a referral-attributed order must mark its commission status cancelled");
      assert(cancelledReferralStock?.stock === 2, "cancelling a referral-attributed order must restore reserved stock exactly once");
      assert(cancelledReferralFinancials?.allocations === 0 && cancelledReferralFinancials.reserves === 0 && cancelledReferralFinancials.surplus === 0,
        "a cancelled order must not create commission allocations, referral reserves, or surplus entries");

      // A supplied but unverified referral code is an unresolved claim, not budget surplus.
      await createMerchant(db, "d1-referral-review-seller");
      await createProduct(db, "d1-referral-review-product", "d1-referral-review-seller");
      await createOrder(db, "d1-referral-review-order", "d1-referral-review-product", "d1-referral-review-seller", null, "UNVERIFIED-CLAIM");
      const referralReviewFulfillment = await fulfillAcceptedOrder(db, "d1-referral-review-seller", "d1-referral-review-order");
      assert(referralReviewFulfillment.ok, "order with unresolved referral claim should fulfill while keeping the share held");
      const referralReviewReserve = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='referral'",
        ["d1-referral-review-order"]);
      const referralReviewSurplus = await first<{amount:number}>(db,
        "SELECT COALESCE(SUM(amount_minor),0) AS amount FROM budget_surplus_entries WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND source_bucket='referral'",
        ["d1-referral-review-order"]);
      assert(referralReviewReserve?.amount === 40, "unverified referral claim must remain held pending a decision");
      assert(referralReviewSurplus?.amount === 0, "unresolved referral claim must not be classified as surplus");
       const referralReviewReason = await first<{reason:string}>(db,
         "SELECT reason FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?) AND bucket_key='referral'",
         ["d1-referral-review-order"]);
       assert(referralReviewReason?.reason === "held_for_review", "unresolved referral claim must have an explicit review reason");

      // Stale Association eligibility must be rejected at the exact reward-write boundary.
      await createMerchant(db, "d1-eligibility-seller");
      await createMerchant(db, "d1-eligibility-candidate");
      await run(db, "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status) VALUES (?,?,?,'new',?,'verified')",
        ["d1-eligibility-identity", "TestBrand", "ExactModel", "testbrand-exactmodel"]);
      await createProduct(db, "d1-eligibility-seller-product", "d1-eligibility-seller", "d1-eligibility-identity");
      await createProduct(db, "d1-eligibility-candidate-product", "d1-eligibility-candidate", "d1-eligibility-identity");
      await createOrder(db, "d1-eligibility-order", "d1-eligibility-seller-product", "d1-eligibility-seller", "d1-eligibility-identity");
      const racingDb = {
        prepare: (sql: string) => db.prepare(sql),
        batch: async (statements: D1PreparedStatement[]) => {
          // Inject the eligibility change after the real service's candidate read and immediately before its D1 batch.
          await run(db, "UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id=?", ["d1-eligibility-candidate"]);
          return db.batch(statements);
        },
      } as unknown as D1Database;
      let staleRewardRejected = false;
      try {
        await fulfillAcceptedOrder(racingDb, "d1-eligibility-seller", "d1-eligibility-order");
      } catch {
        staleRewardRejected = true;
      }
      const staleOrder = await first<{status:string}>(db, "SELECT status FROM orders WHERE id=?", ["d1-eligibility-order"]);
      const staleAllocations = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-eligibility-order"]);
      const staleRewards = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM association_pool_rewards WHERE order_id=?", ["d1-eligibility-order"]);
      const staleReserves = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM commission_reserves WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)", ["d1-eligibility-order"]);
      const staleDecisions = await first<{count:number}>(db, "SELECT COUNT(*) AS count FROM referral_entitlement_decisions WHERE allocation_id IN (SELECT id FROM commission_allocations WHERE order_id=?)", ["d1-eligibility-order"]);
      assert(staleRewardRejected, "stale Association eligibility should abort the actual fulfillment service batch");
      assert(staleOrder?.status === "accepted", "stale eligibility failure must not leave the order fulfilled");
      assert(staleAllocations?.count === 0 && staleRewards?.count === 0 && staleReserves?.count === 0 && staleDecisions?.count === 0,
        "stale eligibility failure must roll back allocation, rewards, reserves, and unresolved decision rows");

      // A successful reward keeps a complete immutable eligibility decision after live state changes.
      await createMerchant(db, "d1-evidence-seller");
      await createMerchant(db, "d1-evidence-candidate");
      await run(db, "INSERT INTO canonical_product_identities (id,brand,model,condition,canonical_key,verification_status,verified_at) VALUES (?,?,?,'new',?,'verified',datetime('now'))",
        ["d1-evidence-identity", "EvidenceBrand", "EvidenceModel", "evidencebrand-evidencemodel"]);
      await run(db, "UPDATE merchant_association_memberships SET policy_version='association-policy-2026-10' WHERE merchant_id=?",
        ["d1-evidence-candidate"]);
      await createProduct(db, "d1-evidence-seller-product", "d1-evidence-seller", "d1-evidence-identity");
      await createProduct(db, "d1-evidence-candidate-product", "d1-evidence-candidate", "d1-evidence-identity");
      await createOrder(db, "d1-evidence-order", "d1-evidence-seller-product", "d1-evidence-seller", "d1-evidence-identity");
      const evidenceFulfillment = await fulfillAcceptedOrder(db, "d1-evidence-seller", "d1-evidence-order");
      assert(evidenceFulfillment.ok, "eligible Association order should fulfill successfully");
      const evidenceBefore = await first<{eligibility_snapshot:string;status:string}>(db,
        "SELECT eligibility_snapshot,status FROM association_pool_rewards WHERE order_id=? AND merchant_id=?",
        ["d1-evidence-order", "d1-evidence-candidate"]);
      assert(evidenceBefore?.status === "held", "Association reward must remain held");
      const evidence = JSON.parse(evidenceBefore.eligibility_snapshot) as Record<string, unknown>;
      assert(evidence.ruleVersion === "association-v1" && typeof evidence.decisionAt === "string",
        "eligibility evidence must capture rule version and decision timestamp");
      assert(evidence.orderId === "d1-evidence-order" && evidence.sellerMerchantId === "d1-evidence-seller" &&
        evidence.sellerExcluded === true, "eligibility evidence must record order and seller exclusion");
      assert(evidence.matchedMerchantId === "d1-evidence-candidate" &&
        evidence.matchedProductId === "d1-evidence-candidate-product" &&
        evidence.canonicalProductId === "d1-evidence-identity", "eligibility evidence must identify exact qualifying merchant, product, and canonical identity");
      assert(evidence.canonicalIdentityVerificationStatus === "verified" &&
        typeof evidence.canonicalIdentityVerifiedAt === "string" &&
        evidence.membershipStatus === "active" &&
        evidence.membershipPolicyVersion === "association-policy-2026-10",
        "eligibility evidence must capture verification and membership policy state");
      await run(db, "UPDATE merchant_association_memberships SET status='suspended' WHERE merchant_id=?", ["d1-evidence-candidate"]);
      await run(db, "UPDATE canonical_product_identities SET verification_status='held' WHERE id=?", ["d1-evidence-identity"]);
      const evidenceAfter = await first<{eligibility_snapshot:string;status:string}>(db,
        "SELECT eligibility_snapshot,status FROM association_pool_rewards WHERE order_id=? AND merchant_id=?",
        ["d1-evidence-order", "d1-evidence-candidate"]);
      assert(evidenceAfter?.eligibility_snapshot === evidenceBefore.eligibility_snapshot,
        "stored eligibility evidence must remain byte-for-byte stable after current eligibility changes");
      assert(evidenceAfter?.status === "held", "eligibility changes must not release held rewards");
      let evidenceMutationRejected = false;
      try {
        await run(db, "UPDATE association_pool_rewards SET eligibility_snapshot='{}' WHERE order_id=? AND merchant_id=?",
          ["d1-evidence-order", "d1-evidence-candidate"]);
      } catch {
        evidenceMutationRejected = true;
      }
      assert(evidenceMutationRejected, "database must reject edits to recorded eligibility evidence");

      // Race the actual cancellation and fulfillment services against one reserved unit of stock.
      await createMerchant(db, "d1-race-merchant");
      await createProduct(db, "d1-race-product", "d1-race-merchant");
      await createOrder(db, "d1-race-order", "d1-race-product", "d1-race-merchant");
      await run(db, "UPDATE products SET stock=stock-1 WHERE id=?", ["d1-race-product"]);
      const [fulfillmentOutcome, cancellationOutcome] = await Promise.allSettled([
        fulfillAcceptedOrder(db, "d1-race-merchant", "d1-race-order"),
        cancelPendingOrder(db, "d1-race-merchant", "d1-race-order"),
      ]);
      const raceState = await first<{status:string;stock:number}>(db,
        "SELECT o.status,p.stock FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id=?",
        ["d1-race-order"]);
      const raceAllocations = await first<{count:number}>(db,
        "SELECT COUNT(*) AS count FROM commission_allocations WHERE order_id=?", ["d1-race-order"]);
      assert(raceState?.status === "cancelled" || raceState?.status === "fulfilled", "race must end in exactly one terminal order state");
      const cancelRetry = await cancelPendingOrder(db, "d1-race-merchant", "d1-race-order");
      const stockAfterRetry = await first<{stock:number}>(db, "SELECT stock FROM products WHERE id=?", ["d1-race-product"]);
      assert(!cancelRetry.ok, "a repeated cancellation must not transition the order again");
      if (raceState.status === "cancelled") {
        assert(raceState.stock === 2 && stockAfterRetry?.stock === 2, "cancellation must restore stock exactly once");
        assert(raceAllocations?.count === 0, "cancelled order must not retain a commission allocation");
        assert(cancellationOutcome.status === "fulfilled" && cancellationOutcome.value.ok, "cancellation should win the cancelled outcome");
      } else {
        assert(raceState.stock === 1 && stockAfterRetry?.stock === 1, "fulfilled order must not restore sold stock");
        assert(raceAllocations?.count === 1, "fulfilled order must have exactly one allocation");
        assert(fulfillmentOutcome.status === "fulfilled" && fulfillmentOutcome.value.ok, "fulfillment should win the fulfilled outcome");
        assert(cancellationOutcome.status === "fulfilled" && !cancellationOutcome.value.ok, "cancellation must lose cleanly after fulfillment");
      }

      // Race two independent checkout batches against one remaining unit of stock.
      // This mirrors placeOrder's conditional decrement + INSERT ... SELECT WHERE changes()=1.
      await createMerchant(db, "d1-checkout-race-merchant");
      await createProduct(db, "d1-checkout-race-product", "d1-checkout-race-merchant");
      await run(db, "UPDATE products SET stock=1 WHERE id=?", ["d1-checkout-race-product"]);
      const checkout = (orderId: string, customerName: string) => db.batch([
        db.prepare("UPDATE products SET stock=stock-1 WHERE id=? AND status='active' AND stock>=1").bind("d1-checkout-race-product"),
        db.prepare("INSERT INTO orders (id,product_id,merchant_id,customer_name,customer_phone,delivery_address,quantity,unit_price_minor,total_minor,currency,status,commission_status) SELECT ?,? ,? ,? ,'01000000000','Isolated concurrent checkout',1,10000,10000,'EGP','pending','not_applicable' WHERE changes()=1")
          .bind(orderId, "d1-checkout-race-product", "d1-checkout-race-merchant", customerName),
      ]);
      const checkoutOutcomes = await Promise.allSettled([
        checkout("d1-checkout-race-order-a", "Buyer A"),
        checkout("d1-checkout-race-order-b", "Buyer B"),
      ]);
      const checkoutStock = await first<{stock:number}>(db, "SELECT stock FROM products WHERE id=?", ["d1-checkout-race-product"]);
      const checkoutOrders = await first<{count:number;quantity:number}>(db,
        "SELECT COUNT(*) AS count, COALESCE(SUM(quantity),0) AS quantity FROM orders WHERE product_id=?",
        ["d1-checkout-race-product"]);
      assert(checkoutOutcomes.every((outcome) => outcome.status === "fulfilled"), "both concurrent checkout attempts should complete without unhandled database errors");
      assert(checkoutStock?.stock === 0, "concurrent checkout must never drive stock below zero");
      assert(checkoutOrders?.count === 1 && checkoutOrders.quantity === 1,
        "only one checkout may reserve the single remaining unit");

      // Cumulative beneficiary reversal tests run against Wrangler's isolated local D1.
      await createMerchant(db, "d1-reversal-merchant");
      await createProduct(db, "d1-reversal-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-order", "d1-reversal-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-allocation", "d1-reversal-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','100','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal',NULL)",
        ["d1-reversal-earning", "d1-reversal-allocation", "d1-reversal-merchant"]);
      const partial = await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-earning", amountUnits: "60",
        idempotencyKey: "reversal:d1-reversal:60", reversalEntryId: "d1-reversal-entry-60",
        ruleVersion: "test-reversal-v1",
      });
      assert(partial.cumulativeReversedUnits === "60" && !partial.alreadyProcessed,
        "first partial reversal should commit 60 of 100");
      const partialRetry = await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-earning", amountUnits: "60",
        idempotencyKey: "reversal:d1-reversal:60", reversalEntryId: "different-retry-id",
        ruleVersion: "test-reversal-v1",
      });
      assert(partialRetry.alreadyProcessed &&
        partialRetry.reversalEntryId === "d1-reversal-entry-60" &&
        partialRetry.cumulativeReversedUnits === "60",
        "idempotent retry must return the original operation result and must not create a second reversal");

      let cumulativeOverrunRejected = false;
      try {
        await reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-earning", amountUnits: "41",
          idempotencyKey: "reversal:d1-reversal:41", reversalEntryId: "d1-reversal-entry-41",
          ruleVersion: "test-reversal-v1",
        });
      } catch {
        cumulativeOverrunRejected = true;
      }
      const reversalAfterOverrun = await first<{reversed_units:string;version:number;pending_operation_id:string|null}>(
        db, "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
        ["d1-reversal-earning"]);
      const reversalRowsAfterOverrun = await first<{count:number}>(
        db, "SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE entry_kind='reversal' AND reverses_entry_id=?",
        ["d1-reversal-earning"]);
      assert(cumulativeOverrunRejected && reversalAfterOverrun?.reversed_units === "60" &&
        reversalAfterOverrun.version === 1 && reversalAfterOverrun.pending_operation_id === null &&
        reversalRowsAfterOverrun?.count === 1,
        "60 + 41 must fail without changing guard or ledger");

      await createProduct(db, "d1-reversal-exact-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-exact-order", "d1-reversal-exact-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-exact-allocation", "d1-reversal-exact-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','100','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal-exact',NULL)",
        ["d1-reversal-exact-earning", "d1-reversal-exact-allocation", "d1-reversal-merchant"]);
      await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-exact-earning", amountUnits: "60",
        idempotencyKey: "reversal:d1-reversal-exact:60", reversalEntryId: "d1-reversal-exact-entry-60",
        ruleVersion: "test-reversal-v1",
      });
      const exact = await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-exact-earning", amountUnits: "40",
        idempotencyKey: "reversal:d1-reversal-exact:40", reversalEntryId: "d1-reversal-exact-entry-40",
        ruleVersion: "test-reversal-v1",
      });
      assert(exact.cumulativeReversedUnits === "100",
        "60 + 40 must commit and exactly exhaust the original earning");

      // Arbitrary-precision decimal addition in the database trigger must not
      // rely on SQLite INTEGER, REAL, SUM, or CAST for ledger-sized amounts.
      await createProduct(db, "d1-reversal-large-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-large-order", "d1-reversal-large-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-large-allocation", "d1-reversal-large-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','999999999999999999999999','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal-large',NULL)",
        ["d1-reversal-large-earning", "d1-reversal-large-allocation", "d1-reversal-merchant"]);
      await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-large-earning", amountUnits: "999999999999999999999998",
        idempotencyKey: "reversal:d1-reversal-large:almost", reversalEntryId: "d1-reversal-large-entry-almost",
        ruleVersion: "test-reversal-v1",
      });
      const largeExact = await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-large-earning", amountUnits: "1",
        idempotencyKey: "reversal:d1-reversal-large:final", reversalEntryId: "d1-reversal-large-entry-final",
        ruleVersion: "test-reversal-v1",
      });
      assert(largeExact.cumulativeReversedUnits === "999999999999999999999999",
        "large exact reversal cap must use arbitrary-precision decimal addition");

      // Force a late failure inside the five-statement D1 batch and assert that
      // guard advancement, ledger insertion, and operation state all roll back.
      await createProduct(db, "d1-reversal-rollback-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-rollback-order", "d1-reversal-rollback-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-rollback-allocation", "d1-reversal-rollback-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','100','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal-rollback',NULL)",
        ["d1-reversal-rollback-earning", "d1-reversal-rollback-allocation", "d1-reversal-merchant"]);
      await run(db, "CREATE TRIGGER test_force_reversal_batch_rollback BEFORE UPDATE OF status ON beneficiary_reversal_operations WHEN NEW.idempotency_key='reversal:rollback:forced' BEGIN SELECT RAISE(ABORT,'forced rollback test'); END");
      let forcedBatchFailure = false;
      try {
        await reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-rollback-earning", amountUnits: "25",
          idempotencyKey: "reversal:rollback:forced", reversalEntryId: "d1-reversal-rollback-entry",
          ruleVersion: "test-reversal-v1",
        });
      } catch {
        forcedBatchFailure = true;
      }
      await run(db, "DROP TRIGGER test_force_reversal_batch_rollback");
      const rollbackGuard = await first<{reversed_units:string;version:number;pending_operation_id:string|null}>(
        db, "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
        ["d1-reversal-rollback-earning"]);
      const rollbackRows = await first<{reversals:number;operations:number}>(
        db, "SELECT (SELECT COUNT(*) FROM beneficiary_ledger_entries WHERE entry_kind='reversal' AND reverses_entry_id=?) AS reversals, (SELECT COUNT(*) FROM beneficiary_reversal_operations WHERE idempotency_key=?) AS operations",
        ["d1-reversal-rollback-earning", "reversal:rollback:forced"]);
      assert(forcedBatchFailure && rollbackGuard?.reversed_units === "0" &&
        rollbackGuard.version === 0 && rollbackGuard.pending_operation_id === null &&
        rollbackRows?.reversals === 0 && rollbackRows.operations === 0,
        "late D1 batch failure must roll back guard advancement, reversal row, and operation row");

      // Even with a valid pending operation, a guard may never be retargeted to
      // another earning while its version advances.
      await run(db, "INSERT INTO beneficiary_reversal_operations (operation_id,original_entry_id,idempotency_key,reversal_entry_id,amount_units,proposed_reversed_units,expected_version,beneficiary_id,allocation_id,mechanism,currency,currency_minor_exponent,units_per_minor_unit,scale_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')",
        ["d1-reversal-identity-op", "d1-reversal-rollback-earning", "reversal:identity:guard", "d1-reversal-identity-entry", "25", "25", 0,
          "d1-reversal-merchant", "d1-reversal-rollback-allocation", "merchant_reroute", "EGP", 2,
          "100000000", "internal-units-per-minor-v1"]);
      let guardRetargetRejected = false;
      try {
        await run(db, "UPDATE beneficiary_reversal_guards SET original_entry_id=?,reversed_units='25',version=version+1,pending_operation_id=? WHERE original_entry_id=?",
          ["d1-reversal-exact-earning", "d1-reversal-identity-op", "d1-reversal-rollback-earning"]);
      } catch {
        guardRetargetRejected = true;
      }
      const identityGuard = await first<{original_entry_id:string;reversed_units:string;version:number;pending_operation_id:string|null}>(
        db, "SELECT original_entry_id,reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
        ["d1-reversal-rollback-earning"]);
      assert(guardRetargetRejected && identityGuard?.original_entry_id === "d1-reversal-rollback-earning" &&
        identityGuard.reversed_units === "0" && identityGuard.version === 0 && identityGuard.pending_operation_id === null,
        "guard original earning identity must remain immutable during version advancement");

      const duplicateRetry = await reverseBeneficiaryEarning(db, {
        originalEntryId: "d1-reversal-exact-earning", amountUnits: "40",
        idempotencyKey: "reversal:d1-reversal-exact:40", reversalEntryId: "different-retry-id-is-ignored",
        ruleVersion: "test-reversal-v1",
      });
      assert(duplicateRetry.alreadyProcessed && duplicateRetry.reversalEntryId === "d1-reversal-exact-entry-40",
        "same-key retry must return the existing immutable reversal row");

      let ruleVersionMismatchRejected = false;
      try {
        await reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-exact-earning", amountUnits: "40",
          idempotencyKey: "reversal:d1-reversal-exact:40", reversalEntryId: "ignored-rule-version-retry-id",
          ruleVersion: "different-rule-version",
        });
      } catch {
        ruleVersionMismatchRejected = true;
      }
      assert(ruleVersionMismatchRejected,
        "same-key retry with a different rule version must be rejected rather than silently accepted");

      let amountMismatchRejected = false;
      try {
        await reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-exact-earning", amountUnits: "39",
          idempotencyKey: "reversal:d1-reversal-exact:40", reversalEntryId: "ignored-amount-mismatch-id",
          ruleVersion: "test-reversal-v1",
        });
      } catch {
        amountMismatchRejected = true;
      }
      assert(amountMismatchRejected,
        "same-key retry with a different amount must be rejected");

      let originalMismatchRejected = false;
      try {
        await reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-large-earning", amountUnits: "40",
          idempotencyKey: "reversal:d1-reversal-exact:40", reversalEntryId: "ignored-original-mismatch-id",
          ruleVersion: "test-reversal-v1",
        });
      } catch {
        originalMismatchRejected = true;
      }
      assert(originalMismatchRejected,
        "same-key retry against a different original earning must be rejected");

      // Concurrent overrun: both requests start from the same guard version.
      await createProduct(db, "d1-reversal-race-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-race-order", "d1-reversal-race-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-race-allocation", "d1-reversal-race-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','100','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal-race',NULL)",
        ["d1-reversal-race-earning", "d1-reversal-race-allocation", "d1-reversal-merchant"]);
      const raceReversals = await Promise.allSettled([
        reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-race-earning", amountUnits: "60",
          idempotencyKey: "reversal:d1-reversal-race:60", reversalEntryId: "d1-reversal-race-entry-60",
          ruleVersion: "test-reversal-v1",
        }),
        reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-race-earning", amountUnits: "50",
          idempotencyKey: "reversal:d1-reversal-race:50", reversalEntryId: "d1-reversal-race-entry-50",
          ruleVersion: "test-reversal-v1",
        }),
      ]);
      const raceGuard = await first<{reversed_units:string;version:number;pending_operation_id:string|null}>(
        db, "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
        ["d1-reversal-race-earning"]);
      const raceLedger = await first<{count:number}>(
        db, "SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE entry_kind='reversal' AND reverses_entry_id=?",
        ["d1-reversal-race-earning"]);
      assert(raceReversals.filter((result) => result.status === "fulfilled").length === 1,
        "concurrent 60 and 50 reversal requests must allow exactly one transaction to commit");
      assert(raceGuard?.pending_operation_id === null &&
        (raceGuard.reversed_units === "60" || raceGuard.reversed_units === "50") &&
        raceGuard.version === 1 && raceLedger?.count === 1,
        "concurrent reversal overrun must preserve one matching guard and ledger entry");

      // Concurrent retries using one idempotency key must converge on one
      // immutable reversal row even when callers propose different row IDs.
      await createProduct(db, "d1-reversal-same-key-product", "d1-reversal-merchant");
      await createOrder(db, "d1-reversal-same-key-order", "d1-reversal-same-key-product", "d1-reversal-merchant");
      await createAllocation(db, "d1-reversal-same-key-allocation", "d1-reversal-same-key-order");
      await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES (?,?,?,'merchant_reroute','earning','100','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','earning:d1-reversal-same-key',NULL)",
        ["d1-reversal-same-key-earning", "d1-reversal-same-key-allocation", "d1-reversal-merchant"]);
      const sameKeyRace = await Promise.allSettled([
        reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-same-key-earning", amountUnits: "35",
          idempotencyKey: "reversal:d1-reversal-same-key:35", reversalEntryId: "d1-reversal-same-key-entry-a",
          ruleVersion: "test-reversal-v1",
        }),
        reverseBeneficiaryEarning(db, {
          originalEntryId: "d1-reversal-same-key-earning", amountUnits: "35",
          idempotencyKey: "reversal:d1-reversal-same-key:35", reversalEntryId: "d1-reversal-same-key-entry-b",
          ruleVersion: "test-reversal-v1",
        }),
      ]);
      const sameKeyGuard = await first<{reversed_units:string;version:number;pending_operation_id:string|null}>(
        db, "SELECT reversed_units,version,pending_operation_id FROM beneficiary_reversal_guards WHERE original_entry_id=?",
        ["d1-reversal-same-key-earning"]);
      const sameKeyRows = await first<{count:number}>(
        db, "SELECT COUNT(*) AS count FROM beneficiary_ledger_entries WHERE entry_kind='reversal' AND reverses_entry_id=?",
        ["d1-reversal-same-key-earning"]);
      const sameKeyOperations = await first<{count:number}>(
        db, "SELECT COUNT(*) AS count FROM beneficiary_reversal_operations WHERE idempotency_key=?",
        ["reversal:d1-reversal-same-key:35"]);
      const sameKeySuccesses = sameKeyRace.filter((result) => result.status === "fulfilled");
      assert(sameKeySuccesses.length === 2,
        "concurrent retries with the same idempotency key and payload must both resolve successfully");
      const sameKeyResults = sameKeySuccesses.map((result) => result.status === "fulfilled" ? result.value : null);
      assert(sameKeyResults[0]?.reversalEntryId === sameKeyResults[1]?.reversalEntryId &&
        sameKeyResults.every((result) => result?.cumulativeReversedUnits === "35") &&
        sameKeyGuard?.reversed_units === "35" && sameKeyGuard.version === 1 &&
        sameKeyGuard.pending_operation_id === null && sameKeyRows?.count === 1 &&
        sameKeyOperations?.count === 1,
        "same-key concurrent retries must converge on one committed operation, one ledger row, and one guard advance");

      let forgedCumulativeRejected = false;
      try {
        await run(db, "INSERT INTO beneficiary_reversal_operations (operation_id,original_entry_id,idempotency_key,reversal_entry_id,amount_units,proposed_reversed_units,expected_version,beneficiary_id,allocation_id,mechanism,currency,currency_minor_exponent,units_per_minor_unit,scale_version,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')",
          ["forged-reversal-op", "d1-reversal-earning", "forged-reversal-key", "d1-forged-reversal-entry", "1", "99", 1,
            "d1-reversal-merchant", "d1-reversal-allocation", "merchant_reroute", "EGP", 2,
            "100000000", "internal-units-per-minor-v1"]);
      } catch {
        forgedCumulativeRejected = true;
      }
      assert(forgedCumulativeRejected,
        "database trigger must reject a forged cumulative amount that is not prior total plus reversal amount");

      let directBypassRejected = false;
      try {
        await run(db, "INSERT INTO beneficiary_ledger_entries (id,allocation_id,beneficiary_id,mechanism,entry_kind,amount_units,currency,currency_minor_exponent,units_per_minor_unit,scale_version,rule_version,idempotency_key,reverses_entry_id) VALUES ('d1-reversal-bypass','d1-reversal-allocation','d1-reversal-merchant','merchant_reroute','reversal','1','EGP',2,'100000000','internal-units-per-minor-v1','test-v1','reversal:bypass','d1-reversal-earning')");
      } catch {
        directBypassRejected = true;
      }
      assert(directBypassRejected, "direct reversal insert without an active guard token must be rejected");

      let guardDeletionRejected = false;
      try {
        await run(db, "DELETE FROM beneficiary_reversal_guards WHERE original_entry_id=?",
          ["d1-reversal-earning"]);
      } catch {
        guardDeletionRejected = true;
      }
      assert(guardDeletionRejected,
        "reversal guard state must not be deletable outside an approved reconciliation procedure");

      let operationDeletionRejected = false;
      try {
        await run(db, "DELETE FROM beneficiary_reversal_operations WHERE idempotency_key=?",
          ["reversal:d1-reversal:60"]);
      } catch {
        operationDeletionRejected = true;
      }
      assert(operationDeletionRejected,
        "committed reversal operation audit rows must not be deletable");

      let committedOperationMutationRejected = false;
      try {
        await run(db, "UPDATE beneficiary_reversal_operations SET status='pending',committed_at=NULL WHERE idempotency_key=?",
          ["reversal:d1-reversal:60"]);
      } catch {
        committedOperationMutationRejected = true;
      }
      assert(committedOperationMutationRejected,
        "a committed reversal operation must not be reverted to pending");

      let reversalIdentityMutationRejected = false;
      try {
        await run(db, "UPDATE beneficiary_reversal_operations SET reversal_entry_id='d1-reversal-forged-entry' WHERE idempotency_key=?",
          ["reversal:d1-reversal:60"]);
      } catch {
        reversalIdentityMutationRejected = true;
      }
      assert(reversalIdentityMutationRejected,
        "a committed reversal operation must not be retargeted to a different ledger entry");

      return Response.json({ ok: true, d1BatchRollback: true, allocationFirstFulfillment: true, resolvedReferralOwnerHeldForReview: true, cancelledReferralOrderHasNoFinancialAllocation: true, staleAssociationEligibilityRejected: true, cancellationFulfillmentRaceConservedStock: true, concurrentCheckoutLimitedStockConserved: true, cumulativeReversalOverrunRejected: true, exactReversalCapAccepted: true, largeExactReversalCapAccepted: true, reversalBatchRollback: true, reversalIdempotentRetry: true, concurrentReversalOverrunRejected: true, forgedCumulativeRejected: true, directReversalBypassRejected: true, guardDeletionRejected: true, operationDeletionRejected: true, committedOperationMutationRejected: true });
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
    }
  },
};
