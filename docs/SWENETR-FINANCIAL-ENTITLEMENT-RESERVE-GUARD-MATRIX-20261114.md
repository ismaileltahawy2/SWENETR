# Financial Entitlement and Reserve Ledger Guard Matrix

Date: 2026-11-14
Classification: migration/source audit; no operational changes.

## 1. Ledger families and source-of-truth relationships

| Ledger family | Source/identity | Current database controls | Remaining lineage gap |
|---|---|---|---|
| Commission allocation | One allocation per order; versioned rate/split | Immutable financial facts and identity; current admission trigger requires 250bp + 50/20/20/10 | No currency-definition release ID |
| Commission component accrual | Allocation + one of four component keys | Exact TAHAWY decimal text, snapshot match, unique component/idempotency, immutable/no-delete/no-replace | Currency code/rule match but no release ID; no source precision column in the accrual table |
| Commission reserves | Allocation + bucket + reason | Positive safe integer, identity/fact/status guards, no-replace | Code-level currency match, no release identity |
| Referral Tree rewards | Allocation + beneficiary | Currency/allocation match, attribution snapshot, immutable/no-delete/no-replace, payout gates | Source precision added in 0183, but no release ID |
| Transaction Referral rewards | Allocation + beneficiary merchant | Currency/allocation match, route evidence, immutable/no-delete/no-replace, payout gates | Current schema has no source precision/release ID on reward row |
| Association minor-unit rewards | Allocation/order/merchant/product | Exact identity, eligibility, pool caps/conservation, immutable/no-replace, payout gates | Source precision added in 0183, no release ID |
| Association TAHAWY rewards | Allocation/order/merchant/product | Exact TAHAWY string, eligibility, held/payout guards, immutable/no-replace | Source precision added in 0183, no release ID |
| Budget Surplus minor-unit | Allocation + bucket | Allocation currency check, safe integer, reason/bucket and pool conservation, immutable/no-replace | Currency code only; precision/release not explicit on row |
| Budget Surplus TAHAWY | Allocation + component + reason | Exact digit string, allocation currency match, immutable/no-delete/no-replace | No source precision/release ID on row |
| TAHAWY aggregation book | Exact source entitlement + account + claim/reversal | Owner/source/amount checks, exact paired Association and Referral Tree source checks, no-replace, reversal controls | Claim has source code + precision after 0183 but no release ID; historical rows can remain unknown |
| Referral reserve reclassification | Settlement + reserve + destination | Preparing/committed state, source held reserve, component caps, destination identity, immutable/no-delete, exact readback | Currency code only, no release ID in settlement/reclassification |
| FX conversion evidence | Order/reporting reference | Reporting-only writer; settlement insert blocked; immutable | Must not be treated as transfer or used to infer missing release lineage |

## 2. Significant migration chronology

- 0064 creates Referral Tree and Transaction Referral reward ledgers, fixed split snapshots and currency equality to allocation.
- 0066 explicitly keeps referral payouts disabled.
- 0068 creates exact-string TAHAWY component accruals and separate TAHAWY Budget Surplus.
- 0069/0071 create Association and Referral Tree TAHAWY entitlements.
- 0079 requires compensation before reversing selected TAHAWY source entitlements.
- 0122/0123 add referral reserve reclassification and net-pool conservation; this is a distinct second-stage writer after fulfillment.
- 0130 requires exact reclassification for referral reward updates.
- 0164/0165 protect append-only ledgers against SQLite REPLACE as well as UPDATE/DELETE.
- 0171 enforces current 250bp and 50/20/20/10 policy for new allocations without rewriting historical allocations.
- 0181/0182 bind TAHAWY claims to exact paired Association and Referral Tree source rows.
- 0183 snapshots source minor digits on Association/Referral Tree reward rows and makes them immutable; pre-existing rows remain NULL and cannot be claimed without reviewed historical evidence.

## 3. Writer/readback evidence

The referral settlement writer constructs stable IDs, source-derived beneficiary/route evidence, reward and surplus destinations, reclassification rows, and actor audit evidence. It uses a bounded atomic D1 batch and exact readback across settlement header, rewards, path contributions, horizontal entitlements, route roles, surplus, audit, reserve and conservation totals. The settlement is separate from fulfillment and does not release or pay funds.

The current writer's source query reads order currency and minor digits. It persists digits on Referral Tree reward rows; Transaction Referral reward rows and the settlement/reclassification headers do not persist the full source context. This is consistent with the wider release-ID gap: source currency + exponent are not a substitute for an immutable definition release.

Commission allocation and four component accruals are created in the fulfillment batch; Referral Tree and Transaction Referral reserve distribution is a separate settlement batch. Association rewards and TAHAWY projections have their own eligibility and conservation guards. A claim only reserves/records an entitlement and does not enable issuance or live-currency settlement.

## 4. Critical invariants to preserve

1. Historical allocations retain their original rule version; new allocations use current policy admission.
2. Fulfillment and referral settlement remain separate atomic boundaries; a settlement retry must not recreate a committed result.
3. Held reserve conservation must equal all reclassifications and unconsumed reserve.
4. TAHAWY values remain exact integer strings; never use SQLite REAL/JS Number for TAHAWY sums.
5. No payout, release, issuance or live-currency conversion may be inferred from an entitlement or claim.
6. Append-only protections include no-replace controls; do not rely on UPDATE/DELETE triggers alone.
7. Association TAHAWY claim reserves the paired minor-unit projection; reversal requires paired reviewed controls.
8. Legacy rows with NULL/missing source precision or release identity remain explicitly unknown; never backfill from current registry without source-time evidence.
9. Owner authorization, beneficiary ownership, accounting context validation and aggregate conservation are separate gates.

## 5. Next implementation sequence

A future schema/runtime change must be planned as a coordinated migration:
- immutable currency-definition release registry and provenance artifact;
- root product/order release snapshot;
- allocation/reserve/reward/surplus/reclassification/claim/reversal lineage propagation;
- exact writer readback and database equality guards;
- dashboard/export/report grouping by full release tuple;
- reviewed legacy evidence bridge, otherwise explicit `legacy_unknown`;
- tests for same code+precision across different releases, missing legacy evidence, retry ambiguity, no-replace, conservation and exact TAHAWY strings.

Do not patch individual reward tables first: doing so creates partially upgraded ledger families and inconsistent read models.

## 6. Verification boundary

Inspected migrations 0064, 0066, 0068, 0069, 0071, 0122, 0164, 0165, 0171, 0181, 0182, 0183 and `src/lib/commerce/referral-settlement-writer.ts`.
Static inspection only. No tests run; no runtime/schema/migration/ledger changes; production D1 applied state unknown.
