export type OrderPlacementRequestIdentity = {
  productId: string;
  customerName: string;
  phone: string;
  address: string;
  quantity: number;
  referralCode: string | null;
  customerUserId: string | null;
  stockoutRouteId: string | null;
};

export type StoredOrderPlacementIdentity = {
  product_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  quantity: number;
  referral_code: string | null;
  customer_user_id: string | null;
  stockout_route_id: string | null;
  currency_minor_digits: number | null;
};

/**
 * A stable idempotency key may only replay the exact original order request.
 * This compares the immutable request identity, not mutable product data such
 * as the current listed price after an order has already been committed.
 */
export function matchesOrderPlacementRequest(
  stored: StoredOrderPlacementIdentity,
  request: OrderPlacementRequestIdentity,
): boolean {
  return stored.product_id === request.productId
    && stored.customer_name === request.customerName
    && stored.customer_phone === request.phone
    && stored.delivery_address === request.address
    && stored.quantity === request.quantity
    && stored.referral_code === request.referralCode
    && stored.customer_user_id === request.customerUserId
    && stored.stockout_route_id === request.stockoutRouteId;
}


export type OrderPlacementReplayEvidence = StoredOrderPlacementIdentity & {
  merchant_id: string | null;
  has_created_event: number;
  has_complete_route_snapshot: number;
  has_any_route_snapshot: number;
};

/**
 * A committed order is replayable only when its immutable request identity
 * matches and all required creation evidence is present. A routed order must
 * also retain its route snapshot; an order row by itself is never proof.
 */
export function assessOrderPlacementReplay(
  stored: OrderPlacementReplayEvidence,
  request: OrderPlacementRequestIdentity,
): { matchesRequest: boolean; complete: boolean } {
  const matchesRequest = matchesOrderPlacementRequest(stored, request);
  const complete = Boolean(stored.merchant_id)
    && typeof stored.currency_minor_digits === "number"
    && Number.isInteger(stored.currency_minor_digits)
    && stored.currency_minor_digits >= 0
    && stored.currency_minor_digits <= 4
    && stored.has_created_event === 1
    && (stored.stockout_route_id === null
      ? stored.has_any_route_snapshot === 0
      : stored.has_complete_route_snapshot === 1);
  return { matchesRequest, complete };
}


/** SQL predicate evaluated against an outer orders alias named `o`. */
export const ORDER_PLACEMENT_COMPLETE_ROUTE_SNAPSHOT_SQL = `EXISTS(SELECT 1 FROM stockout_route_order_snapshots s JOIN stockout_route_chains ch ON ch.id=s.chain_id JOIN stockout_route_hops terminal ON terminal.id=s.terminal_hop_id AND terminal.chain_id=s.chain_id AND terminal.sequence_no=s.hop_count JOIN stockout_route_order_snapshot_hops terminal_snapshot_hop ON terminal_snapshot_hop.snapshot_id=s.id AND terminal_snapshot_hop.order_id=s.order_id AND terminal_snapshot_hop.chain_id=s.chain_id AND terminal_snapshot_hop.sequence_no=s.hop_count AND terminal_snapshot_hop.hop_id=s.terminal_hop_id WHERE s.order_id=o.id AND s.idempotency_key=('order-route-snapshot:' || o.idempotency_key) AND s.hop_count BETWEEN 1 AND 3 AND s.root_product_id=ch.root_product_id AND s.root_merchant_id=ch.root_merchant_id AND s.canonical_product_id=ch.canonical_product_id AND s.manufacturing_year=ch.manufacturing_year AND o.product_id=terminal.receiving_product_id AND o.merchant_id=terminal.receiving_merchant_id AND o.canonical_product_id=s.canonical_product_id AND (SELECT COUNT(*) FROM stockout_route_order_snapshot_hops sh WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id)=s.hop_count AND (SELECT MIN(sequence_no) FROM stockout_route_order_snapshot_hops sh WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id)=1 AND (SELECT MAX(sequence_no) FROM stockout_route_order_snapshot_hops sh WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id)=s.hop_count AND NOT EXISTS(SELECT 1 FROM stockout_route_order_snapshot_hops sh LEFT JOIN stockout_route_hops h ON h.id=sh.hop_id AND h.chain_id=sh.chain_id WHERE sh.snapshot_id=s.id AND sh.order_id=s.order_id AND sh.chain_id=s.chain_id AND (h.id IS NULL OR h.sequence_no<>sh.sequence_no OR (sh.sequence_no=1 AND h.parent_hop_id IS NOT NULL) OR (sh.sequence_no>1 AND NOT EXISTS(SELECT 1 FROM stockout_route_order_snapshot_hops prev WHERE prev.snapshot_id=sh.snapshot_id AND prev.order_id=sh.order_id AND prev.sequence_no=sh.sequence_no-1 AND prev.hop_id=h.parent_hop_id)))) AND EXISTS(SELECT 1 FROM stockout_route_order_intents i JOIN stockout_route_legacy_hop_links l ON l.route_id=i.route_id AND l.chain_id=s.chain_id AND l.hop_id=s.terminal_hop_id JOIN stockout_referral_routes r ON r.id=i.route_id WHERE i.order_id=o.id AND i.idempotency_key=o.idempotency_key AND i.original_product_id=terminal.source_product_id AND i.original_merchant_id=terminal.source_merchant_id AND i.receiving_product_id=o.product_id AND i.receiving_merchant_id=o.merchant_id AND i.canonical_product_id=s.canonical_product_id AND i.manufacturing_year=s.manufacturing_year AND r.original_product_id=i.original_product_id AND r.original_merchant_id=i.original_merchant_id AND r.receiving_product_id=i.receiving_product_id AND r.receiving_merchant_id=i.receiving_merchant_id AND r.canonical_product_id=i.canonical_product_id AND r.manufacturing_year=i.manufacturing_year))`;


/** SQL expression evaluated against an outer orders alias named `o`. */
export const ORDER_PLACEMENT_EXACTLY_ONE_CREATED_EVENT_SQL =
  "CASE WHEN (SELECT COUNT(*) FROM order_events e WHERE e.order_id=o.id AND e.event_type='created')=1 THEN 1 ELSE 0 END";

export type OrderCancellationReadbackEvidence = {
  status: string;
  cancellation_event_count: number;
  has_exact_cancellation_event: number;
};

/**
 * A cancelled order is replay-confirmed only when its single cancellation
 * audit event is durable and belongs to the exact merchant cancellation.
 * The caller obtains this evidence from the first-primary session.
 */
export function isCompleteOrderCancellationReadback(
  evidence: OrderCancellationReadbackEvidence | null | undefined,
): boolean {
  return evidence?.status === "cancelled"
    && evidence.cancellation_event_count === 1
    && evidence.has_exact_cancellation_event === 1;
}


export type OrderAcceptanceReadbackEvidence = {
  status: string;
  acceptance_event_count: number;
  has_exact_acceptance_event: number;
};

/** An accepted order is replay-confirmed only by one durable event from its owning merchant. */
export function isCompleteOrderAcceptanceReadback(
  evidence: OrderAcceptanceReadbackEvidence | null | undefined,
): boolean {
  return evidence?.status === "accepted"
    && evidence.acceptance_event_count === 1
    && evidence.has_exact_acceptance_event === 1;
}
