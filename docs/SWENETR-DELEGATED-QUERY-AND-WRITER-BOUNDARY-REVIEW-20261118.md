# SWENETR — Delegated Query and Writer Boundary Review

**Date:** 2026-11-18  
**Status:** Static source + migration contract review; runtime unverified  
**Branch:** `docs/core-architecture-boundary-map-20261114`  
**Parent:** `SWENETR-38-SERVER-EXPORT-DIRECT-SQL-AND-DELEGATED-WRITE-MAP-20261118.md`

## 1. Scope

Reviewed the delegated helpers most material to the 38-export boundary map:
- `restock-event-sql.ts`
- `referral-settlement-writer.ts`
- `currency-conversion-writer.ts`
- `catalog-queries.ts`
- `customer-order-queries.ts`
- `merchant-dashboard-queries.ts`
- `stockout-route-queries.ts`
- `approval-evidence-ledger.ts`
- AI migrations 0187, 0188, 0191 and 0201.

This is a bounded source review, not an exhaustive transitive import, all-trigger, runtime D1 or test execution proof.

## 2. Helper boundary findings

### 2.1 Inventory replenishment — immutable event is the application write

Source: `src/lib/commerce/restock-event-sql.ts`, blob `bd6bb26a4b0ecf4d15dafbe12afa4e07a33a093c`.

- The helper inserts one `product_inventory_restock_events` row using `INSERT … SELECT` from the seller-owned `products` row.
- It binds the product ID and merchant ID and repeats `p.owner_id=?`; the event captures actor, canonical product identity, previous stock, quantity, resulting stock, event kind, restock epoch and idempotency key.
- Restock epoch is calculated across merchant + canonical product identity; a zero-stock transition increments the epoch, a positive-stock replenishment retains it.
- The helper itself does not update `products.stock`; migration 0172's trigger is the quantity writer. The event is append-only under its migration guards.
- **Remaining proof:** inspect the handler's complete idempotency/readback and affected-row handling with the exact trigger body; run the SQLite/D1 integration suite only in the supported environment. No runtime result is claimed.

### 2.2 Held referral reserve — verified attribution + atomic held reclassification

Source: `src/lib/commerce/referral-settlement-writer.ts`, blob `6e44d764b20c11b3fa6ba58dcdfed209bbb009e3`.

- The writer receives a server-authenticated actor and allocation ID; it accepts no caller-provided amount, beneficiary, currency, attribution snapshot or status.
- It resolves verified attribution, then reads allocation/order and requires a fulfilled order whose `merchant_id` equals the actor ID. Currency, minor precision and referral share are cross-checked against the verified allocation.
- It builds deterministic settlement identity and expected immutable row sets for tree rewards/path contributions, transaction rewards/route roles, horizontal entitlements, surplus destinations, reserve reclassifications and audit evidence.
- The writer composes a D1 batch: settlement header, family-specific destination rows, audit event and preparing→committed transition. It checks expected changes and then performs exact multi-table readback; after ambiguous acknowledgement it does not blindly rebuild if a settlement header exists or readback is unavailable.
- The writer uses `executeD1BatchWithReadback`; its result is held reclassification, not payout, bank transfer or live-wallet release.
- **Remaining proof:** confirm the caller always supplies the first-primary session-bound DB handle; inspect every helper called by attribution loading and bulk SQL generation; verify full migration/trigger ordering and D1 runtime semantics.

### 2.3 FX conversion — immutable reporting/comparison evidence, not settlement

Source: `src/lib/commerce/currency-conversion-writer.ts`, blob `f199ea7f06e27138404683de1ee4e34187f6bdfb`.

- The writer requires an order reference and reads the source order only when `status='fulfilled'`.
- Source amount, currency and minor precision must exactly match the persisted order snapshot. It reads the referenced exchange-rate snapshot and validates the source/target pair.
- Target precision remains derived from the current `getCurrencyMinorDigits` helper rather than an immutable currency-definition release. This is an explicit remaining architecture gap.
- Existing conversion identity is reused only after immutable-field equality. New conversion rows are inserted once, then read back by exact identity and generated ID. On a uniqueness race, only an exact immutable match is reused.
- The writer has a purpose type including settlement at the data-contract level, but the reviewed path is explicitly constrained to reporting/comparison and the endpoint rejects settlement purpose. This is valuation evidence, not money movement.
- **Remaining proof:** close currency-definition release provenance and confirm all call sites preserve the reporting/comparison-only restriction.

### 2.4 Customer order queries — repeated ownership predicates and minimized timeline

Source: `src/lib/commerce/customer-order-queries.ts`, blob `adb3d4b10a513927020f7482cff5add6c54b01bf`.

- Customer order list repeats `orders.customer_user_id=?` in SQL; caller authentication alone is not the only ownership boundary.
- Timeline query joins `order_events` to `orders` and repeats both customer ID and order ID.
- Timeline event types are allow-listed to created/accepted/fulfilled/cancelled; internal guard, commission, referral and operational events/free-text notes are not projected.
- **Remaining proof:** cross-customer adversarial test execution, retention/page-boundary behavior and precise customer/merchant DTO privacy acceptance.

### 2.5 Merchant dashboard — seller-scoped query, sensitive customer fields

Source: `src/lib/commerce/merchant-dashboard-queries.ts`, blob `0d32fe564ac82a151b12bf01765352e214fb6a41`.

- Every query is parameterized by the authenticated merchant ID and uses `products.owner_id=?` or `orders.merchant_id=?`; order joins also require product owner to equal order merchant.
- The dashboard returns merchant-owned product/order projections and groups fulfilled sales by currency and precision rather than adding different currencies.
- The order projection includes `customer_name`, `customer_phone` and `delivery_address`. These are sensitive fields but may be operationally necessary for merchant fulfillment. They need an explicit purpose/role/retention and UI-display contract; this review does not classify them as an authorization bypass.
- **Remaining proof:** document which merchant staff/roles may see contact and address data, when it is available in order lifecycle, and what is masked after terminal completion.

### 2.6 Public catalog — intentionally public but includes stock and price

Source: `src/lib/commerce/catalog-queries.ts`, blob `8688f91b4997b5d88abb226c875ca7d9006f2998`.

- Read-only query selects active, non-deleted product offers, including price, currency, precision and stock; bounded to 60 rows.
- This is a public offer projection, not inventory reservation or order authority.
- **Remaining proof:** align stock visibility and listing publication rules with product UX/privacy policy; ensure all returned monetary fields retain currency precision.

### 2.7 Public stockout route discovery — strong relational consistency filters

Source: `src/lib/commerce/stockout-route-queries.ts`, blob `93be345c8564411d6781424dce53c311befda435`.

- Public route options require matching route/legacy-link/hop fields, exact chain identity, contiguous sequence and parent continuity, correct receiving product ownership, active receiving listing with stock, verified canonical identity and merchant role.
- Route options are bounded to 300 and expose route ID, receiving product, original title/merchant name and attempt number.
- The query is discovery only. Route creation separately revalidates all preconditions and writes the route chain.
- **Remaining proof:** confirm public projection does not reveal restricted merchant data; race acceptance is covered by create-route transaction and migration guards.

### 2.8 AI approval evidence — database guards close the task-state race

Sources: `src/lib/ai/approval-evidence-ledger.ts`, blob `de8d629cdc934f44fabc5aef0ca94e010e35ba51`; migrations 0187, 0188, 0191 and 0201.

- The helper reads the persisted task, requires `awaiting_approval`, parses the exact envelope, binds the approver to a server-authenticated human ID, reads the immutable action manifest, validates its digest and evaluates task-bound approval evidence.
- It inserts one immutable approval record with `ON CONFLICT DO NOTHING`; schema uniqueness limits one approval record per task.
- The preflight reads and final insert are separate statements, but migration 0191's BEFORE INSERT trigger rechecks the task is still awaiting approval and that task, tenant, requester, policy version and single resource scope match. Migration 0201 adds exact action-manifest digest matching. Therefore a concurrent task-state transition between preflight and insert is rejected at the database boundary.
- Migration 0187 constrains state/version transitions. Migration 0188 separately governs **consumption**: the consumption INSERT requires the matching execute task still awaiting approval and advances task state + appends its state event in the same statement trigger.
- Approval record creation does not itself consume the approval or dispatch an action. No dispatcher is introduced by these records.
- **Remaining proof:** verify the admin route's approver policy and separation-of-duties rule; integrate immutable policy-release ID+digest into a future versioned approval record; execute SQLite/D1 race tests. Existing schema-v1 approval binds policy-version string and manifest digest, not the new immutable release pair.

## 3. Resulting architecture corrections

1. Do not describe all delegated writes as "hidden API writes"; each has a distinct owner contract. Restock event, reserve reclassification, FX valuation and AI approval are separate persistence paths.
2. Keep the public catalog, public route discovery, customer order and merchant dashboard as read-model contracts; none should own the underlying domain writes.
3. Treat merchant customer-contact fields as a sensitive operational projection requiring an explicit data-purpose contract, not as a generic dashboard field.
4. Currency target precision remains a mutable-runtime dependency until currency-definition release provenance is closed.
5. AI approval creation, approval consumption and execution are three separate lifecycle facts. Only consumption advances an execute task; neither approval record nor declarative plan proves dispatch.
6. All source findings remain static. Existing test files are not marked passed; no tests or builds were run in this pass.

## 4. Ordered follow-up

- **P0:** exact D1 runtime semantics and tests for restock trigger, reserve settlement batch/readback and task approval race.
- **P0:** role/need-to-know contract for merchant access to customer contact and delivery address.
- **P0:** currency-definition release and target precision provenance before expanding FX-dependent displays or conversions.
- **P1:** helper closure for remaining commerce and AI read/write adapters.
- **P1:** canonical route generation/build and end-to-end transport verification.
- **P2:** only after core boundaries are frozen, consider adapter extraction; no independent services or new feature modules.

No source, migration, schema, production data, financial transfer, AI dispatch, merge, deployment or public release was changed or authorized.
