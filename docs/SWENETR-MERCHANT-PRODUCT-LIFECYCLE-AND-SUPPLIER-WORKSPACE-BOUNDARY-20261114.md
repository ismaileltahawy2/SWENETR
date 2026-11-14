# Merchant Product Lifecycle and Supplier Workspace Boundary

Date: 2026-11-14
Classification: static source/schema reconciliation; documentation only.

## 1. Distinct domain objects

The inspected implementation separates three concerns that must not be collapsed into one product record:

1. Canonical product identity: shared exact specification tuple, subject to owner/reviewer verification. It is not a merchant's stock or offer.
2. Merchant listing/offer: row in `products`, owned by `owner_id`, carrying title, description, category, price, currency/precision, status, deletion marker and canonical identity link.
3. Inventory quantity: currently stored on the merchant's `products.stock` row. Explicit replenishment is represented by a separate immutable restock-event ledger and trigger-applied quantity change; order placement decrements stock; eligible cancellation restores it through its own order transition.

A canonical identity can therefore be shared by multiple merchant listings, while listing ownership and quantity remain merchant-scoped.

## 2. Merchant listing commands and boundaries

### Create
`createProduct` is merchant-role gated and derives canonical identity only when both brand and model are supplied. It inserts/reuses an `unverified` canonical identity, reads its ID, then inserts the merchant product listing in a separate write. These are not one D1 batch: a failed listing insert can leave a reusable identity row. This is a source-level partial-write possibility, not evidence of a production orphan. The create command has no request idempotency key in its inspected validator.

The returned identity status is unverified; listing creation does not grant canonical identity verification or route/Association eligibility.

### Restock
`replenishMerchantProductStock` is merchant-role gated and requires product ID, positive quantity and UUID idempotency key. It verifies replay identity against product, merchant and quantity; writes the restock event through a guarded SQL statement; trigger applies stock and epoch; it reconciles ambiguous outcomes by reading the exact event back. It does not make the merchant listing public or alter canonical identity status.

### Remove from active catalogue
`deleteMerchantProduct` is an owner-scoped soft deletion: it sets status to paused and `deleted_at`, and does not physically delete the product. This preserves references/order history. The command has no explicit idempotency token; repeat attempts return no-change rather than a successful replay.

### Reads
Public catalogue and merchant summaries are read projections, not write capabilities. Merchant inventory/dashboard reads are actor-scoped. Existing projection audit records the dashboard's operational customer contact/address fields and its use of `SELECT orders.*`; keep this as a DTO minimization/schema-coupling issue, not as evidence of cross-merchant disclosure.

## 3. Missing merchant lifecycle commands in the inspected commerce API

The server-function export inventory contains create listing, restock and soft-delete commands. It does not expose a dedicated merchant command to edit listing title/specification/price/currency, change listing status back to active, or hard-delete a listing. Order placement snapshots price/currency and canonical identity, so any future listing-edit command must preserve immutable historical order snapshots and explicit currency-release lineage.

Do not infer that direct database edits are supported merchant workflows. Any new edit/re-activation command needs actor ownership, field-level validation, optimistic concurrency/idempotency, historical snapshot protection and appropriate canonical identity review rules.

## 4. Supplier workspace is not supplier commerce

`prepareAiSupplierWorkspace` is an AI task preparation endpoint, not a supplier onboarding or supplier transaction aggregate. It requires authenticated `supplier` role, binds the AI resource and tenant to the same actor, authorizes only `supplier.workspace.prepare`, persists a task/result proposal, and requires human approval. Its workspace reports `readiness: profile_only`, offers only `review_account_profile`, and explicitly blocks:
- creating supplier offers;
- changing supplier stock;
- accepting or fulfilling orders;
- changing prices or commercial terms.

The handler itself identifies the blockers: supplier offer/inventory ownership contracts are not implemented, and supplier onboarding evidence/approval is not connected. The returned `persisted: false` describes the workspace artifact; it must not be misread as proof that the AI task/result ledger was not persisted.

Consequently, a supplier account role currently proves only the account's selected role classification. It does not prove legal/business verification, approved supply authority, stock ownership or authority to transact.

## 5. Required future bounded-context split

Keep the following contexts separate but coordinated:
- Canonical Product Identity: exact normalized specification, verification/review history and correction lineage.
- Merchant Offer: merchant-owned commercial listing, price/terms and lifecycle.
- Merchant Inventory: on-hand quantity, restock events/epochs, order decrement and cancellation restoration.
- Supplier Onboarding & Verification: evidence intake, reviewer decisions, status/expiry/revocation and audit. Not yet implemented as a commerce lifecycle.
- Supplier Offer & Supply: supplier-owned supply commitment, availability and terms. Not implemented; must not reuse merchant `products` ownership by assumption.
- Order & Fulfillment: immutable order snapshots, merchant execution and evidence; future supplier sourcing/fulfillment must be an explicit order-allocation contract.

Cross-context operations should be explicit commands/events with stable identities and idempotency. Do not make canonical identity verification automatically approve a merchant or supplier, and do not make supplier approval automatically create inventory or an offer.

## 6. Architecture decisions to defer until evidence/owner approval

- Whether first canonical identity creation should be atomic with the first merchant listing or remain independently durable/reusable.
- Merchant listing edit/re-activation lifecycle and its version/concurrency policy.
- Supplier verification evidence types, review authority, expiry and appeal process.
- Supplier offer/inventory ownership model and whether supplier fulfillment is direct or mediated through merchant allocation.
- Whether a merchant may also hold a supplier capability, and how the two legal/business identities and ledgers remain separated.

## 7. Evidence boundary

Inspected `createProduct`, `replenishMerchantProductStock`, `deleteMerchantProduct`, `listProducts`, `listPublicMerchants`, `getMerchantDashboard`, `prepareAiSupplierWorkspace`, the commerce server-function export inventory, core product/user schema, and the previously recorded canonical identity, inventory, catalog projection and stockout/entitlement audits.
Static source inspection only. No runtime/schema/migration/ledger changes; tests not run; production D1 applied state unknown. Absence claims are scoped to the inspected commerce API surface.
