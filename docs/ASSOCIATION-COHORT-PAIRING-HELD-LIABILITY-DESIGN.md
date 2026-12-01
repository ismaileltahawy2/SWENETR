# Association immutable cohort, reward pairing, and held-liability design proposal

**Status:** design proposal only — not approved for schema or production implementation  
**Date:** 2026-11-09  
**Scope:** forward-only Association fulfillment for new allocations; preserve all historical rows unchanged.

## 1. Purpose and boundaries

This proposal closes the design gap between the immutable Association TAHAWY allocation snapshot and the actual persisted destinations. It defines three separate evidence layers:

1. an immutable allocation-scoped eligible cohort;
2. non-monetary evidence pairing the TAHAWY projection with its optional minor-unit projection;
3. a positive, append-only TAHAWY held/review liability destination for units that cannot yet be awarded or classified as earned remainder.

It does not authorize a migration, table creation, writer, claim-query change, historical backfill, payout, release, surplus reclassification, reversal, deployment, or merge. It does not change commission rates, split percentages, eligibility policy, or owner accounting policy.

## 2. Existing schema facts that constrain the design

- `commission_allocations` is the immutable allocation/order/currency/rule-version source. Migration 0064 added the v2 TAHAWY component snapshots, including `association_share_tahawy`.
- `commission_component_accruals` (0068) is one immutable component snapshot per allocation/component. Its `held` status does not create a second destination balance.
- `association_pool_rewards` (0005) is the minor-unit Association projection. Its amount is in live-currency minor units and its identity includes allocation, order, merchant, matched product, currency, and eligibility snapshot.
- `association_reward_tahawy` (0069) is the positive arbitrary-precision TAHAWY projection, with allocation/order/merchant/product/currency/rule/eligibility facts. Existing guards require a fulfilled order, eligible merchant/product context, and an aggregate upper bound.
- `budget_surplus_tahawy_entries` (0068/0118/0159) is owner Budget Surplus, not a generic suspense account. Its Association fractional-remainder use is already constrained by the aggregate cap.
- `commission_reserves` is minor-unit denominated and cannot store arbitrary-precision TAHAWY.
- `tahawy_aggregation_book_entries` (0072/0152) is an account-holder claim/reversal book, not an allocation-level held-liability ledger.
- Migrations 0039 and 0157 keep Association reversal fail-closed until both projections have reviewed paired controls. Migration 0159 enforces an exact decimal upper bound, not complete destination equality.

These existing tables must not be repurposed to simulate a missing held-liability destination.

## 3. Immutable cohort contract

### 3.1 Cohort header

A future cohort header should be uniquely bound to one `allocation_id` and carry:

- stable cohort ID and immutable operation/idempotency identity;
- exact `allocation_id`, `order_id`, `canonical_product_id`, and matched product identity;
- source Association amount `A` as canonical positive-or-zero decimal text;
- source currency plus the complete source-time currency-definition provenance tuple, once that tuple is approved and available end-to-end;
- commission rule version, Association eligibility-policy version, and cohort algorithm version;
- frozen member count `n`, floor share `q`, remainder `r`, and deterministic calculation version, all exact decimal text where monetary;
- cohort creation/freeze timestamp and immutable source evidence digest or canonical serialized snapshot.

The header is created once for a new allocation. A retry must load and reuse it; it must never re-query current eligibility and silently produce a different member set.

### 3.2 Cohort members

Each member row should freeze:

- cohort ID and stable ordinal;
- beneficiary merchant ID;
- exact matched product ID and canonical product ID;
- membership/eligibility evidence and relevant policy version at freeze time;
- expected TAHAWY floor entitlement `q`;
- expected minor-unit amount or explicit zero-minor disposition, without inventing a zero-value monetary reward row;
- a deterministic member identity and uniqueness constraint on (cohort, beneficiary).

Members with `q = 0` remain in the cohort. A positive `A` with `n = 0` is represented by an empty frozen cohort plus an explicit full-amount held liability, not by fabricated beneficiary members. A zero `A` still requires a deterministic audited zero-pool completion outcome, but no zero-value financial destination row.

The freeze must occur before any beneficiary reward insert. Eligibility is evaluated once for cohort membership; later conditional write-time checks may still suppress a reward, but that suppression becomes a held outcome for the same frozen member rather than silently shrinking the cohort.

## 4. Non-monetary projection-pairing contract

Pairing evidence is a relationship record, not a monetary ledger and not a second amount destination. It should bind exactly one cohort member to:

- its one positive TAHAWY reward row;
- its optional positive minor-unit Association reward row;
- the same allocation, order, beneficiary merchant, matched product, and canonical product identity;
- source currency, rule version, and the cohort/member IDs.

The minor-unit reward reference is nullable only when the cohort member's independently computed minor-unit entitlement is exactly zero and the stored pairing disposition explicitly says `zero_minor_entitlement`. It is not nullable for a positive minor-unit entitlement. No synthetic zero-value row is inserted into `association_pool_rewards`.

For a positive minor-unit entitlement, the pair must reference exactly one existing `association_pool_rewards` row whose allocation/order/merchant/product/currency identity matches the cohort member. For a positive TAHAWY entitlement, it must reference exactly one `association_reward_tahawy` row with the same identity. Uniqueness must prevent one reward row from being paired to multiple members and one member from receiving duplicate pairs.

Pairing evidence carries no amount and must never be included in either conservation sum. It must not infer historical pairing from merchant/product similarity. Legacy rows remain explicitly unpaired unless trusted source evidence and a separately approved migration rule prove the exact relationship.

## 5. Separate TAHAWY held/review liability

A new allocation-level TAHAWY liability projection is required; no existing table is semantically suitable. Its eventual schema must be separately reviewed and must provide:

- immutable allocation/order/cohort/member linkage;
- component identity fixed to Association;
- canonical arbitrary-precision positive decimal amount;
- currency and source-time currency-definition provenance;
- a constrained reason such as suppressed beneficiary floor share, zero-floor pool, empty eligible cohort, or withheld fractional remainder;
- stable idempotency identity and unique source/member/reason constraints;
- append-only audit metadata, actor/system origin, and review case/reference;
- controlled disposition semantics: remain held, or be reclassified only by an independently authorized append-only compensating/disposition record after review.

This is not Budget Surplus. A held amount must not be inserted into `budget_surplus_tahawy_entries` until the policy explicitly classifies it as earned surplus. It is not a claimable beneficiary entitlement and must not satisfy the source predicate in migration 0152. No payout, account claim, minting, live-currency conversion, or SWENETR issuance is implied.

## 6. Exact conservation and outcome rules

Let `A` be the immutable Association TAHAWY source amount; `n` the frozen cohort size; `q = floor(A/n)`; and `r = A mod n`, calculated with exact arbitrary-precision integer arithmetic. For `n = 0`, do not evaluate division.

For positive `A`, every unit must occupy exactly one destination:

`sum(persisted beneficiary TAHAWY rewards) + sum(Association TAHAWY fractional surplus) + sum(Association held/review liabilities) = A`.

- All expected positive rewards persisted: beneficiary rewards total `n*q`; record `r` as fractional-remainder Budget Surplus only if `r > 0`; held liability is zero/absent.
- One or more frozen members suppressed: retain successful rewards; record `q` as held for each suppressed member; hold the entire `r`; do not create fractional-remainder surplus for that cohort attempt.
- `q = 0` and `A > 0`: hold the full `A`; do not create zero-value reward rows.
- `n = 0` and `A > 0`: hold the full `A` pending a reviewed no-beneficiary disposition.
- `A = 0`: no positive destination row; persist an auditable zero-pool completion state in the cohort/fulfillment evidence.
- No source amount may appear in two destinations. The component accrual remains the source snapshot and is excluded from the destination sum.

The minor-unit projection has its own independent conservation equation and must reconcile against the same frozen cohort. It must never be added to the TAHAWY sum.

## 7. Atomic writer and readback contract

A future writer must use one primary D1 atomic batch for cohort header/members, reward rows, pair rows, held liabilities or earned remainder, audit evidence, and fulfillment state. It must:

1. freeze or load the same cohort before preparing any destination writes;
2. check every conditional insert's affected-row count;
3. create the corresponding held liability for every suppressed positive member share, or abort;
4. write pair evidence only after both projection outcomes are known;
5. include a final SQL guard/sentinel that proves exact cohort membership, exact reward/pair identities, both denomination equations, and exactly one disposition per TAHAWY unit;
6. run the same full verifier after normal resolved-batch success, fulfilled-order replay, and ambiguous acknowledgement recovery;
7. reject same-key/different-payload reuse and return the persisted result for exact replay;
8. read back all source, cohort, member, reward, pair, surplus, held, audit, and fulfillment rows from the primary session after ambiguous acknowledgement; accept success only if the full predicate passes;
9. roll back the entire batch when any required row, pair, destination, or final sentinel is missing or duplicated.

The verifier must compare exact persisted IDs and exact decimal strings; checking only counts or the aggregate upper bound is insufficient.

## 8. Historical compatibility

Keep the existing populated 0078 historical fixture unchanged. Future tests should separately cover minor-only, TAHAWY-only, divergent dual projections, and pre-existing surplus history. Do not manufacture cohort or pair rows for legacy records. A future forward-only writer may require cohort/pair evidence for new entitlements while leaving legacy rows unpaired and preserving their existing claims and terminal states.

## 9. Required review decisions before implementation

The following remain explicit review gates, not implied approvals:

- exact accounting classification and owner of the held/review liability;
- whether and how held liabilities may later be released or reclassified, including approval and audit authority;
- source-time currency-definition provenance fields and their propagation;
- precise minor-unit zero-entitlement derivation and its interaction with the legacy minor-unit pool/reserve/surplus equation;
- cohort eligibility snapshot canonicalization and digest/version scheme;
- whether an allocation may ever have more than one cohort generation (proposal assumes one immutable cohort per allocation);
- retention and treatment of historical one-sided/divergent rows;
- exact writer authorization and operational idempotency-key scope.

Until these decisions are reviewed and approved, keep Association TAHAWY held and payout-disabled. This proposal creates no implementation authorization.


## 10. Follow-up source trace — zero-minor claim path and current writer behavior

A read-only trace of `src/lib/api/commerce.functions.ts` at the proposal's source revision confirms:

- The current writer computes the TAHAWY floor share from `distribution.eligibleMerchantIds.length`, and inserts a TAHAWY reward only when the floor share is positive and the member passes the write-time eligibility query. It skips zero-floor rows, consistent with the existing positive-amount schema.
- The current minor-unit writer skips candidate rewards with `amountMinor <= 0`; therefore zero-minor outcomes also have no `association_pool_rewards` row.
- The current TAHAWY aggregation-choice SELECT for Association uses an INNER JOIN from `association_reward_tahawy` to `association_pool_rewards` on allocation/order/merchant/currency. Consequently, a future TAHAWY reward with an explicitly valid zero-minor pairing (no minor reward row) would still fail the current application-level claim lookup, even though migration 0152's source guard validates the TAHAWY source/beneficiary independently.
- The fulfillment guard and recovery SELECT currently reconcile the minor-unit Association pool and component accrual snapshots; they do not verify TAHAWY reward IDs, TAHAWY surplus/held destinations, cohort membership, or pair IDs.

This means the optional-NULL zero-minor pair disposition is a proposed data contract only. Supporting it for account-holder claim requires a separately reviewed source-query/read-model change and exact source amount/currency provenance rules. Do not remove the INNER JOIN or alter claim semantics as part of this design-only work. Existing production behavior remains unchanged.


## 11. Currency precision provenance dependency — existing contract is authoritative

The Association cohort proposal must not define a parallel currency registry or invent source-time precision fields. The existing `docs/CURRENCY-PRECISION-SNAPSHOT-CONTRACT.md`, `docs/CURRENCY-PRECISION-PRODUCT-ORDER-ALLOCATION-TRACE.md`, and `docs/CURRENCY-PRECISION-WRITER-INVENTORY.md` remain the authoritative cross-project workstream and are still design/inventory gates, not implementation authorization.

The branch's current schema/source evidence confirms the dependency:

- `orders` stores currency and integer minor-unit amounts, but the order snapshot has no persisted currency minor-digit exponent or immutable currency-definition release identity. Migration 0062 protects the existing commercial fields only.
- `commission_allocations` inherits the order currency and immutable amounts, but its reviewed financial-fact guards and component accrual schema do not carry a precision exponent or registry release.
- `commission_component_accruals`, `association_reward_tahawy`, and `budget_surplus_tahawy_entries` carry currency plus exact TAHAWY integer text, but not the source sale's currency precision provenance.
- `getCurrencyMinorDigits` derives precision from runtime `Intl`/ICU metadata. The helper explicitly does not persist the runtime's exact metadata release. The existing precision contract already prohibits treating that mutable runtime lookup as historical source evidence.
- `currency_conversions` stores source/target digits and an FX snapshot ID for a particular conversion, but that is not a substitute for the originating order's currency-definition release.

Accordingly, the cohort header/member/pair/liability design may reference a future verified allocation precision snapshot, but must not mint or reconstruct one. New precision-dependent Association records remain blocked until the ordered product → order → allocation → descendant propagation work in the existing currency contract is separately approved and implemented. Legacy allocations without reliable source-time precision remain legacy-unverified; no EGP/2 assumption or current runtime metadata backfill is permitted.

The Association design's unresolved currency-provenance decision is therefore a dependency on the existing P0 currency workstream, not a new independent policy choice. No registry release, schema, writer, or historical record was changed by this trace.


## 12. Stronger database-level zero-minor claim gate — migration 0119

A further migration trace found that the zero-minor limitation is not only an application-level INNER JOIN:

- Migration `0119_tahawy_aggregation_source_amount_required.sql` requires every new Association TAHAWY aggregation claim to carry a non-NULL `source_amount_minor` and prove it by joining `association_reward_tahawy` to `association_pool_rewards` on allocation, order, merchant, and currency.
- Migration `0152_tahawy_aggregation_claim_requires_exact_held_beneficiary.sql` independently verifies the exact held TAHAWY source and beneficiary, but it does not supersede or remove the 0119 source-amount requirement.
- Therefore a TAHAWY-only entitlement with a true zero-minor projection cannot currently create a valid aggregation claim under the combined database guards. A future NULL pair/zero-minor disposition is not implementable by changing only the application SELECT.

The future claim contract must preserve exact source amount evidence for positive minor entitlements and define a separately approved, auditable zero-minor source representation that satisfies the accounting and security intent of 0119 without inventing a zero-value reward row. Any change to 0119, claim-book schema, application source resolution, or aggregation semantics is a separate migration/review gate. Until then, the proposed NULL pair disposition remains design-only and zero-minor Association TAHAWY claims remain blocked. No existing trigger or claim behavior was changed.


## 13. Claim-book schema detail and a safe zero-minor design alternative

The exact 0072 claim-book schema is more permissive than the 0119 trigger:

- `tahawy_aggregation_book_entries.source_amount_minor` is nullable and its CHECK explicitly permits the canonical string `'0'`.
- `source_minor_digits` is NOT NULL and constrained to 0–4, but it is only a numeric precision snapshot; it is not an immutable currency-definition release identity.
- Migration 0075 validates the Association TAHAWY source owner, exact TAHAWY amount, and source currency independently of a minor reward row.
- Migration 0119 subsequently makes `source_amount_minor` mandatory for every claim and requires the Association amount to be proven by a matching `association_pool_rewards` row. This later trigger is the actual blocker for a zero-minor Association claim.
- The current application claim SELECT also uses an INNER JOIN to `association_pool_rewards`.

A future design may therefore evaluate a narrowly scoped zero-minor branch without creating a zero-value `association_pool_rewards` record: store canonical `source_amount_minor = '0'` in the claim book, and replace the 0119 source guard only through a reviewed forward migration so that the zero branch is accepted exclusively when an immutable cohort member/pairing-evidence record proves all of the following: exact source TAHAWY reward ID, allocation/order/beneficiary/matched-product/canonical-product identity, frozen source currency and precision evidence, and an explicit zero-minor entitlement disposition. Positive-minor claims must continue to require the exact positive `association_pool_rewards` row. The application claim resolver must enforce the same two-branch predicate; a database-only relaxation or application-only relaxation is insufficient.

This is a design candidate, not an approval. It must be reconciled with the existing source-amount security intent, exact account ownership, idempotent single-claim uniqueness, reversal equality (which already copies `source_amount_minor` exactly), and the P0 immutable currency-definition release workstream. Do not accept NULL for a new claim merely because 0072 permits it; the proposed new zero case is the explicit canonical string `'0'` plus independently persisted cohort proof. No trigger, claim schema, or application query changed.


## 14. Legacy one-sided Association rows: migration-tail preservation boundary

The current historical fixture demonstrates a populated dual projection (one minor-unit reward plus one TAHAWY reward) and a pre-existing claim. It does not demonstrate that a one-sided legacy row can be safely paired, claimed, or backfilled.

The migration evidence supports a narrower conclusion:

- Migration 0039 blocks new Association minor-unit reward transitions into cancelled/reversed; it does not create a missing counterpart.
- Migration 0157 blocks a new TAHAWY Association transition to reversed; it deliberately leaves historical terminal rows untouched.
- Migration 0158 validates new Association reward context (fulfilled order, allocation/currency, active Association membership, seller-owned active product, verified canonical identity, and seller exclusion). It is an INSERT-time guard, not a historical reconciliation process.
- Migration 0119 makes new TAHAWY aggregation claims require an exact matching minor-unit reward source. Thus a TAHAWY-only legacy row without a minor reward cannot be newly claimed under the current contract; the existing claim-book row, if any, must be preserved as historical fact.
- A minor-only legacy reward has no TAHAWY reward identity to claim through the Association TAHAWY claim path. Do not synthesize a TAHAWY reward or infer one from amount/currency/product similarity.

Required fixture extension, after separate review and before any migration proposal:
1. Seed a valid minor-only Association reward before the relevant migration tail; assert its exact identity, amount, status, currency and eligibility snapshot survive unchanged.
2. Seed a valid TAHAWY-only Association reward without a matching minor row and without a new aggregation claim; assert its exact identity, amount, status and source context survive unchanged through 0157/0158.
3. Add a separate TAHAWY-only historical case with a pre-existing claim only if the pre-0119 schema/order permits the historical claim to exist; preserve the claim verbatim and assert that no new claim can be inserted after 0119 without the required source evidence.
4. Keep the existing divergent dual-projection fixture unchanged. It tests a different historical condition and must not be repurposed as a one-sided fixture.

No synthetic counterpart, automatic pair inference, cohort membership backfill, claim repair, reward status rewrite, or historical payout is authorized. One-sided legacy records remain explicitly unresolved historical liabilities until an owner/accounting-approved classification and a source-proven remediation contract exist.


## 15. Held-liability disposition lifecycle — additional control requirements

A held-liability row is an outstanding obligation, not a mutable status bucket. Any future disposition mechanism must preserve the original liability fact and record every subsequent decision as a separate append-only event. The design must enforce the following before implementation:

- Each disposition event references one exact liability ID, allocation, cohort/member (when applicable), source component, currency, and source-time precision/release identity. It must not resolve by merchant/product similarity or by a caller-supplied amount alone.
- The sum of all accepted disposition amounts for a liability must never exceed its original positive amount. Any remaining balance must be derived exactly from the original amount minus prior accepted dispositions using arbitrary-precision decimal-integer arithmetic; no floating point or SQLite numeric coercion.
- A disposition must have a closed reason/policy code, evidence or review-case reference, authenticated initiating actor, and separately authorized approver where the disposition changes accounting ownership or moves value to another destination. The server derives actor identity and role from the authenticated session; client-supplied actor IDs are never authoritative.
- Initiator and approver must be distinct for owner-sensitive release/reclassification. The exact authority matrix, emergency exception policy, and whether any disposition may be automated remain owner/accounting decisions; until approved, no release or reclassification path exists.
- Idempotency is scoped to the exact liability and disposition operation. Exact replay returns the persisted event; same-key/different-payload conflicts. Concurrent competing dispositions must be serialized or rejected by a database-enforced outstanding-balance guard.
- Disposition events, approval evidence, and liability source facts are immutable and non-deletable. Corrections require a new compensating event with explicit linkage; never update or erase the original event.
- A disposition to earned Association fractional surplus is allowed only after an explicit policy classification and only for the exact eligible remainder. A held suppressed-member share or unresolved amount must not be relabeled as surplus merely to close the conservation equation.

These are proposed security and accounting-integrity constraints, not approval to create a release endpoint, disposition table, migration, or operational workflow. Until the owner/accounting authority matrix and classification policy are approved, held liabilities remain held and non-claimable.


## 16. Alignment with the owner-approved reversal authorization policy — 2026-11-09

The owner-approved policy in `docs/OWNER-APPROVED-REVERSAL-AUTHORIZATION-POLICY.md` is authoritative for roles and separation of duties. The earlier wording in section 9 that described the initiator/approver matrix as wholly unresolved is superseded by that policy and must not be read as reopening the approved role decision:

- A legitimate transaction participant may request and provide evidence, but cannot approve or execute their own request.
- The project owner or explicitly delegated financial approver approves/rejects the exact canonical request.
- The accounting agent executes only an approved, validated instruction through an authorized writer and cannot self-approve.
- The independent audit agent reviews authorization, lineage, arithmetic, idempotency, conservation, and readback, and cannot modify source facts or approve its own audit exception.
- Incompatible request, approval, execution, and independent-audit duties must be separated for the same operation. Server-side authenticated identity and effective policy/capability version are authoritative.

What remains unresolved is narrower: the Association-specific accounting classification and permitted later disposition of a held liability, including whether it can ever be released or reclassified, the evidence threshold, and any additional approval threshold. The owner-approved referral-reserve exception destination is specific to referral reserves and must not be copied to Association TAHAWY by analogy. Until an Association-specific disposition policy is approved, Association held amounts remain held and non-claimable. This proposal still does not authorize implementation or financial movement.
