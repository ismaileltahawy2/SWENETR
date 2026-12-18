import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildPendingReferralV4FulfillmentEvidence } from "../src/lib/commerce/commission-pending-referral-v4-fulfillment-evidence";
import { HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION } from "../src/lib/commerce/horizontal-referral-eligibility";
import { validateReferralV3OrderEvidence } from "../src/lib/commerce/referral-v3-order-evidence";
import { buildReferralV4SettlementPlan } from "../src/lib/commerce/referral-v4-settlement-plan";

const fulfillment = readFileSync(new URL("../src/lib/api/order-fulfillment.functions.ts", import.meta.url), "utf8");
const evidence = readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-fulfillment-evidence.ts", import.meta.url), "utf8");
const writer = readFileSync(new URL("../src/lib/commerce/commission-pending-referral-v4-writer.ts", import.meta.url), "utf8");
const planner = readFileSync(new URL("../src/lib/commerce/referral-v4-settlement-plan.ts", import.meta.url), "utf8");

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function presentRouteInput(routeSource = "stockout_route_order_intents.accepted_order_preflight", overridePathDigest?: string, horizontalEvidenceVerified = true) {
  const orderId = "present-route-order";
  const merchantId = "merchant-executor";
  const pathSnapshotJson = JSON.stringify({
    policyVersion: "route-policy-v1",
    hops: [{
      hopIndex: 1,
      routeId: "route-1",
      originalProductId: "product-origin",
      originalMerchantId: "merchant-prior",
      receivingProductId: "product-executor",
      receivingMerchantId: merchantId,
      canonicalProductId: "canonical-1",
      manufacturingYear: "2025",
      routeStatus: "restock_notified",
    }],
  });
  const pathSnapshotSha256 = overridePathDigest ?? await digest(pathSnapshotJson);
  const evidenceIds = ["stockout-route-preflight:" + orderId, "journey-1", "intent-1", "resolved-event-1", "order-pending-event-1", "hop-1", "route-1"];
  const eligibilityDecisionSnapshot = {
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    merchantId: "merchant-prior",
    hopIndex: 1,
    routeHopId: "hop-1",
    canonicalProductId: "canonical-1",
    priorFulfilledSales: 3,
    stockAtDecision: 1,
    stockoutEpisodeId: "episode-1",
    entitlementCountBefore: 0,
    entitlementSequence: 1,
    eligible: true,
    reason: "eligible_in_stock" as const,
  };
  const eligibilitySnapshotJson = horizontalEvidenceVerified ? JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: "canonical-1",
    executingMerchantId: merchantId,
    decisions: [eligibilityDecisionSnapshot],
  }) : null;
  const hop = {
    hopId: "hop-1", journeyId: "journey-1", predecessorHopId: null, routeId: "route-1",
    stockoutEpisodeId: "episode-1",
    hopIndex: 1, originalProductId: "product-origin", originalMerchantId: "merchant-prior",
    receivingProductId: "product-executor", receivingMerchantId: merchantId,
    canonicalProductId: "canonical-1", manufacturingYear: "2025", routeStatus: "restock_notified" as const,
  };
  return {
    orderId, orderProductId: "product-executor", merchantId, customerId: null,
    merchantPath: {
      evidence: {
        state: "verified_absent", orderId, subjectId: merchantId,
        source: "referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",
        evidenceIds: ["merchant-path-absence"], beneficiaryIds: [],
        snapshotDigest: "a".repeat(64), authoritativeComplete: true,
      },
      beneficiaryIdsRootToLeaf: [],
    } as never,
    customerPath: null,
    routePreflight: {
      evidence: {
        state: "verified_present", orderId, subjectId: merchantId, source: routeSource,
        evidenceIds, beneficiaryIds: ["merchant-prior"],
        snapshotDigest: pathSnapshotSha256, authoritativeComplete: true,
      },
      journeyId: "journey-1", orderPendingEventJourneyId: "journey-1", intentId: "intent-1", intentRouteId: "route-1",
      intentTerminalHopId: "hop-1", resolutionPolicyVersion: "route-policy-v1",
      startingRouteId: "route-1", terminalHopId: "hop-1",
      pathSnapshotJson, pathSnapshotSha256, hops: [hop],
      recipientIdsInJourneyOrder: ["merchant-prior"],
    } as never,
    horizontalEvidenceVerified,
    canonicalProductId: "canonical-1",
    eligibilitySnapshotJson,
    eligibilitySnapshotSha256: eligibilitySnapshotJson ? await digest(eligibilitySnapshotJson) : "",
    eligibilityDecisions: (horizontalEvidenceVerified ? [{
      id: "eligibility-1", ...eligibilityDecisionSnapshot,
      snapshotJson: JSON.stringify(eligibilityDecisionSnapshot),
    }] : []) as never,
    fulfilledEvidenceId: "fulfilled-evidence-1",
    fulfilledEventId: "fulfilled-event-1",
  };
}

test("V4 evidence is included in the immutable vault payload before its digest is computed", () => {
  expect(fulfillment).toContain("referralV4OrderEvidence:referralV4Evidence?.orderEvidence ?? null");
  expect(fulfillment).toContain("const payloadSha256=await digestHex(payloadJson)");
  expect(fulfillment.indexOf("referralV4OrderEvidence:referralV4Evidence?.orderEvidence ?? null"))
    .toBeLessThan(fulfillment.indexOf("const payloadSha256=await digestHex(payloadJson)"));
});

test("guest checkout requires a verified account claim before pending-vault fulfillment", () => {
  expect(fulfillment).toContain("if (!order.customer_user_id)");
  expect(fulfillment).toContain("بعد التحقق من ملكية الهاتف أو البريد");
  expect(fulfillment).toContain("const customerUserId = order.customer_user_id;");
  expect(fulfillment).not.toContain('"guest-order:" + order.id');
  expect(fulfillment).toContain("guest_order_claim_evidence WHERE order_id=? AND customer_user_id=?");
  expect(evidence).toContain('guest-customer-absence:');
  expect(evidence).toContain('orders.customer_user_id.null_guest_order');
  expect(evidence).toContain('beneficiaryIds: []');
});

test("V4 evidence builder preserves a legacy null-customer snapshot without granting customer ancestry", async () => {
  const orderId = "guest-order-fixture";
  const merchantId = "merchant-fixture";
  const snapshotDigest = "a".repeat(64);
  const routeAbsenceDigest = await digest(JSON.stringify({
    orderId,
    orderStatus: "accepted",
    orderMerchantId: merchantId,
    orderProductId: "product-fixture",
    canonicalProductId: null,
    executingMerchantId: merchantId,
    routeIntentCount: 0,
    journeyCount: 0,
    fulfilledEvidenceCount: 0,
    resolvedEventCount: 0,
    orderPendingEventCount: 0,
    journeyEventCount: 0,
    queryEvidenceId: "stockout-route-preflight:" + orderId,
  }));
  const eligibilitySnapshotJson = JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: null,
    executingMerchantId: merchantId,
    decisions: [],
  });
  const eligibilitySnapshotSha256 = await digest(eligibilitySnapshotJson);
  const input = {
    orderId,
    orderProductId: "product-fixture",
    merchantId,
    customerId: null,
    merchantPath: {
      evidence: {
        state: "verified_absent", orderId, subjectId: merchantId,
        source: "referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",
        evidenceIds: ["merchant-path-absence"], beneficiaryIds: [],
        snapshotDigest, authoritativeComplete: true,
      },
      beneficiaryIdsRootToLeaf: [],
    } as never,
    customerPath: null,
    routePreflight: {
      evidence: {
        state: "verified_absent", orderId, subjectId: merchantId,
        source: "stockout_route_order_intents.accepted_order_preflight",
        evidenceIds: ["stockout-route-preflight:" + orderId], beneficiaryIds: [],
        snapshotDigest: routeAbsenceDigest, authoritativeComplete: true,
      },
      journeyId: null, orderPendingEventJourneyId: null, intentId: null, intentRouteId: null, intentTerminalHopId: null,
      resolutionPolicyVersion: null,
      startingRouteId: null, terminalHopId: null, pathSnapshotJson: null,
      pathSnapshotSha256: null, hops: [], recipientIdsInJourneyOrder: [],
    } as never,
    horizontalEvidenceVerified: true,
    canonicalProductId: null,
    eligibilitySnapshotJson,
    eligibilitySnapshotSha256,
    eligibilityDecisions: [],
    fulfilledEvidenceId: null,
    fulfilledEventId: null,
  };
  const result = await buildPendingReferralV4FulfillmentEvidence(input as never);
  await expect(buildPendingReferralV4FulfillmentEvidence({
    ...input,
    orderProductId: "different-product",
  } as never)).rejects.toThrow();
  const verified = validateReferralV3OrderEvidence(result.orderEvidence);
  expect(verified.orderId).toBe(orderId);
  expect(result.orderEvidence.customerId).toBe("guest-order:" + orderId);
  expect(result.orderEvidence.verticalCustomer.state).toBe("verified_absent");
  expect(result.orderEvidence.verticalCustomer.beneficiaryIds).toEqual([]);
  expect(result.verticalCustomerRecipients).toEqual([]);
  expect(result.orderEvidence.horizontalMerchant.snapshotDigest).toBe(eligibilitySnapshotSha256);
  expect(result.orderEvidence.horizontalMerchant.snapshotDigest).not.toBe(routeAbsenceDigest);
  expect(result.orderEvidence.horizontalMerchant.evidenceIds).toContain("horizontal-eligibility-preflight:" + orderId);
  const plan = buildReferralV4SettlementPlan({
    orderEvidence: result.orderEvidence,
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
    verticalMerchantRecipients: result.verticalMerchantRecipients,
    verticalCustomerRecipients: result.verticalCustomerRecipients,
    horizontalMerchantRecipients: result.horizontalMerchantRecipients,
    verticalPoolMinor: 200,
    horizontalPoolMinor: 100,
  });
  expect(plan.totalAccountedMinor).toBe(300);
  expect(plan.poolTransfers).toEqual([]);
  expect(plan.lines.map(line => [line.mechanism, line.disposition, line.dispositionReason, line.amountMinor]))
    .toEqual([["vertical", "budget_surplus", "verified_absent", 200], ["horizontal", "budget_surplus", "verified_absent", 100]]);
});

test("V4 present-route evidence requires authoritative accepted-order provenance and a recomputed path digest", async () => {
  const valid = await presentRouteInput();
  const result = await buildPendingReferralV4FulfillmentEvidence(valid as never);
  expect(result.orderEvidence.horizontalMerchant.state).toBe("verified_present");
  expect(result.horizontalMerchantRecipients).toEqual([{ id: "merchant-prior" }]);

  const wrongSource = await presentRouteInput("stockout_route_chain_sessions.order_bound_fulfillment_evidence");
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongSource as never)).rejects.toThrow();

  const wrongDigest = await presentRouteInput(
    "stockout_route_order_intents.accepted_order_preflight",
    "c".repeat(64),
  );
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongDigest as never)).rejects.toThrow();

  const route = valid.routePreflight as {
    [key: string]: unknown;
    evidence: { [key: string]: unknown; authoritativeComplete: boolean; evidenceIds: string[] };
    recipientIdsInJourneyOrder: string[];
    hops: Array<Record<string, unknown>>;
  };
  await expect(buildPendingReferralV4FulfillmentEvidence({
    ...valid,
    horizontalEvidenceVerified: 1,
  } as never)).rejects.toThrow();
  const wrongCompletenessFlag = {
    ...valid,
    routePreflight: {
      ...route,
      evidence: { ...route.evidence, authoritativeComplete: 1 },
    },
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongCompletenessFlag as never)).rejects.toThrow();

  const wrongRecipientOrder = {
    ...valid,
    routePreflight: { ...route, recipientIdsInJourneyOrder: [] },
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongRecipientOrder as never)).rejects.toThrow();

  await expect(buildPendingReferralV4FulfillmentEvidence({
    ...valid,
    orderProductId: "different-order-product",
  } as never)).rejects.toThrow();

  const wrongEvidenceOrder = {
    ...valid,
    routePreflight: {
      ...route,
      evidence: {
        ...route.evidence,
        evidenceIds: [
          ...route.evidence.evidenceIds.slice(0, 5),
          "forged-hop-id",
          ...route.evidence.evidenceIds.slice(6),
        ],
      },
    },
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongEvidenceOrder as never)).rejects.toThrow();

  const wrongHopSnapshot = {
    ...valid,
    routePreflight: {
      ...route,
      hops: route.hops.map((hop: Record<string, unknown>) => ({
        ...hop,
        originalMerchantId: "forged-merchant",
      })),
    },
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongHopSnapshot as never)).rejects.toThrow();

  const wrongEpisodeBinding = {
    ...valid,
    routePreflight: {
      ...route,
      hops: route.hops.map((hop: Record<string, unknown>) => ({
        ...hop,
        stockoutEpisodeId: "different-episode",
      })),
    },
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(wrongEpisodeBinding as never)).rejects.toThrow();
});

test("V4 validates a completed route with no eligible horizontal beneficiaries as verified absence", async () => {
  const base = await presentRouteInput();
  const decisionSnapshot = {
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    merchantId: "merchant-prior",
    hopIndex: 1,
    routeHopId: "hop-1",
    canonicalProductId: "canonical-1",
    priorFulfilledSales: 0,
    stockAtDecision: 1,
    stockoutEpisodeId: "episode-1",
    entitlementCountBefore: 0,
    entitlementSequence: null,
    eligible: false,
    reason: "insufficient_sales",
  };
  const eligibilitySnapshotJson = JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: "canonical-1",
    executingMerchantId: base.merchantId,
    decisions: [decisionSnapshot],
  });
  const input = {
    ...base,
    eligibilitySnapshotJson,
    eligibilitySnapshotSha256: await digest(eligibilitySnapshotJson),
    eligibilityDecisions: [{
      id: "eligibility-ineligible",
      ...decisionSnapshot,
      snapshotJson: JSON.stringify(decisionSnapshot),
    }],
  };
  const result = await buildPendingReferralV4FulfillmentEvidence(input as never);
  expect(result.orderEvidence.horizontalMerchant.state).toBe("verified_absent");
  expect(result.orderEvidence.horizontalMerchant.source)
    .toBe("stockout_route_chain_sessions.order_bound_fulfillment_evidence");
  expect(validateReferralV3OrderEvidence(result.orderEvidence).orderId).toBe(base.orderId);
  expect(result.horizontalMerchantRecipients).toEqual([]);
});

test("V4 rejects horizontal eligibility snapshots whose digest or order binding is inconsistent", async () => {
  const valid = await presentRouteInput();
  const badDigest = { ...valid, eligibilitySnapshotSha256: "f".repeat(64) };
  await expect(buildPendingReferralV4FulfillmentEvidence(badDigest as never)).rejects.toThrow();
  const badOrderBinding = {
    ...valid,
    eligibilitySnapshotJson: JSON.stringify({
      policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
      canonicalProductId: "different-canonical-product",
      executingMerchantId: valid.merchantId,
      decisions: [{
        policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
        merchantId: "merchant-prior", hopIndex: 1, routeHopId: "hop-1",
        canonicalProductId: "different-canonical-product", priorFulfilledSales: 3,
        stockAtDecision: 1, stockoutEpisodeId: "episode-1", entitlementCountBefore: 0,
        entitlementSequence: 1, eligible: true, reason: "eligible_in_stock",
      }],
    }),
  };
  badOrderBinding.eligibilitySnapshotSha256 = await digest(badOrderBinding.eligibilitySnapshotJson);
  await expect(buildPendingReferralV4FulfillmentEvidence(badOrderBinding as never)).rejects.toThrow();
});

test("V4 keeps verified horizontal evidence usable while both vertical paths remain unverified", async () => {
  const base = await presentRouteInput();
  const unverifiedPath = (subjectId: string) => ({
    evidence: {
      state: "unverified" as const,
      orderId: base.orderId,
      subjectId,
      source: "referral_tree_edges.role_bound",
      evidenceIds: [],
      beneficiaryIds: [],
      snapshotDigest: null,
      authoritativeComplete: false,
    },
    beneficiaryIdsRootToLeaf: [],
    edgeIdsRootToLeaf: [],
    ruleVersions: [],
    edgeFactsRootToLeaf: [],
  });
  const input = {
    ...base,
    customerId: "customer-1",
    merchantPath: unverifiedPath(base.merchantId),
    customerPath: unverifiedPath("customer-1"),
  };
  const result = await buildPendingReferralV4FulfillmentEvidence(input as never);
  expect(result.orderEvidence.verticalMerchant.state).toBe("unverified");
  expect(result.orderEvidence.verticalCustomer.state).toBe("unverified");
  expect(result.orderEvidence.horizontalMerchant.state).toBe("verified_present");
  expect(result.verticalMerchantRecipients).toEqual([]);
  expect(result.verticalCustomerRecipients).toEqual([]);
  expect(result.horizontalMerchantRecipients).toEqual([{ id: "merchant-prior" }]);
  const plan = buildReferralV4SettlementPlan({
    orderEvidence: result.orderEvidence,
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
    verticalMerchantRecipients: result.verticalMerchantRecipients,
    verticalCustomerRecipients: result.verticalCustomerRecipients,
    horizontalMerchantRecipients: result.horizontalMerchantRecipients,
    verticalPoolMinor: 200,
    horizontalPoolMinor: 100,
  });
  expect(plan.lines.map((line) => [line.mechanism, line.disposition, line.dispositionReason, line.recipientId, line.amountMinor]))
    .toEqual([
      ["vertical", "held", "evidence_unverified", null, 200],
      ["horizontal", "reward", "eligible_beneficiary", "merchant-prior", 100],
    ]);
  expect(fulfillment).not.toContain("if (!merchantEvidenceComplete || !customerEvidenceComplete)");
});

test("V4 preserves a verified route while holding an unverified horizontal eligibility pool", async () => {
  const input = await presentRouteInput(
    "stockout_route_order_intents.accepted_order_preflight",
    undefined,
    false,
  );
  const result = await buildPendingReferralV4FulfillmentEvidence(input as never);
  expect(result.orderEvidence.horizontalMerchant.state).toBe("unverified");
  expect(result.orderEvidence.horizontalMerchant.authoritativeComplete).toBe(false);
  expect(result.horizontalMerchantRecipients).toEqual([]);
  const plan = buildReferralV4SettlementPlan({
    orderEvidence: result.orderEvidence,
    treeWeightingRuleVersion: "registration-tree-v1-child-double-parent",
    verticalMerchantRecipients: result.verticalMerchantRecipients,
    verticalCustomerRecipients: result.verticalCustomerRecipients,
    horizontalMerchantRecipients: result.horizontalMerchantRecipients,
    verticalPoolMinor: 200,
    horizontalPoolMinor: 100,
  });
  expect(plan.lines.map((line) => [line.mechanism, line.disposition, line.dispositionReason, line.recipientId, line.amountMinor]))
    .toEqual([
      ["vertical", "budget_surplus", "verified_absent", null, 200],
      ["horizontal", "held", "evidence_unverified", null, 100],
    ]);
});

test("V4 verified-absent route evidence cannot upgrade an incomplete preflight", async () => {
  const orderId = "incomplete-route-absence";
  const merchantId = "merchant-incomplete";
  const eligibilitySnapshotJson = JSON.stringify({
    policyVersion: HORIZONTAL_REFERRAL_ELIGIBILITY_RULE_VERSION,
    canonicalProductId: null,
    executingMerchantId: merchantId,
    decisions: [],
  });
  const input = {
    orderId, orderProductId: "product-fixture", merchantId, customerId: null,
    merchantPath: {
      evidence: {
        state: "verified_absent", orderId, subjectId: merchantId,
        source: "referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound",
        evidenceIds: ["merchant-absence"], beneficiaryIds: [],
        snapshotDigest: "a".repeat(64), authoritativeComplete: true,
      },
      beneficiaryIdsRootToLeaf: [],
    },
    customerPath: null,
    routePreflight: {
      evidence: {
        state: "verified_absent", orderId, subjectId: merchantId,
        source: "stockout_route_order_intents.accepted_order_preflight",
        evidenceIds: ["route-absence"], beneficiaryIds: [],
        snapshotDigest: "b".repeat(64), authoritativeComplete: false,
      },
      journeyId: null, orderPendingEventJourneyId: null, intentId: null, intentRouteId: null, intentTerminalHopId: null,
      resolutionPolicyVersion: null,
      startingRouteId: null, terminalHopId: null, pathSnapshotJson: null,
      pathSnapshotSha256: null, hops: [], recipientIdsInJourneyOrder: [],
    },
    horizontalEvidenceVerified: true,
    canonicalProductId: null,
    eligibilitySnapshotJson,
    eligibilitySnapshotSha256: await digest(eligibilitySnapshotJson),
    eligibilityDecisions: [],
    fulfilledEvidenceId: null, fulfilledEventId: null,
  };
  await expect(buildPendingReferralV4FulfillmentEvidence(input as never)).rejects.toThrow();
});

test("fulfilled guest replay preserves the original null customer identity after a verified later claim", () => {
  expect(fulfillment).toContain("const originalCustomerId=payload.snapshot?.customerUserId");
  expect(fulfillment).toContain("FROM guest_order_claim_evidence WHERE order_id=? AND customer_user_id=?");
  expect(fulfillment).toContain("customerId:originalCustomerId");
  expect(fulfillment).toContain("customerPath:originalCustomerId!==null");
  expect(fulfillment).toContain("current order identity is not bound to its immutable fulfillment customer snapshot");
});

test("V4 plan statements share the order fulfillment D1 batch after route evidence and before the terminal guard", () => {
  const routeEvent = fulfillment.indexOf("buildRouteChainVaultFulfilledEvent");
  const v4Writer = fulfillment.indexOf("buildCommissionReferralV4PendingPlan(db as never");
  const v4TahawyWriter = fulfillment.indexOf("buildCommissionReferralV4PendingTahawyPlan(db as never");
  const terminalGuard = fulfillment.indexOf("buildVaultFulfillmentGuard({db,eventId:guardEventId");
  const batch = fulfillment.indexOf("results=await db.batch(statements as never)");
  expect(routeEvent).toBeGreaterThanOrEqual(0);
  expect(v4Writer).toBeGreaterThan(routeEvent);
  expect(v4TahawyWriter).toBeGreaterThan(v4Writer);
  expect(terminalGuard).toBeGreaterThan(v4TahawyWriter);
  expect(batch).toBeGreaterThan(terminalGuard);
  expect(fulfillment).toContain("...(v4CommitIndex>=0?[v4CommitIndex]:[])");
  expect(fulfillment).toContain("...(v4TahawyCommitIndex>=0?[v4TahawyCommitIndex]:[])");
  expect(fulfillment).toContain("requiredChangeIndexes.some(index => { const changes=Number(results[index]?.meta?.changes ?? Number.NaN); return index===0 ? changes<1 : changes!==1; })");
  expect(fulfillment).toContain("verticalPoolTahawy:BigInt(tahawyPlan.referralTreeTahawy)");
  expect(fulfillment).toContain("horizontalPoolTahawy:BigInt(tahawyPlan.transactionReferralTahawy)");
});

test("fulfilled route evidence INSERT is bound to the exact preflight intent and path snapshot", () => {
  const routeEvidenceWriter = readFileSync(new URL("../src/lib/commerce/route-vault-fulfilled-evidence-writer.ts", import.meta.url), "utf8");
  expect(routeEvidenceWriter).toContain("i.id=? AND i.route_id=? AND i.journey_id=? AND i.terminal_hop_id=?");
  expect(routeEvidenceWriter).toContain("i.path_snapshot_sha256=? AND s.terminal_hop_id=? AND s.path_snapshot_sha256=?");
  expect(routeEvidenceWriter).toContain("s.path_snapshot_json=?");
  expect(fulfillment).toContain("expectedIntentId:routeIntent.id");
  expect(fulfillment).toContain("expectedPathSnapshotJson:referralV3RoutePreflight!.pathSnapshotJson!");
});

test("V4 fulfillment rejects unverified or mismatched route preflight before committing evidence", () => {
  expect(fulfillment).toContain("const routePreflightMatchesIntent = routeIntent");
  expect(fulfillment).toContain('routePreflightEvidence.state === "verified_present"');
  expect(fulfillment).toContain('routePreflightEvidence.state === "verified_absent"');
  expect(fulfillment).toContain("referralV3RoutePreflight.pathSnapshotJson === routeIntent.path_snapshot_json");
  expect(fulfillment).toContain("referralV3RoutePreflight.intentRouteId === routeIntent.route_id");
  expect(fulfillment).toContain("referralV3RoutePreflight.intentTerminalHopId === routeIntent.terminal_hop_id");
  expect(fulfillment).toContain("referralV3RoutePreflight.orderPendingEventJourneyId === routeIntent.journey_id");
  expect(fulfillment).toContain("finalRouteHop?.routeId === routeIntent.route_id");
  expect(fulfillment).toContain("if (!routePreflightMatchesIntent)");
});

test("V4 fulfillment evidence binds guest absence, role ancestry, route IDs and eligibility decisions", () => {
  expect(evidence).toContain("guest-customer-absence:");
  expect(evidence).toContain("orders.customer_user_id.null_guest_order");
  expect(evidence).toContain("referral_tree_edges.role_bound.customer.accepted_preflight_vault_bound");
  expect(evidence).toContain("referral_tree_edges.role_bound.merchant.accepted_preflight_vault_bound");
  expect(evidence).toContain("stockout_route_chain_sessions.order_bound_fulfillment_evidence");
  expect(evidence).toContain("fulfilledEvidenceId");
  expect(evidence).toContain("fulfilledEventId");
  expect(evidence).toContain("eligibilityDecisions");
  expect(evidence).toContain("routeHopId !== route.hops[index]?.hopId");
  expect(evidence).toContain("route.intentId !== null");
  expect(evidence).toContain('route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"');
  expect(evidence).toContain("lastHop.receivingProductId !== input.orderProductId");
  expect(fulfillment.match(/orderProductId:order.product_id/g) ?? []).toHaveLength(2);
});

test("fulfilled-order replay recomputes V4 evidence and plan digests and reconciles all normalized rows", () => {
  expect(fulfillment).toContain("buildPendingReferralV4FulfillmentEvidence({");
  expect(fulfillment).toContain("JSON.stringify(rebuiltEvidence.orderEvidence)!==JSON.stringify(fulfillment.referralV4OrderEvidence)");
  expect(fulfillment).toContain("validateReferralV3OrderEvidence(fulfillment.referralV4OrderEvidence as never)");
  expect(fulfillment).toContain("digestReferralV3OrderEvidenceSnapshot(verified)");
  expect(fulfillment).toContain("await digestHex(row.plan_json)===row.plan_sha256");
  expect(fulfillment).toContain("row.vertical_pool_minor===row.actual_vertical_minor");
  expect(fulfillment).toContain("row.horizontal_pool_minor===row.actual_horizontal_minor");
  expect(fulfillment).toContain("row.surplus_line_count===row.actual_surplus_count");
  expect(fulfillment).toContain("row.source_fulfillment_evidence_sha256===sourceCommit.evidence_sha256");
  expect(fulfillment).toContain("row.vertical_pool_minor===sourceVertical && row.horizontal_pool_minor===sourceHorizontal");
  expect(fulfillment).toContain("exactEvidence?.count===1 && exactIntent?.count===1");
  expect(fulfillment).toContain("JSON.stringify(expectedHopMaterial)===JSON.stringify(persistedHopMaterial)");
  expect(fulfillment).toContain("const recomputedPathSha=await digestHex(pathJson as string);");
  expect(fulfillment).toContain("recomputedPathSha===pathSha");
});

test("verified absence of a horizontal route retains its accepted-order preflight provenance", () => {
  const evidenceValidator = readFileSync(new URL("../src/lib/commerce/referral-v3-order-evidence.ts", import.meta.url), "utf8");
  expect(evidenceValidator).toContain('"stockout_route_order_intents.accepted_order_preflight"');
  expect(evidenceValidator).toContain('item.state === "verified_absent"');
  expect(evidence).toContain('route.evidence.source !== "stockout_route_order_intents.accepted_order_preflight"');
  expect(evidence).toContain('source: "horizontal_referral_eligibility.accepted_order_preflight"');
  expect(evidence).toContain('evidenceIds: [...route.evidence.evidenceIds, "horizontal-eligibility-preflight:" + input.orderId]');
});

test("V4 currency writer and planner cannot persist zero-value reward rows", () => {
  expect(writer).toContain("plan.lines.forEach((line,index)");
  expect(planner).toContain("shares.flatMap((share, index) => share.amount > 0n ? [{");
  expect(planner).toContain("const rewards: ReferralV4SettlementLine[] = each > 0n ?");
});


test("vertical minor-unit reward mapping carries the recipient index with each weighted share", () => {
  expect(planner).toContain("shares.flatMap((share, index) => share.amount > 0n ? [{");
  expect(planner).toContain("recipientId: recipients[index].id");
  expect(planner).toContain("depthFromRoot: recipients[index].depthFromRoot!");
});


test("V4 currency and TAHAWY persistence require one identical canonical referral evidence snapshot", () => {
  expect(fulfillment).toContain("v4Persistence.evidenceJson !== v4TahawyPersistence.evidenceJson");
  expect(fulfillment).toContain("v4Persistence.evidenceSha256 !== v4TahawyPersistence.evidenceSha256");
});

test("fulfilled-order replay requires V4 TAHAWY plan, commit, canonical lines and exact BigInt conservation", () => {
  expect(fulfillment).toContain("commission_pending_referral_v4_tahawy_plans");
  expect(fulfillment).toContain("commission_pending_referral_v4_tahawy_plan_commits");
  expect(fulfillment).toContain("commission_pending_referral_v4_tahawy_lines");
  expect(fulfillment).toContain("v4TahawyCommitValid");
  expect(fulfillment).toContain("BigInt(line.amountTahawy)");
  expect(fulfillment).toContain("Array.isArray(plan.lines)");
  expect(fulfillment).toContain("row.vertical_pool_tahawy===heldVault.referral_tree_share_tahawy");
  expect(fulfillment).toContain("row.horizontal_pool_tahawy===heldVault.transaction_referral_share_tahawy");
  expect(fulfillment).toContain("line_id:heldVault.id+\":referral-v4:tahawy_units:line:\"+index");
});
