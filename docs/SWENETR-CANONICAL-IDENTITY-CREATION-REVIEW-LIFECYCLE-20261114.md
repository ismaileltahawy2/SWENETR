# Canonical Product Identity Creation and Review Lifecycle Contract

Date: 2026-11-14
Classification: static source and migration inspection; documentation only.

## 1. Ownership boundary

Canonical Product Identity is a shared specification/verification fact. Product Listing remains a merchant-owned offer (title, description, category, price, currency precision, stock, status and seller). A listing may reference a canonical identity, but a listing's creation does not verify that identity. Inventory quantity is logically separate even though it is physically stored on `products`.

The current `users.role` model is limited to customer, merchant and supplier. There is no evidenced business-membership or delegated reviewer-grant model in this path.

## 2. Identity key

`createCanonicalProductKey` serializes an ordered ten-field tuple:
1. brand
2. model
3. manufacturing year
4. variant
5. capacity specification
6. memory specification
7. color
8. condition
9. region version
10. barcode

Text fields use Unicode NFKC, trim, whitespace collapse and en-US lowercase. Barcode uses NFKC and trim only, preserving leading zeroes and punctuation. Missing optional values normalize to empty strings. Exact-key matching is intentionally conservative: different or missing specifications do not match.

The database table `canonical_product_identities` stores brand/model, variant, capacity, memory, color, condition, region version, barcode, canonical key, verification status, verified timestamp and creation time. Manufacturing year is not a dedicated column in the inspected DDL; consumers derive it from the canonical key tuple. This coupling is compatibility-sensitive.

## 3. Creation path and atomicity gap

`createProduct` requires an authenticated merchant and derives listing ownership from the session. If brand and model are present, it:
1. derives the canonical key;
2. inserts a new `unverified` identity only if the key does not already exist;
3. reads the identity ID by canonical key;
4. creates the merchant listing with that identity ID.

These are separate database statements, not one explicit D1 batch. If identity insertion succeeds and listing insertion fails, an unreferenced identity can remain. This is a possible orphan/reusable identity outcome, not evidence of production corruption. It may be acceptable if canonical identities are durable shared catalog facts independent of a listing. Do not change it until the domain owner chooses whether first identity creation must be atomic with first listing creation.

If brand or model is absent, the listing is created without a canonical identity. It cannot silently qualify for exact-identity workflows such as stockout routing or Association eligibility.

## 4. Review authorization and write protocol

`reviewCanonicalProductIdentity`:
- uses a first-primary D1 session;
- requires an authenticated actor whose ID exactly matches protected server binding `SWENETR_ADMIN_USER_ID`;
- fails closed if the binding is absent or mismatched;
- accepts only destination statuses `verified`, `held`, or `rejected`;
- requires a 5–500 character note;
- reads the current status and performs compare-and-set update against that exact previous status;
- sets `verified_at` to current time only for `verified`, otherwise NULL;
- inserts immutable actor-attributed before/after review evidence in the same D1 batch;
- uses a deliberate NOT NULL sentinel insert to force rollback if the exact event was not inserted;
- reports success only when both status update and audit event show changes.

The event table has no-update and no-delete triggers. The identity row itself, in the inspected initial DDL, has no equivalent no-delete or canonical-key immutability trigger.

## 5. Lifecycle graph is not enforced

The endpoint accepts all three destination statuses regardless of the previous status. Consequently, the current handler permits transitions such as rejected → verified, held → verified, verified → held and verified → rejected, provided the compare-and-set succeeds. It does not accept `unverified` as a review destination, and it does not enforce a separately declared transition graph.

No dedicated identity review idempotency key exists. A repeated user action can create another review event if it performs a real state transition again; same-state/no-op requests fail the compare-and-set/event batch rather than being treated as an idempotent replay.

Do not invent a transition restriction in the architecture document. The allowed graph, re-review rules, reviewer separation-of-duties and appeal process remain policy decisions requiring owner approval.

## 6. Downstream trust boundaries

- A newly created identity starts unverified.
- Stockout route creation/consumption requires verified canonical identity and exact product identity linkage.
- Association accrual checks verified identity plus active membership, active/nondeleted/in-stock listing, exact canonical identity and fulfilled-sale threshold at the write boundary.
- A verified identity is necessary but not sufficient for Association or route eligibility.
- Identity review status changes do not rewrite historical order canonical identity snapshots or prove a historical transaction was eligible under later rules.

## 7. Required future design sequence

1. Decide whether canonical identities are independent shared catalog facts or must be created atomically with the first listing.
2. Define an explicit review transition graph, re-review semantics and reviewer authority model.
3. Decide identity key versioning and manufacturing-year persistence without breaking existing tuple consumers.
4. Define immutable identity correction/supersession semantics; do not mutate canonical keys in place without a migration and historical-reference plan.
5. Add tests for concurrent identity creation, listing failure after identity insert, status compare-and-set races, audit rollback, forbidden transitions once policy is approved, and downstream eligibility after status changes.
6. Only then consider schema/runtime changes.

## 8. Verification boundary

Inspected `createProduct`, `reviewCanonicalProductIdentity`, `canonical-product-identity.ts`, migration `0005_merchant_association_pool.sql`, route/Association consumers and existing identity tests.
Static inspection only. Tests not run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
