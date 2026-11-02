# P1 Transaction Referral Target Semantics — Evidence Gate

**Status:** Unresolved design gate; no settlement writer is authorized.  
**Policy boundary:** This document does not change the approved 1% platform commission or the 50/20/20/10 split. The horizontal 20% remains equally allocated among the distinct original merchant and receiving merchants actually present in the fulfilled order's verified immutable route snapshot.

## 1. Schema facts confirmed

Migration `0064_fixed_commission_components_and_referral_ledgers.sql` defines `transaction_referral_rewards` with:

- one required `beneficiary_merchant_id`;
- one required `referred_to_merchant_id`;
- one `amount_minor`, currency, rule version and eligibility snapshot;
- `UNIQUE(allocation_id, beneficiary_merchant_id)`;
- immutable guards covering both merchant identity columns and the financial/evidence facts;
- beneficiary and allocation indexes.

The row therefore represents one aggregate reward per merchant beneficiary per allocation. The schema requires exactly one target merchant identity for that row, but the approved horizontal cohort may contain multiple distinct route participants. A single scalar target cannot, by itself, preserve all route-participant roles or the sequential edges of a multi-hop chain.

The route-chain work in migrations 0146–0147 and the order-specific attribution resolver records ordered route participants with the current order/allocation, route/hop evidence, original merchant, receiving merchant and sequence. The planner's horizontal allocation is equal across the distinct verified merchant cohort. That cohort is not the same data shape as a single beneficiary-to-one-target pair.

## 2. Cases the existing scalar cannot resolve without a policy decision

For a verified route A → B → C:

- A, B and C may each be members of the equal horizontal reward cohort when all are present in the fulfilled order's immutable snapshot.
- The current reward uniqueness rule allows one aggregate reward row per beneficiary for the allocation.
- The current required target column permits only one `referred_to_merchant_id` on each aggregate row.
- The schema alone does not establish whether that target means the next hop, the previous hop, the terminal seller, the route root, or another merchant relationship.
- The terminal participant has no subsequent hop. Choosing itself, the root, or another participant as its target would invent a semantic rule not proven by the current schema.
- A merchant may appear in multiple route roles or across multiple attempts/hops. Deduplicating the reward cohort by merchant ID does not preserve those separate evidence roles.

No target mapping is to be inferred from the column name, route order, current seller, or a convenient NOT NULL value.

## 3. Safe representation direction

Keep `transaction_referral_rewards` as the single aggregate financial destination per (allocation, beneficiary). Do not weaken its uniqueness or immutable identity guards.

Before a writer is implemented, add a forward-only, append-only evidence relation under each aggregate reward that preserves every distinct route participation fact, rather than forcing all route evidence into one scalar field. At minimum, the relation should bind:

- aggregate reward ID, allocation ID, order ID and currency;
- beneficiary merchant ID;
- route-chain ID and immutable order-snapshot ID;
- exact ordered hop/evidence ID and sequence;
- source/original merchant ID and receiving merchant ID for that hop;
- participant role(s) as evidenced by the hop, without collapsing distinct roles;
- rule version and a canonical evidence snapshot/hash;
- a deterministic unique path/participation identity and idempotency key.

Insert guards must prove that every participant row belongs to the exact order's immutable route snapshot, the same allocation, the same chain, and an ordered hop present in that snapshot. Unrelated orders, product-level attempts, later-appended hops, another chain, or caller-supplied merchant identities must not authorize a row.

The aggregate reward amount remains the one financial entitlement. The child relation is evidence only; it must not create additional reward destinations. A commit guard must require that each aggregate transaction reward has the exact expected evidence set and that the sum of aggregate transaction rewards plus transaction-referral Budget Surplus equals the immutable transaction-referral component exactly.

## 4. Legacy scalar compatibility

The existing `referred_to_merchant_id` column is NOT to be repurposed or assigned a guessed value. No synthetic backfill is permitted for historical rows.

Before runtime integration, inspect all readers, reports, payout authorization and export consumers of this column on the active PR stack. If a legacy consumer requires a scalar, define a separately reviewed deterministic compatibility projection only after the business meaning is established. The normalized evidence relation remains authoritative for multi-hop route attribution. If no evidence-backed scalar meaning exists, the writer must remain blocked rather than populate a misleading value.

## 5. Required acceptance tests

- Single-hop A → B, multi-hop A → B → C, and a sale whose immutable snapshot terminates at B before C is appended.
- Original, intermediate and terminal merchant beneficiaries; every reward beneficiary's complete participant evidence is persisted.
- A merchant appearing in multiple roles, repeated references to the same hop, and duplicate merchant IDs across hops/attempts.
- No-route order: no transaction-referral reward rows; the component is handled by the existing permitted surplus rule.
- No evidence from another order, another route chain, a later hop, or a product-level attempt may be included.
- Missing, ambiguous, duplicated, reordered or tampered evidence fails closed.
- Same-key retry is idempotent; a different key cannot create a second aggregate reward.
- Aggregate horizontal amounts remain equal, deterministic, and conserved including minor-unit remainder.
- Real Worker/D1 tests verify atomic insertion, rollback, retry, concurrency, and compatibility consumers.

## 6. Current implementation boundary

- PR #64 supplies sequential route-chain and order-specific snapshot foundations; it remains subject to its own stack review and exact-head CI evidence.
- PR #65 adds the independent vertical tree path-contribution ledger. It does not solve horizontal transaction target semantics.
- The current attribution resolver exposes verified route participants, and the pure planner exposes the distinct horizontal beneficiary cohort and equal amounts.
- No transaction-referral settlement writer, target mapping, payout, reserve release, production migration, deployment or public financial activation is implemented by this document.

**Decision:** The existing scalar target field is insufficient as the sole authoritative representation for the approved multi-hop equal-cohort policy. Preserve the field and its guards; add normalized route-participation evidence only after all active consumers are traced and the legacy compatibility meaning is explicitly approved. Keep Issue #63 and the atomic writer Issue #58 open.
