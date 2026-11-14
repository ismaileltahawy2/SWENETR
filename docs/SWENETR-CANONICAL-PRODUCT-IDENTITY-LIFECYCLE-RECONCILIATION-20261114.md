# SWENETR — Canonical Product Identity Lifecycle Reconciliation

**Document ID:** SWN-ARCH-PROD-018  
**Date:** 2026-11-14  
**Status:** Source-backed application and consumer trace; originating DDL and complete trigger history unresolved  
**Scope:** Canonical key construction, merchant listing admission, privileged review, immutable review evidence, and downstream consumers.

## 1. Identity is not a listing

The canonical product identity is the cross-merchant equivalence key for an exact specification tuple. A merchant listing remains a separate offer with its own owner, price, stock, availability and lifecycle. The identity key does not establish listing ownership, current stock, customer offer acceptance or a financial entitlement.

The current key is a JSON tuple of ten normalized fields in this exact order: brand, model, manufacturing year, variant, capacity specification, memory specification, color, condition, region version and barcode.

Text fields use Unicode NFKC, trim, whitespace collapse and en-US lowercase. Barcode uses NFKC and outer trim only, preserving leading zeroes and punctuation. Missing optional specifications normalize to empty strings; they are explicit tuple positions, not omitted JSON properties. Source: src/lib/commerce/canonical-product-identity.ts.

## 2. Merchant listing admission

The createProduct server command:
- requires an authenticated merchant;
- derives the key only when both brand and model are supplied;
- attempts to insert a new canonical_product_identities row with verification_status='unverified', using the canonical key as the conflict identity;
- reads the canonical identity ID back by exact key;
- creates the product listing with that identity ID, or NULL when no identity was admitted.

This is currently a sequence of application database calls, not a single atomic batch spanning identity insertion/readback and product listing creation. A failure between these operations can leave an unreferenced identity row; the reverse failure mode is handled conservatively by leaving the listing's identity NULL if the readback fails. This is a source-level observation, not a claim that such orphan rows have been observed in production.

The create response reports unverified when an identity ID was obtained and missing when it was not. A merchant-supplied specification does not confer verified status.

Source: src/lib/api/commerce.functions.ts:createProduct.

## 3. Privileged review lifecycle

The reviewCanonicalProductIdentity command:
- accepts only verified, held, or rejected as review destinations;
- requires a signed-in actor whose ID exactly matches the protected SWENETR_ADMIN_USER_ID server binding;
- reads the current status before attempting the transition;
- conditionally updates only when the persisted status still equals the observed prior status;
- sets verified_at to the database timestamp only for verified, and clears it for other states;
- inserts an actor event carrying prior status, new status and reviewer note in the same D1 batch;
- uses a deliberately invalid fallback event insert to force batch rollback if the status update/event pair did not commit together;
- checks both update and event changes before returning success.

The source permits a review command to request any of the three destination states from the currently observed state; no explicit transition graph restricting, for example, rejected → verified is encoded in this handler. Any stricter lifecycle rule must be evidenced elsewhere before it is asserted.

Source: src/lib/api/commerce.functions.ts:reviewCanonicalProductIdentity.

## 4. Downstream consumer gates

| Consumer | Identity requirement | Source evidence |
|---|---|---|
| Stockout route admission | Exact identity row must exist, be verified, and have a non-empty canonical key | migrations/0110_stockout_route_verified_identity_guard.sql |
| Legacy route year guard | Origin listing identity must match route identity; identity verified; manufacturing year must equal tuple position 3 | migrations/0124_stockout_year_guard_uses_canonical_identity.sql |
| Normalized route chain/hops | Verified identity, exact canonical ID on source and receiver, matching manufacturing year, merchant ownership and listing state | migrations/0146_stockout_route_chains_and_order_snapshots.sql |
| Route order placement | Route intent identity must match receiving listing; a primary-session read requires verified status before stock is claimed | src/lib/api/commerce.functions.ts:placeOrder |
| Association candidate discovery | Verified identity, same exact canonical ID, active membership, active/non-deleted/in-stock listing, at least three fulfilled sales | src/lib/api/commerce.functions.ts fulfillment path |
| Association reward write | Same identity and listing conditions rechecked at write boundary; migration 0180 separately enforces active, owned, non-deleted and in-stock listing | src/lib/api/commerce.functions.ts; migrations/0180_association_requires_in_stock_matching_product.sql |
| Stockout horizontal entitlement | Exact canonical identity and restock epoch bound into route/fulfillment evidence | migrations/0173_stockout_route_restock_epoch_snapshot.sql; migrations/0174_stockout_horizontal_entitlement_epoch_cap.sql |

A canonical identity can be verified while a specific listing is paused, deleted or out of stock. Consumers must independently validate listing availability and ownership.

## 5. Test evidence

tests/canonical-product-identity.test.ts covers Unicode/case/whitespace normalization, different or missing exact specifications, manufacturing year as a key component, and preservation of barcode leading zeroes. It is source-inspected evidence only; no local Bun test run is claimed.

The route and Association migrations provide additional database-level guards. Their existence does not prove the hosted database has applied those migrations or that every production trigger is present.

## 6. Unresolved schema provenance and integrity questions

1. The repository tree contains 213 migration files. A complete source-content scan of all 213 migrations was attempted but could not be completed within the available tool-call budget. The inspected product/identity/route migration subset did not expose the original CREATE TABLE canonical_product_identities or CREATE TABLE canonical_product_identity_events statements. Do not infer their DDL, constraints, indexes, or triggers from application queries.
2. The original table-creation source may be in an uninspected migration, schema snapshot, generated artifact, or earlier repository history. Its location remains unresolved.
3. No complete inventory of triggers that mutate or constrain identity rows/events has been established. In particular, append-only event enforcement, status-transition guards, key immutability and foreign-key/index definitions must be traced to exact DDL before the schema contract is frozen.
4. The create flow's identity insertion, readback and listing insertion are not currently one atomic batch. Decide whether orphan identity rows are acceptable, or whether a future command contract should make admission atomic; do not change it without migration compatibility and failure-mode tests.
5. The review handler observes prior status before the batch and then conditionally updates. Its compare-and-set predicate protects against a concurrent status change, but the full trigger/constraint behavior and retry/readback semantics require database-source verification.
6. The exact-key normalizer lowercases all non-barcode values using en-US; category is not part of the identity tuple. Any changes to field vocabulary, normalization, or tuple order require a versioned identity-key migration and compatibility plan, not a silent helper edit.
7. No production D1 applied-migration inventory or live identity-row audit is available in this evidence slice.

## 7. Ordered architecture actions

1. Locate the original table DDL and all subsequent ALTER/DROP/CREATE trigger statements from migration history.
2. Build an identity table/trigger owner matrix: immutable key fields, mutable review fields, event append-only rules, allowed transitions, foreign keys, uniqueness and indexes.
3. Reconcile application admission and reviewer commands against those database invariants, including concurrent review, retry, partial failure and readback.
4. Trace every identity consumer in stockout routes, order placement, Association, referral rewards and any reporting/read-model paths.
5. Only after the evidence map is complete, freeze the canonical Product Identity contract and define migration-safe conformance tests.

## 8. Non-authorization

No application source, test, migration, schema, identity key, review permission, product data, financial policy or runtime behavior was changed. This document authorizes no backfill, key re-normalization, schema repair, production query/write, deployment, merge or public release.


## 9. Additional migration-chain evidence — 2026-11-14

The targeted inspection of migrations 0108–0111 establishes that the legacy stockout route schema already declares a foreign key to `canonical_product_identities(id)` in migration 0108. Migration 0110 then adds a BEFORE INSERT trigger named `trg_stockout_route_canonical_identity_verified`, requiring the referenced row to be verified and its canonical key to be non-empty. Migration 0111 adds `trg_stockout_route_year_and_fulfilled_sales_guard`, comparing the route manufacturing year to JSON tuple position 3 and checking persisted fulfilled-order evidence rather than trusting the caller's count.

Migration 0146 creates the normalized route model: `stockout_route_chains`, `stockout_route_hops`, `stockout_route_legacy_hop_links`, order snapshots, snapshot-hop children and fulfillment evidence. It adds explicit immutable/no-delete triggers to these evidence records. The compatibility link is explicit and does not infer legacy links for historical routes. Migration 0147 adds product/chain exclusivity guards. These are route evidence consumers and do not define the canonical identity table itself.

Migration 0002 was inspected and defines users, sessions, products, orders and order events, but does not define either canonical identity table. Therefore, the identity DDL must be in a later migration before 0108, a non-migration schema source, or earlier repository history. The exact origin is still unlocated. The broad 0001–0107 source scan was not completed; no claim is made that those migrations were exhaustively searched.

### Newly confirmed ownership implications

- Canonical Product Identity owns the cross-merchant identity record and review state; it does not own the listing's stock or availability.
- Product Listing remains the referenced offer row and carries merchant ownership and stock in the current persistence model.
- Legacy Stockout Route is append-only route-decision evidence; normalized Route Chain/Hop and Order Snapshot records provide the later explicit route lineage.
- Route evidence consumers require verified canonical identity, but they independently validate listing ownership, availability, fulfilled-sale evidence and route continuity.
