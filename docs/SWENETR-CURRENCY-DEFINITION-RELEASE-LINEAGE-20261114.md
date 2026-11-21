# Currency Definition Release Lineage — Core Architecture Reconciliation

Date: 2026-11-14  
Branch: `docs/core-architecture-boundary-map-20261114`  
Classification: architecture evidence and rollout contract only; no runtime/schema change.

## 1. Decision boundary

The canonical accounting context for a live-currency minor-unit amount is:

`(currency_code, currency_minor_digits, currency_definition_release_id)`

All three fields form one immutable tuple. Currency code plus exponent is insufficient: the same code and exponent may exist in distinct approved definition releases. A release ID is not a display label, runtime ICU version, FX quote ID, or arbitrary client value.

The release is selected by a server-side, purpose-aware registry lookup. The registry release and its currency definition rows must be immutable, auditable and approved before any release is provisioned or activated. The SIX / ISO 4217 source selection and internal registry direction are documented elsewhere; legal reuse, original-source evidence, release proposal and explicit activation gates remain open. This document does not authorize seeding, minting, activating, or enabling a release.

## 2. Current checked-in state

| Layer | Current evidence | Missing release provenance |
|---|---|---|
| Product price | Migration 0184 adds `products.currency_minor_digits`; current product writer resolves EGP digits and persists them. | No `currency_definition_release_id`; runtime Intl is still used as precision source. |
| Order | Migration 0184 copies the product exponent to `orders.currency_minor_digits`, checks product/order match, and freezes currency/product/precision. | No release ID copied from product. |
| Commission allocation | Fulfillment reads the accepted order and stores currency and monetary facts; current API also uses the order precision for descendants. | Allocation has no explicit release ID; lineage currently has to join the order. |
| Association minor-unit reward | Fulfillment insert supplies `source_minor_digits=order.currency_minor_digits`. | No release ID. |
| Association TAHAWY reward | Fulfillment insert supplies `source_minor_digits=order.currency_minor_digits`; migration 0183 adds immutable precision field. | No release ID. |
| Referral Tree reward | Referral settlement writer reads order precision and writes `source_minor_digits`; migration 0183 adds immutable precision field. | No release ID. |
| TAHAWY claim book | Migration 0072 stores source currency/digits; 0181/0182 enforce exact Association pair and Referral Tree source precision match. | No `source_currency_definition_release_id`; claim/reversal equality cannot distinguish releases. |
| FX rate/conversion | Rate snapshot pins pair/rate/timestamps; conversion stores source/target digits and exact retry payload. | No independent source/target release IDs on the two FX legs. |
| Gold quote/conversion | Gold price snapshot stores currency/digits; conversion derives source/target quote ancestry. | No release ID on either quote leg. |
| Budget Surplus and settlement descendants | Existing writers/readbacks reconcile amount/currency and their respective identities. | No canonical release tuple on every descendant or readback. |
| Read models | `money-amount.ts` already models verified versus legacy-unknown context and requires a release ID for verified values. | The production ledger schemas and readers do not yet supply that field. TAHAWY non-empty summary therefore fails closed. |

### Important distinction: precision fields already added

Migrations 0183 and 0184 are present in the checked-in branch. They add source-time exponent fields to Association and Referral Tree reward records and product/order precision snapshots. Migration 0182 then requires a new Referral Tree TAHAWY claim to match the exact source reward exponent; migrations 0181 and 0182 enforce exact Association paired-projection context. These migrations improve precision lineage but do not establish currency-definition release provenance.

The fulfillment writer currently supplies `order.currency_minor_digits` to both Association reward projections. The Referral Tree settlement writer derives `source_minor_digits` from the exact order joined through the allocation and persists it. This is stronger than claim-time Intl lookup, but still only proves the exponent snapshot—not which approved immutable definition release authorized it.

## 3. Canonical lineage graph

```text
Approved immutable currency-definition release
                 |
          currency definition row
                 |
       product price snapshot
                 |
          order snapshot
                 |
       commission allocation
          /      |       \
 Association  Referral  reserves / surplus
 minor +      Tree      and other minor-unit
 TAHAWY       reward    destinations
          \      |       /
           TAHAWY claim book
             + reversal
                 |
          account read model
```

The exact source relationship must remain traversable without relying on current registry state. A superseded or suspended release remains valid historical evidence for already-created records; suspension affects new transactions only under the approved listing lifecycle policy.

FX is a two-leg graph: source order/context and target currency definition must each resolve to their own immutable release identity. Gold valuation is a two-quote graph: each immutable quote snapshot carries its own currency release identity, and the conversion inherits the source and target identities through those exact quote references. Never collapse these into one generic currency ID.

## 4. Required persistence and writer contract

1. **Registry:** introduce a release header and release-scoped currency definition rows only after legal/source/review gates. A row must distinguish ordinary transaction currency from funds, precious metals, special-purpose codes, and non-currency entries. `N.A.` is not zero digits.
2. **Product:** new price creation resolves the active approved release server-side and stores code, digits and release ID together. Existing products keep their pinned tuple; release supersession does not silently migrate them. Unknown legacy products remain readable but cannot create precision-dependent new orders.
3. **Order:** placement copies the exact product tuple in the same transaction as price/quantity/order facts. Database guards reject partial or mismatched tuples and freeze all three fields.
4. **Allocation:** fulfillment derives the tuple from the exact order and persists it explicitly or through an immutable, enforced FK ancestry. If using ancestry rather than duplicate columns, every reader and descendant must join the exact order/allocation and prove the FK chain; no fallback to mutable lookup.
5. **Descendants:** Association, Referral Tree, Transaction Referral, reserves, reclassifications, Budget Surplus, and every minor-unit destination must inherit or validate the same allocation tuple. Exact batch readback must compare it for every row. TAHAWY records carry the source currency tuple separately from their arbitrary-precision TAHAWY amount.
6. **Claims/reversals:** add `source_currency_definition_release_id` to the TAHAWY claim book. New claims derive it from the exact source entitlement → allocation/order chain; the client cannot supply it. Claim retry, idempotency equality, response, reversal equality and DB triggers must include it. Existing claims with no release remain legacy-unknown; never assign the currently active release.
7. **FX:** pin source and target release IDs on the immutable rate snapshot or equivalent immutable leg records, then persist both on conversion. Include both in payload equality, idempotent retry and readback. Preserve duplicate-identity rejection; no upsert.
8. **Gold:** pin release ID on each immutable price quote. Gold conversion validates source/target release identities through the exact quote rows, while preserving existing timestamp-instant and arithmetic-version guards.
9. **Read models:** every sum/group key uses the complete tuple. TAHAWY grouping key is `(source_currency, source_minor_digits, source_currency_definition_release_id)`. Budget Surplus and merchant/owner dashboards must never combine equal currency/exponent values from distinct releases.
10. **Legacy:** represent missing release evidence as `legacy_unknown` with an explicit reason. It may be displayed as historical evidence where safe, but must not be aggregated with verified money contexts or used for precision-dependent claims, reversals, conversions or settlement.

## 5. Migration ordering and safety

- A: registry release schema and definition rows, with no seed or active release until approval.
- B: nullable release-ID columns/FKs on product and order roots; retain historical NULLs; new writers require a verified tuple. Extend 0184 guards without weakening its existing EGP-only and immutability rules.
- C: allocation + all descendant ledger tuple propagation, including the fulfillment batch, referral settlement batch, Association and Budget Surplus paths. Preserve atomicity, conservation, idempotency, no-replace, terminal-state and exact readback controls.
- D: FX/gold two-leg provenance and retry/readback extension; preserve settlement fail-closed triggers.
- E: TAHAWY claim/reversal release identity and source-family DB guards; preserve 0079, 0181, 0182 and later compensation controls.
- F: read models, exports and UI formatting; group only by complete verified context and expose legacy-unknown state explicitly.
- G: clean-install and populated full-tail migration tests, writer rollback/replay/concurrency tests, distinct-release grouping/replay tests, then exact-head CI.

No migration should be authored until the table-by-table writer/read/trigger dependency inventory and the legal/registry release gates are closed. The above is an ordered target contract, not approval to begin implementation.

## 6. Mandatory regression matrix

- Same currency + same digits + different release IDs remain separate in every aggregate.
- Product → order → allocation → every descendant preserves the identical tuple.
- A mismatched code, exponent, or release ID is rejected at DB write boundary.
- Existing products/orders retain historical tuple after release supersession; explicit suspension affects new orders only.
- TAHAWY Association claim requires both held projections to match the full source tuple; Referral Tree claim matches the exact source tuple.
- Claim replay with same tuple is exact; changed release identity conflicts and leaves the original claim untouched.
- Claim reversal exactly matches the original release identity.
- FX exact retry with same two release IDs reuses the existing row; changed source or target release conflicts.
- Gold source and target quote releases remain independently bound.
- Historical rows without a release remain legacy-unknown and are never backfilled from today's registry.
- Settlement remains rejected in application and database layers.
- All existing monetary amounts, currency codes, precision snapshots, order states, reserve states and idempotency identities remain unchanged by additive migration.

## 7. Verification classification

Static inspection of current source and migrations only. Migrations 0181–0184 are inspected as checked-in source, not confirmed applied to production D1. No Bun tests were run in this pass. No runtime code, schema, financial record, currency release or production state was changed.


## 8. Read-model consumer audit addendum — 2026-11-14

The focused consumer audit is recorded in `SWENETR-FINANCIAL-READ-MODEL-CURRENCY-LINEAGE-AUDIT-20261114.md`. It confirms that the merchant dashboard currently groups fulfilled sales by `(currency, currency_minor_digits)` without a release identity; this becomes a merge risk once multiple releases with the same code/exponent exist. The generic `money-amount.ts` tuple validator is explicitly not imported by production paths, so its correct semantics do not establish production adoption. Budget Surplus entries inherit currency through allocation FK and are protected by immutable/no-delete and pool-conservation guards, but the checked-in guards compare currency code only and do not yet prove release lineage. Owner-only access is a separate authorization gate. No runtime or schema changes; tests not run.


## 9. Owner-authorized source artifact and current implementation boundary — 2026-11-21

The project owner explicitly authorized repository inclusion and commercial use of the supplied List One XML within SWENETR and accepted legal responsibility for that instruction. The raw artifact is committed at `data/reference/iso-4217/list-one.xml`; its exact bytes, SHA-256, Git blob identity, embedded publication date and owner statement are documented in `data/reference/iso-4217/README.md`. This supersedes the earlier no-vendoring/legal-clarification gate as a project instruction. It is not an independent legal opinion or a claim that SIX issued SWENETR a separate licence.

An offline structural validator is implemented at `scripts/validate-iso4217-list-one.py` and is wired into CircleCI's verify job with the artifact SHA-256 and publication date pinned. It rejects malformed or unexpected XML structure, DTD/entity declarations, conflicting repeated currency definitions, conflicting numeric-code mappings, invalid precision syntax and an unexpected EGP definition. It reports 155 distinct ordinary-currency candidates for review from 178 distinct codes; this is not a production allowlist. The validator writes no database state.

### Revised gate state

- **Closed:** owner direction to include the source file; exact byte-preserving repository inclusion; checksum identity; offline parser/structural validator implementation; CircleCI wiring (execution result remains pending until exact-head status reports success).
- **Still open:** deterministic normalized import output and review classification; immutable release schema and append-only activation-event contract; complete schema/writer/reader dependency review; migration compatibility on populated historical databases; full tuple propagation; read-model/export/UI adoption; distinct-release replay/grouping tests; explicit owner approval of a concrete release ID and operational purpose.
- **Unchanged:** current product creation remains EGP-only; existing EGP/2 snapshots remain unchanged; 0183/0184 exponent snapshots remain in force; no historical backfill, registry seed, currency enablement, FX settlement, TAHAWY cash settlement, payout or money movement has occurred.

The next implementation must be additive and narrow. Do not change the existing order lifecycle, commission allocation, stock compare-and-swap, idempotency, ledger conservation, terminal-state guards or historical snapshots. A release merely being parsed or imported is never active; the active release must be selected by a separate owner-authorized, purpose-scoped event.
