> **Authority and status correction — 2026-12-03:** This document is subordinate to [SWENETR-CANONICAL-POLICY-BASELINE-20261127.md](./SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) and [SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md](./SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md). Cumulative historical design record; use the canonical baseline for all new policy and writes. Preserve historical versions only for replay. Any older 1% rate, buyer-pays-full rule, integer-minor 13/12 payer rule, 4:2:1 weighting, cross-mechanism transfer, old destination semantics, NULL-only gate wording, or stale CI/branch status is historical evidence only and must not govern current writes. Current source integration is PR #218; source presence and hosted CI do not prove hosted D1, Termux, production, settlement or payout acceptance. No financial activation or deployment is authorized.

> **Owner-confirmed payer policy — 2026-11-28:** The owner selected the shared-payer option: the ordinary-sale commission remains 2.50% of gross sale value, with 1.25% borne by the buyer and 1.25% borne by the seller. This confirms the v5 shared-payer contract already represented by the current branch's pricing, activation and TAHAWY snapshot paths. The payer split is independent of destination allocation (50% project / 10% Association / 20% vertical referrals / 20% horizontal merchant referrals). The immutable TAHAWY payer snapshot is authoritative for new shared-payer orders: each payer receives gross minor units × 1,250,000 TAHAWY. Existing whole-minor v5 payer/payable/net columns are compatibility projections for schema and historical validation; when the exact TAHAWY snapshot is present, order responses suppress those whole-minor payer fields and return exact TAHAWY payables/net. Do not use the rounded projection as a payer liability or entitlement input. Historical orders without the exact TAHAWY snapshot retain their recorded versioned semantics. Historical v4 buyer-paid-full-2.50% snapshots remain immutable and continue to validate under their original version. This confirmation does not authorize collection, settlement, payout, reserve release, migration against production, deployment or public release.

> **Owner-approved gate amendment — 2026-11-28:** The commission gate is default-OFF. Ordinary orders may be created and accepted with immutable commercial snapshots only, but cannot be fulfilled while OFF. After the protected gate opens, the same accepted order is activated in place from its stored commercial snapshot with complete v5 and exact TAHAWY payer snapshots; no replacement order is created. Activation is one-way, compare-and-set and append-audited. Gate ON is not authorization to collect, pay out, settle, release reserves, or promote pending-vault entries. See [COMMISSION-LAUNCH-GATE.md](./COMMISSION-LAUNCH-GATE.md).

> **V3 compatibility boundary — 2026-11-28:** Any older V3 rule or implementation note below that transfers a missing horizontal pool into the vertical mechanism, or vice versa, describes historical compatibility only. New V4 settlement uses separate vertical and horizontal pools; verified absence in either mechanism sends only that mechanism's amount to Budget Surplus. No new V4 order may invoke the V3 cross-mechanism transfer.

> **Current owner clarification — 2026-11-28:** The earlier V3 implementation note below that assigned an indivisible TAHAWY unit to the customer side is historical and superseded. For every equal-share allocation, including the vertical split between merchant-side and customer-side trees, each side receives the floor share and the complete indivisible remainder is recorded separately in Budget Surplus with reason `fractional_remainder`. This rule applies identically to currency-minor and TAHAWY unit domains. Historical persisted snapshots remain immutable; new policy writes must use the corrected arithmetic.


# SWENETR Commission Policy — Owner Approved

## Owner clarification — independent 40% referral allocation (2026-11-28)

The total referral allocation is **40% of the total commission amount**, split into two independent components:

- **20% horizontal transaction referral:** payable only to verified eligible prior/referring merchants on the transaction route. If no eligible horizontal referrer exists, the entire horizontal 20% goes to Budget Surplus. It is never transferred to the vertical component.
- **20% vertical registration referral:** allocated across the seller-side and buyer-side vertical ancestry paths. When both sides have eligible verified paths, each receives 10% of the total commission. When only one side has an eligible verified path, that side receives the full 20%. When neither side has an eligible path, the full vertical 20% goes to Budget Surplus. It is never transferred to the horizontal component.
- When both referral types exist, each component is allocated independently to its own verified beneficiaries. If one component has no eligible beneficiary, only that component goes to Budget Surplus; the other component remains unaffected.
- The seller and buyer who actually execute the transaction are principals, not commission beneficiaries. Neither may receive any horizontal, vertical, or Association commission reward, even if either account otherwise qualifies as a merchant or Association member.
- An unverified path is not treated as confirmed absence: retain the affected allocation in its protected held/review state until authoritative evidence resolves it.
- The referral allocation therefore totals 40% of commission, not 40% of gross sale value. With the 2.5% gross-sale commission, the horizontal and vertical components each equal 0.5% of gross sale value when fully allocated; each vertical side's initial 10% share equals 0.25% of gross sale value.

This clarification confirms the independent horizontal/vertical design and supersedes any wording that combines the two into one reallocatable referral pool. It does not alter the separate 50% project and 10% Association components, the 2.5% gross-sale commission rate, or the immutable historical-snapshot rule.

## Owner clarification — equal minor-unit shares and owner-controlled Budget Surplus (2026-11-25)

For every equal-share allocation of an integer minor-unit pool, divide by the count of distinct, verified eligible beneficiaries using floor division. Every eligible beneficiary receives the same whole-minor-unit amount. No remainder unit may be assigned to a selected beneficiary, the first/sorted beneficiary, an executor, or any arbitrary priority recipient.

The complete remainder is recorded immediately as a separate Budget Surplus line, with its own source component, transaction currency and precision, amount, `fractional_remainder` reason, policy/calculation version, order and source-allocation reference, evidence reference, idempotency key, and reconciliation linkage. Do not combine it with the project's 50% share, another destination component, a user wallet, or TAHAWY. Apply this rule consistently to Association equal shares, horizontal merchant equal shares, and the equal split between the two vertical sides. The vertical ancestry distribution within each side remains weighted by the approved root-to-leaf 1:2:4:8... rule; it is not converted into an equal-share distribution.

Budget Surplus and its detailed balances/entries are exclusively under the project owner/developer's control through the private owner interface. Enforce owner authorization server-side for every read, export, adjustment, and any future disposition; ordinary administrators, merchants, customers, beneficiaries, and AI agents receive no access. Preserve append-only audit evidence and never let an owner control bypass ledger conservation or immutable history.

**Implementation boundary:** migration 0281 currently persists append-only pending destination lines and pending Budget Surplus entitlement entries. These are not collected cash, spendable funds, or proof of an operational owner-only cash ledger. The owner-only read/control surface and atomic successor cash-ledger posting/reconciliation path remain incomplete. Keep promotion, payout, spending, reserve release, production writes, and deployment disabled until those paths and their authorization, replay, concurrency, reversal, and reconciliation tests are implemented and accepted.


## Current owner amendment — payer split and destination allocation (2026-11-24)

The ordinary-sale rate remains 250 basis points of gross sale value. For new v5 orders, payer responsibility is split equally: buyer 125bp and seller 125bp. Merchant gross remains unchanged; buyer payable snapshot is gross plus buyer share, and seller net is gross minus seller share. Neither party bears the other's share. Historical v4 buyer-paid-full-fee snapshots remain immutable.

The commission launch gate is a ledger-posting control, not a commerce-availability control. Orders may be created, accepted and fulfilled while the gate is closed. New orders still preserve the full v5 snapshot. Fulfillment while closed stores the entitlement in a pending commission vault; reopening permits exactly-once promotion. This does not authorize collection, payout, settlement, reserve release or public launch. See COMMISSION-PENDING-VAULT-DESIGN-20261124.md.

**Destination allocation is now owner-approved and fully reconciled on 2026-11-24:** 50% project / 10% Association / 20% horizontal merchant-only / 20% vertical across both transaction sides. The two-sided vertical pool is split 10% per side, with an absent side's share reallocated to the other eligible tree; if neither side has a tree, the entire vertical pool goes immediately to Budget Surplus. Any other allocation amount without an eligible beneficiary also goes immediately to Budget Surplus. See the detailed owner-approved rule below. The payer split remains independent. Historical allocation snapshots remain immutable; implementation and versioned migration acceptance are still outstanding.

## Owner-approved destination allocation — 2026-11-24 (supersedes conflicting drafts)

The owner has explicitly resolved the full destination allocation of the 2.50% gross-sale commission. Percentages below are percentages of the **total commission amount**, not of gross sale value:

| Destination | Share of total commission |
|---|---:|
| SWENETR project | 50% |
| Merchant Association | 10% |
| Horizontal transaction referral — merchants only | 20% |
| Vertical registration/referral trees of the two transaction sides | 20% |
| **Total** | **100%** |

The resulting amounts relative to gross sale value are respectively 1.25%, 0.25%, 0.50%, and 0.50% when the total commission rate is 2.50%.

### Horizontal merchant referral
- The horizontal 20% pool is exclusively for eligible merchants participating as prior/referring merchants in the transaction route.
- The merchant executing the transaction is excluded and receives no share from this pool.
- Preserve the existing eligibility, distinct-merchant deduplication, route evidence, stockout/restock entitlement limits, and equal division among eligible entitled merchants.
- For every equal-share distribution in minor currency units, each eligible recipient receives the same whole-minor-unit amount (`floor(pool / recipientCount)`). Never distribute the indivisible remainder to selected recipients. Record the entire remainder as its own Budget Surplus line with `fractional_remainder`, preserving source component, transaction currency, policy version and idempotency key.
- Apply the same equal-share remainder rule to Association and horizontal merchant referrals. For the vertical pool, apply it to the equal split between the two transaction sides; the separate 1:2:4:8... ancestry weighting remains weighted, not equal-share allocation.
- Budget Surplus remains a separate owner-only ledger under the project owner's oversight. Pending entitlement records are not cash, not spendable, and do not authorize payout or transfer.

### Vertical referral — two-sided allocation
- The vertical 20% pool is initially divided equally between the two transaction sides: 10% of the total commission pool per side.
- The executing account on either side is excluded. Distribution starts at the first eligible verified vertical referrer above/after that executor in that side's actual ancestry chain.
- Within each eligible tree, apply the previously approved geometric root-to-leaf weights 1:2:4:8:...; the closer/lower referrer receives twice the immediately higher ancestor's weight. Normalize over the actual eligible ancestry chain and use deterministic integer-minor-unit remainder allocation.
- If one side has no eligible vertical tree, reallocate that side's entire 10% share to the other side's eligible vertical tree, so that tree receives the full 20% vertical pool.
- If neither side has an eligible vertical tree, transfer the entire vertical 20% pool immediately to Budget Surplus.
- Any residual amount for which no eligible beneficiary exists is transferred immediately to Budget Surplus; never pay an executor or unrelated/ineligible account.

### Association and Budget Surplus
- The Association receives 10% of the total commission pool, distributed under the existing exact verified product-identity/specification and merchant-eligibility rules. If no eligible Association beneficiary exists, transfer that amount immediately to Budget Surplus.
- General rule: **any commission amount with no eligible entitled beneficiary is transferred immediately to the separate SWENETR Budget Surplus ledger.** Do not leave it pending for a hypothetical claimant, redirect it to an ineligible recipient, or classify it as an ordinary operating budget.
- Record each transfer atomically and idempotently with source allocation, amount, transaction currency, reason code, evidence/reference and policy version. Keep Budget Surplus separate from TAHAWY and user wallets.

### Preservation and implementation boundary
- This owner decision governs new policy versions only. Existing order, allocation, ancestry, reserve, and settlement snapshots remain immutable; do not rewrite or retrospectively redistribute historical rows without a separate explicit restatement instruction.
- The payer split (new v5 buyer 1.25% / seller 1.25%) is independent of this destination allocation.
- This approval resolves the destination percentages and beneficiary routing rules. It does not claim that code, migrations, UI, tests, or CI already comply. Keep payout/promotion disabled until the versioned implementation, migration compatibility, conservation, idempotency, and recovery tests pass.

Effective: 2026-10-26

This is a fixed financial policy. No code, agent, migration, test, or automated process may change the split without the owner's personal and direct authorization.

> **Policy precedence (2026-10-27):** The final “Owner decision clarification — 2026-10-27: denomination, threshold choice, and no trading” section controls over all conflicting earlier wallet/denomination wording. Earlier 100,000,000-TAHAWY-per-SWENETR statements are retained as history only, not active rules.



## Current total commission rate — owner-approved supersession

The active total commission rate is **2.5% of gross sale value**, replacing the former 1% rate. The current owner-approved destination split is 50% project / 10% Association / 20% horizontal merchant-only referral / 20% two-sided vertical referral. The numeric percentages map to the existing component columns (project 50 / tree 20 / transaction 20 / Association 10), but new allocations require a distinct destination-policy version because the vertical pool now has two separately evidenced 10% role paths, horizontal and vertical are independent, and all unclaimable amounts go to Budget Surplus. Historical V3 policy and settlement facts remain immutable. The former 1% rate is historical only and must not be used for new policy, UI copy, calculations, or future qualifying transactions.

This is a launch-time policy setting, not a current collection event. No qualifying sales or completed transactions have occurred, no commission has been collected, and no historical restatement/correction entry is due. Do not add commission to merchant-listed prices, charge a buyer, create reserves/receivables, or move money before explicit launch. At launch, apply 2.5% to qualifying transactions under the already-approved architecture and split; do not redesign or mutate unrelated workflows.

Historical V3 destination-policy snapshots and ledger facts remain immutable. New allocations must use a distinct owner-approved destination-policy version implementing the 50/10/20/20 semantics above, even where the underlying numeric component columns remain 50/20/20/10; do not mutate historical rows. Migration 0280 and gate-closed fulfillment now snapshot the approved destination version and conserved plan/evidence digests in the pending vault. The implementation remains fail-closed until V4 enrollment/settlement writers, posted allocation snapshots, atomic Budget Surplus routing, promotion and tests are verified.

## Historical split of total commission — superseded for new allocations
The following 50/20/20/10 schedule is retained only as historical policy for already-created immutable snapshots. It is superseded for new allocations by the 2026-11-24 owner-approved 50/10/20/20 schedule recorded at the top of this document.

The two referral mechanisms are separate components and ledgers. They must not be combined into a discretionary 40% pool or paid twice.

## Referral tree
For each qualifying transaction, referral-code attribution must be verified. In the verified ancestry chain, each lower level receives twice the immediately higher level's entitlement (root-to-leaf relative weights 1 : 2 : 4 : 8 …). The newer/lower referrer receives twice the next higher participant's share. Normalize these rational weights to integer weights for deterministic largest-remainder allocation. Store the ancestry snapshot and each participant's individual amount, depth, evidence, state and rule version. Prevent cycles, self-referrals, duplicate ancestry and duplicate payouts. The merchant-side and customer-side vertical trees each begin with 10% of total commission; if one tree is authoritatively absent, the other receives the full 20% vertical pool. If both are absent, the full vertical pool goes to Budget Surplus. If either side is unverified, hold the whole vertical pool. The two vertical trees use root-to-leaf 1:2:4:8... weights and exclude both transaction principals. Ambiguous attribution is reserved for review; only confirmed unearned amounts go to the separate Budget Surplus ledger.

## Transaction referral
The horizontal merchant-only transaction-referral component is 20% of total commission, divided equally among verified distinct prior merchants on the qualifying completed stockout/reroute route. Exclude both transaction principals; the executing merchant never receives a horizontal share. Deduplicate merchants and exclude self-purchases, duplicate claims, cancelled/returned/reversed orders and fraud. Record indivisible remainders explicitly; never change the project's 50%.

## Association
The Association component is 10% of total commission, divided equally among distinct eligible merchants matching the verified product identity/description. Exclude the seller and duplicate listings for the same merchant. Ambiguous matches remain in review reserve. A confirmed absence of eligible merchants routes the unearned amount to Budget Surplus. Record indivisible minor-unit remainders explicitly.

## TAHAWY precision and account wallets — owner-approved 2026-10-26

### Unit model
- TAHAWY (طحاوي) is an integer precision/accounting unit representing fractional entitlements. The owner-described scale is **100,000,000 TAHAWY per smallest unit of the relevant live currency**, retaining source currency context. This is not an FX rate.
- TAHAWY amounts must be stored with explicit source currency and denomination context. Never add unlike currency contexts together or apply an FX rate to TAHAWY as though it were a standalone fiat currency.
- SWENETR is a future digital-currency/mining concept. Its canonical denomination and mapping from TAHAWY are **unresolved**; the earlier statement that 100,000,000 TAHAWY equals one SWENETR unit is superseded and historical only.
- No issuance, mining, conversion, redemption, or live-currency settlement is enabled. A future choice at 100 SWENETR units may be considered only after denomination reconciliation and separate legal, accounting, security, and owner-approval gates. Buying, selling, and market trading SWENETR remain prohibited.

### Independent per-account wallet
- Every account has its own isolated wallet and immutable ledger. Wallet ownership is enforced server-side from the authenticated account; clients cannot submit another account's ID to read, credit, debit, or convert its balance.
- Keep TAHAWY precision balances and SWENETR-denominated balances distinguishable in storage and UI. Every ledger entry carries account ID, denomination/unit, earning currency context where relevant, source transaction, rule/calculation version, idempotency key, status, timestamp, and audit evidence.
- **Superseded historical draft, not executable:** the earlier proposal to move one SWENETR unit per 100,000,000 TAHAWY is not an approved denomination or conversion rule. Preserve source accruals unchanged; do not credit SWENETR or create a live entitlement from this ratio.
- The conversion is an internal denomination conversion only. It does not mean that SWENETR equals one EGP, USD, or any other national-currency unit.

### Account-holder choice for SWENETR
For a SWENETR balance, the account holder may choose:
1. Keep it as SWENETR in the independent wallet.
2. Request conversion to their configured home/local currency.
3. Request conversion to the currency of a specific qualifying transaction.

- No choice is made automatically on the user's behalf. A conversion request is an explicit, authenticated, reviewable action; show the quoted amount, source and target currencies, rate source/version/time, fees if any, expiry, and resulting amount before confirmation.
- SWENETR has no live-currency exchange/redemption route. Only TAHAWY may be converted directly to the account holder's local currency under an approved, confirmed quote. Never assume a 1:1 rate or invent a rate. If rate, eligibility, legal status, or settlement destination is missing or ambiguous, fail closed and keep the balance unchanged.
- Execute conversion with an atomic double-entry/compensating-ledger workflow, idempotency key, immutable quote/consent snapshot, concurrency-safe balance reservation, and audit/reconciliation. A failed/expired conversion releases any reservation without losing value.
- Keep wallet balances and entries private to their owner; administrative or AI-agent access must be role-limited and audited. Budget Surplus remains a separate owner-only ledger and must not be mixed into user wallets.

### Required implementation order and tests
1. Audit the existing TAHAWY helper, all TAHAWY columns, migrations, commission allocation/reward ledgers, currency metadata and any existing wallet schema before changing the schema.
2. Specify and implement typed denominations (TAHAWY, SWENETR, and supported transaction currencies) and authoritative currency minor-unit metadata without assuming every currency has the same decimal scale.
3. Add additive migrations for isolated per-account wallet accounts/ledger entries only after verifying actual schema and migration numbering. Enforce ownership, append-only facts, nonnegative/reserved balance invariants where applicable, uniqueness/idempotency, and denomination consistency at the database boundary.
4. Keep all TAHAWY-to-SWENETR conversion disabled until the canonical SWENETR denomination is explicitly reconciled, versioned, and approved; do not compute operational blocks or thresholds from the historical 100,000,000 ratio.
5. Keep the API fail-closed. Any future TAHAWY routing choice or live-currency settlement requires a separate approved design; the owner’s possible choice at 100 SWENETR units is not currently operationally calculable.
6. After approval, test the approved denomination and threshold, account isolation, remainders, duplicate retries, concurrent requests, failed rollback, reversals, and owner/non-owner access.


## Budget Surplus privacy and access control
- Every confirmed unearned TAHAWY/minor-unit amount is routed directly to the separate Budget Surplus ledger with a distinct, auditable reason and idempotency key.
- Budget Surplus is not a normal operating budget, merchant balance, referral pool, or Association pool. It must never be silently reassigned to another component.
- The surplus ledger and its balances/details are visible only to the project owner through the private developer interface. Merchants, customers, referral participants, Association participants, ordinary administrators, and AI agents must not be able to read it.
- Enforce this restriction server-side on every read and export; hiding a UI element is not authorization. Deny access by default and test unauthorized roles and direct API calls.
- Review-pending or ambiguous entitlements remain in a protected review reserve until evidence resolves them; they must not be booked as confirmed surplus prematurely.

## Accounting invariants
1. New destination targets are 50% project / 10% Association / 20% horizontal merchant-only / 20% two-sided vertical; the legacy field mapping remains 50/20/20/10 but must use a new destination-policy version and the approved V4 independent-pool semantics.
2. Each sale has one idempotent allocation snapshot.
3. All individual payments, reserves, and approved surplus/remainder entries reconcile exactly to the total commission.
4. Funds cannot move between components.
5. Uncertain entitlement stays protected in review reserve; confirmed non-entitlement goes to Budget Surplus.
6. Retries, returns, reversals and repeated fulfillment cannot duplicate or erase entitlements.
7. Do not enable real-money payouts until migrations, authorization, legal/policy review, and reconciliation tests pass.

## Mandatory acceptance tests
- A 1,000 EGP qualifying sale with 25 EGP commission at the 2.5% gross-sale rate allocates 12.50 EGP project, 2.50 EGP Association, 5 EGP horizontal merchant referral, and 5 EGP vertical referral (2.50 EGP per transaction side before eligibility fallback). Any indivisible equal-split remainder or amount without an eligible beneficiary goes to Budget Surplus. This is a post-launch acceptance example, not a current transaction or charge.
- Multi-level tree tests verify root-to-leaf weights 1:2:4… (each lower level receives twice the immediately higher level) and exact conservation of the 20% component.
- Transaction-referral tests prove equal distribution among eligible distinct merchants.
- Association tests prove equal distribution among merchants sharing verified product identity for any merchant count.
- Missing/unverified codes, ambiguous attribution, confirmed no-entitlement, odd minor units, duplicate listings and idempotent retries are covered.
- TAHAWY accumulation tests prove that many fractional accruals settle without losing or creating value.
- Budget Surplus tests prove direct routing of confirmed unearned amounts, immutable audit reasons, idempotency, and owner-only access through the developer interface, including rejection of direct API access by every other role.

## Implementation status — 2026-10-26 (do not interpret as completed payouts)

Implemented in source:
- Pure fixed-split helper calculateFixedCommissionComponents for 50/20/20/10 with deterministic largest-remainder conservation and tests.
- Exact TAHAWY arithmetic helper using bigint, with fraction-preserving settlement helper and arithmetic tests.
- Additive migrations 0064–0071 for v2 component snapshots, referral-tree and transaction-referral reward ledgers, generated referral codes, ancestry edges, version-aware database split validation, per-component caps, fail-closed payout-state guards, customer identity linkage and TAHAWY reward columns.
- Budget Surplus owner-only server endpoint and private developer ledger screen; owner identity is configured separately and access fails closed if unset.
- Exact TAHAWY component accruals and Association reward ledger exist, but all real payouts remain held pending reconciliation.

Not yet complete:
- The current v2 component snapshots are not the same as a complete end-to-end verified referral payout workflow.
- The order's referral_code alone is not proof of registration ancestry or a merchant-to-merchant reroute. Never infer one mechanism from the other.
- Referral-tree ancestry verification, reroute evidence, component-by-component dispositions, full TAHAWY accrual/settlement and reconciliation are not yet wired end-to-end.
- The private surplus screen reads the existing minor-unit surplus ledger and available TAHAWY surplus entries; it is not yet a complete reconciliation ledger for every unearned component.
- No commission payout may be enabled until these gaps have implementation tests and reconciliation proof.

Last recorded CircleCI verification before the stock-out eligibility work was successful at commit e3aded50cde48f55724c343046215f9d080d6b8a. That verifies configured CI checks at that commit, not unfinished end-to-end financial workflow.

## Stock-out transaction referral and strict merchant eligibility — owner-approved 2026-10-26

### Stock-out reroute flow
- A product becomes eligible for stock-out referral only when available stock is zero, product identity is verified, and the exact product has at least three confirmed, fulfilled sales.
- The referral target is either a trusted merchant selected by the original merchant before stock-out, or a merchant recommended by SWENETR. Once stock-out routing starts, the original merchant cannot cancel the referral or change its route.
- A product may enter the stock-out referral flow at most three times. Count these events durably per source product, with an idempotency key so retries do not consume extra attempts.
- Every referral attempt must notify the original merchant that inventory is depleted and must be replenished. Store notification outcome/time for audit.
- After the third distinct referral event, hide/remove the product from the original merchant's active display/listing and notify the merchant. Preserve the product, order and referral records for audit; do not hard-delete evidence.
- Failed requests, duplicate retries, and technical retries must not increment the three-event limit. The precise counting event must be persisted transactionally with the referral route.

### Exact match requirement for transaction referral and Association
- Neither transaction referral nor Association may apply unless the source and candidate merchant product records match exactly on verified product identity and all required specifications.
- Differences in manufacturing year, color, model/variant, capacity, condition, region/version, other relevant general specifications, listed price, or currency disqualify the candidate. Missing or unverified fields are not a match.
- Use conservative exact comparison. Do not use fuzzy title similarity, category-only matches, approximate prices, or AI guesses to grant entitlement.
- The candidate merchant must have at least three confirmed, fulfilled sales of the exact same product at the same listed price/specification before it can receive transaction-referral or Association rewards. Canceled, returned, reversed, fraudulent, duplicate, or merely placed orders do not count.
- The original seller is excluded from receiving its own transaction-referral or Association reward. Association distribution is equal among the remaining distinct eligible merchants with exact verified match.
- Preserve an immutable snapshot of source/candidate canonical identity, manufacturing year, specification values, listed price and currency, qualifying fulfilled-sale count, and verification evidence at eligibility decision time.

### Implementation and test boundary
- `src/lib/commerce/stockout-referral-eligibility.ts` currently provides pure, testable guards for the three-sale threshold, zero-stock limit, max three referrals, owner route lock, exact specification/year/price/currency match, and Association eligibility.
- `tests/stockout-referral-eligibility.test.ts` covers these pure rules.
- These guards are not yet the complete production event workflow. Do not claim the route lock, notifications, listing removal, persisted attempt counter, or three-sale history are end-to-end enforced until server operations, transactional schema constraints, and D1 integration tests are implemented.
- No reward payout may rely solely on these helpers; the final server/database write boundary must revalidate all eligibility facts and preserve idempotency.


## Owner-approved independent wallet addition — 2026-10-26

The TAHAWY/SWENETR wallet model above is an approved core requirement. It supersedes the prior assumption that 100,000,000 TAHAWY settles directly to one smallest unit of the underlying currency. The implementation remains pending schema/code audit and integration verification; this policy text does not claim wallets or conversions are live.


## Corrected owner decision — 2026-10-26: TAHAWY conversion choices

- **Superseded historical draft:** the prior fixed-ratio two-path rule is not executable. The live-currency route and future SWENETR accumulation route remain separate, disabled paths pending denomination reconciliation and the required approvals.
- Once units have become SWENETR, **SWENETR is non-convertible**: never convert SWENETR to any fiat/national/transaction currency, and never convert SWENETR back to TAHAWY. No reverse or cross-denomination conversion exists.
- The account holder may keep SWENETR in the independent wallet indefinitely. If the account holder selects the local-currency path, the conversion consumes eligible TAHAWY directly; it does not pass through SWENETR.
- No default auto-conversion; the choice is explicit and authenticated. Local-currency conversion fails closed when a valid, approved rate or lawful settlement rule is missing. This decision supersedes all earlier wording that offered conversion of SWENETR to local or transaction currency.



## Corrected owner decision — 2026-10-26: TAHAWY conversion choices

- **Superseded historical draft:** do not infer the SWENETR denomination from TAHAWY precision. Any future live-currency route requires an independently approved, lawful settlement workflow; neither path is enabled by this documentation.
- SWENETR is an aggregation/denomination of TAHAWY, **not a live currency**. No exchange or conversion is permitted between SWENETR and any live currency in either direction: SWENETR -> live currency and live currency -> SWENETR are both forbidden.
- The local-currency path consumes TAHAWY directly and never passes through SWENETR. The SWENETR path retains the aggregate in the account's independent wallet.
- No default auto-conversion; the choice is explicit and authenticated. Local-currency conversion fails closed when a valid, approved rate or lawful settlement rule is missing. This decision supersedes all earlier wording that offered conversion of SWENETR to local or transaction currency.



## Owner decision: future SWENETR mining model — 2026-10-26

SWENETR is planned as a future digital currency to be mined/issued using eligible TAHAWY units earned from completed transactions, sales commissions, and qualifying project referrals. This is a future product direction, **not an active currency, mining process, or redemption promise**.

- Keep TAHAWY as the precise accounting unit for tracking eligible entitlements from completed transactions, sales commissions, and referral systems. Eligibility and reversals must be evidenced and idempotent.
- Planned conversion for future mining: each complete 100,000,000 eligible TAHAWY units may account for one SWENETR mining unit, preserving any remainder. The rule must not be interpreted as a fiat exchange rate.
- Each account's TAHAWY and future SWENETR balances must be isolated in its own wallet and auditable ledger.
- Buying or selling SWENETR is prohibited. The later owner decision permits only a conditional future route for an accumulated 100-unit threshold to a live-currency wallet after legal/accounting/security approval; this is not a market or an enabled payout feature.
- **Mining/issuance is deferred** until a legally suitable structure and method are identified and reviewed. Until then, do not enable mining, minting, trading, transfers, fiat conversion, or represent SWENETR as available/live. Preserve the architecture seams and records needed for later implementation without activating issuance.
- Before activation, require legal/regulatory review in relevant jurisdictions, accounting and tax treatment, security/threat review, governance of supply/issuance, clear user disclosures and consent, and an explicit owner approval/release gate.



## Owner decision: deferred SWENETR mining and separate surplus valuation record — 2026-10-26

- SWENETR is a planned digital currency/mining system, not a live currency today. Mining/issuance is deferred until a legally suitable method and structure are identified and reviewed.
- **Superseded historical draft:** eligible TAHAWY may eventually be routed to separate live-currency or SWENETR paths, but the earlier 100,000,000-TAHAWY-per-SWENETR ratio is not canonical and must not be used. Both paths remain disabled pending reconciliation and approvals.
- Buying or selling SWENETR is prohibited. A future conditional threshold route to a live-currency wallet is allowed only as defined in the latest owner decision below. SWENETR is not equal to any live currency or its smallest unit.
- Superseded by the later owner decision: aggregation records belong in a dedicated aggregation financial book, not Budget Surplus. Do not treat any associated source-currency amount as customer cash, market value, collateral, backing, or reserve without a separately approved legal/accounting design.
- The method for calculating that line from total aggregation amounts must be formally specified, versioned and audited before implementation. Do not infer a value, invent an FX price, or use the line to imply a SWENETR market price. Budget Surplus remains distinct from ordinary operating budget and all customer wallets.
- Keep issuance inactive until legal/regulatory, accounting/tax, security, supply governance, user disclosure and explicit owner approval gates pass.


## Owner decision: separate financial book for TAHAWY aggregated toward future SWENETR — 2026-10-26

This decision adds a dedicated financial book and **supersedes any earlier direction to put the aggregation valuation line in Budget Surplus**.

- Maintain a separate, auditable aggregation book for TAHAWY units explicitly selected for the future SWENETR path. Each entry records the exact TAHAWY quantity, originating entitlement/event IDs, account/ledger references as authorized, transaction status, timestamps, idempotency key, and reversal linkage.
- Record the **original amount and original currency** from which the TAHAWY aggregation arose, including ISO currency code and source transaction/reference. Where a currency conversion formed part of the source transaction, retain the approved FX quote/rate identifier, version, timestamp, source, and applicable minor-unit metadata; do not reconstruct or guess historical values.
- Keep these fields distinct: (1) TAHAWY quantity aggregated, (2) original-currency amount and currency code, and (3) any future SWENETR unit amount calculated only under a future explicitly reconciled, versioned denomination rule. The old 100,000,000-TAHAWY ratio is superseded and must not be used as a valuation promise.
- This aggregation book is fully separate from Budget Surplus, normal operating budget, customer wallet balances, merchant balances, registration-referral ledger, transaction-reroute referral ledger, and Merchant Association ledger. Never post the same amount to multiple ledgers as though each were a separate asset or liability.
- Do not label the original-currency amount as current market value, cash held, collateral, backing, reserve, or a redemption promise unless a separately approved legal/accounting policy and evidence support that exact claim.
- SWENETR mining/issuance remains inactive pending lawful structure, qualified legal/accounting/tax review, security/reconciliation controls, disclosures, and explicit owner approval. Buying or selling SWENETR is prohibited; the conditional threshold route to a live-currency wallet is governed exclusively by the latest owner decision below. Do not allow post-issuance SWENETR-to-TAHAWY conversion.
- Implementation status: documentation requirement only until the ledger schema, server authorization, migration, reconciliation, and tests are inspected and verified. Do not mark this feature implemented based on documentation alone.


## Owner decision: SWENETR accumulation threshold and no-buy/no-sell rule — 2026-10-26

- **Superseded threshold arithmetic:** the owner permits considering a future choice at **100 SWENETR units**, but the earlier mapping to 10,000,000,000 TAHAWY is not valid because the SWENETR denomination remains unresolved. No threshold can be operationally evaluated until that denomination is explicitly reconciled and versioned. Any future live-currency route remains gated and disabled.
- The account holder must be offered a choice at the threshold: retain/continue the future SWENETR-path accumulation, or request the approved live-currency-wallet route. Do not automatically select or execute either route.
- **Buying and selling SWENETR are prohibited.** No order book, market trading, third-party purchase/sale, or purchase of SWENETR with live currency is permitted. The permitted future threshold route is not a general buy/sell market.
- Until legal/regulatory, accounting/tax, security, trusted-rate, authorization, atomic-ledger, idempotency, reversal and reconciliation gates plus explicit owner approval pass, keep SWENETR issuance/mining and all real-money settlement disabled. Do not imply that SWENETR is currently issued or has a market value.
- Keep completed live-currency amounts in the ordinary live-currency wallet and fractional/sub-minor-unit TAHAWY accumulation in its dedicated SWENETR-path aggregation book; never merge the books or route aggregation entries through Budget Surplus. A source entitlement must not be consumed twice.

## Owner decision clarification — 2026-10-27: denomination, threshold choice, and no trading

This dated clarification governs over any earlier sentence in this document that conflicts with it. Preserve earlier text as history; do not interpret superseded wording as an active rule.

- TAHAWY is an integer precision/accounting unit and must retain the source transaction's live-currency denomination context. The owner-described TAHAWY scale is **100,000,000 TAHAWY per smallest unit of the relevant live currency**. This is a representation scale, not an FX rate; unlike currencies must never be added together.
- Eligible TAHAWY may be directed only by explicit account-holder choice into one of two separate paths: (A) a direct live-currency route under a verified, approved FX quote and lawful settlement workflow, or (B) the future SWENETR accumulation/mining path. Neither path is active until all legal, accounting, security, authorization, idempotency, reversal, and reconciliation gates pass.
- SWENETR issuance/mining remains deferred. Its eventual unit denomination and the mapping between TAHAWY precision units and SWENETR units must not be inferred from the live-currency minor-unit scale; the denomination rule must be explicitly reconciled and versioned before implementation.
- If the account holder reaches **100 accumulated SWENETR units**, a future gated choice may be offered to continue holding/accumulating SWENETR or request transfer to the live-currency wallet through a separately approved settlement workflow. This narrow threshold route is not open-market exchange and does not authorize buying, selling, trading, or purchasing SWENETR with live currency.
- **No buy/sell or market trading of SWENETR.** Do not enable any conversion, redemption, issuance, mining, or settlement merely because this policy is documented. Fail closed until the denomination conflict is reconciled and all required approvals are recorded.
- Implementation remains **NOT ACTIVE / NOT VERIFIED**. Before code changes, audit existing helper functions, schema, migrations, API handlers, and tests against this clarification. Any conflicting conversion logic must be isolated and reviewed rather than silently repurposed.



## Owner decision: round equal beneficiary allocations down and route confirmed remainder to Budget Surplus — 2026-10-27

- For a distribution among multiple confirmed, eligible beneficiaries in indivisible integer units (including TAHAWY units where the source denomination/currency context is explicit), calculate each beneficiary's share using floor division: perBeneficiary = floor(distributablePool / eligibleDistinctBeneficiaryCount).
- Do not award leftover units to the first beneficiary, sort order, or any arbitrary recipient. In the example of 10 indivisible units and 3 equally entitled beneficiaries, each receives 3 units; the remaining 1 unit is allocated to the project's separate Budget Surplus ledger.
- Route only the mathematically confirmed remainder after the eligible recipient set and source pool have been finalized. Record a distinct immutable surplus entry with source allocation/component, currency/denomination context, calculation-rule version, reason (equal-distribution floor remainder), idempotency key, timestamp, and reconciliation linkage. Do not merge it into the project's ordinary 50% commission share, another component's pool, a user wallet, or the TAHAWY aggregation book.
- If eligibility, source amount, or denomination context is ambiguous, keep the affected amount held for review; do not label an uncertain amount as confirmed surplus. If there are no eligible beneficiaries, follow the existing policy for a confirmed unearned component and preserve the full amount as a separately identifiable surplus entry only after eligibility is conclusively established.
- This decision changes remainder handling only; it does not change the 50/20/20/10 commission split, equal-entitlement rule, original source amounts, or prohibition on SWENETR buying/selling/trading. It does not authorize payout, issuance, conversion, or settlement.
- Implementation gate: update both live-currency minor-unit and TAHAWY distribution paths, Budget Surplus ledger writes, reversals/compensating entries, and tests for 0/1/many recipients, exact division, non-zero remainder, duplicate retries, concurrent fulfillment, eligibility changes, refunds/reversals, denomination isolation, and owner-only surplus access. Until these paths pass migration-compatible integration and reconciliation tests, the policy is approved but runtime acceptance remains open.


## Owner-approved multi-currency TAHAWY and separate SWENETR wallet rule — 2026-10-27

### Currency-scoped TAHAWY balances
- TAHAWY is denominated by the original transaction currency and its minor-unit precision. USD-origin TAHAWY, EUR-origin TAHAWY, SAR-origin TAHAWY, and every other currency context are separate balances and ledger partitions; never aggregate unlike TAHAWY balances into one spendable/convertible total.
- Each TAHAWY entry must preserve at least the original currency code, original transaction/allocation reference, source amount and minor-unit precision, TAHAWY amount, beneficiary account, earning component, rule version, and immutable claim/reversal linkage. Summaries may show a cross-currency total only when each source currency remains separately inspectable and any valuation basis is explicit.
- The account holder's choice is applied to the selected currency-scoped amount: (a) return it to the ordinary live-currency wallet in the original transaction currency using the applicable verified currency-minor-unit rules, or (b) transfer it through a separately recorded conversion claim to the user's isolated SWENETR wallet. No cross-currency pooling is permitted at the TAHAWY stage.

### SWENETR backing/valuation subledger
- When the user chooses the future SWENETR route, the corresponding source-currency amount is transferred from available TAHAWY entitlement into a dedicated, restricted SWENETR backing/future-conversion subledger partitioned by original currency. It must be visible to the developer/owner interface by source currency and must not be treated as ordinary spendable project surplus, the project's 50% commission share, or an Association/referral remainder.
- The SWENETR wallet is separate from the user's ordinary live-currency wallet and personal account balances. A completed, authorized conversion claim credits only that user's SWENETR ledger; the ordinary wallet is credited only by the direct-live-currency choice. Use immutable, idempotent, auditable double-entry/compensating records so a source entitlement cannot be consumed by both paths or counted twice as backing.
- The owner's stated valuation intent is portfolio-based: assess eligible backing assets across all source currencies using an explicit, timestamped and auditable common valuation basis (user-facing aggregate shown in USD), then compare that aggregate with the defined total SWENETR units outstanding in user wallets. The value is not derived from the original currency of one user's TAHAWY alone. Developer/owner reporting must retain the per-currency asset breakdown; user-facing display may show the aggregate USD-equivalent value plus appropriate as-of/staleness disclosure.
- **Valuation and activation remain blocked until formally specified and tested:** approved FX source and timestamps, valuation frequency, treatment of fees/liabilities/held or reversed entitlements, eligible backing asset definition, the exact outstanding-unit denominator (including pending, reversed, locked, and fractional units), precision/rounding, and reconciliation/custody controls. Never sum raw USD/EUR/SAR nominal amounts as if they were the same unit, never invent an FX rate, and never display a live SWENETR price while these gates are unresolved.
- This policy does not define a TAHAWY-to-SWENETR minting ratio or authorize issuance, mining, redemption, cash-out, or settlement. Buying or selling SWENETR for live currencies and market trading remain prohibited until a separate future legal, accounting, security, and owner-approval gate is satisfied. Existing provisional ratio/threshold arithmetic is planning-only and must not become a wallet balance or executable conversion rule.
- Required acceptance coverage: multiple source currencies in one account; 500 mixed-currency TAHAWY units remain partitioned by currency; either route consumes only its matching source ledger; idempotent retries and reversal/compensation; cross-currency FX valuation with timestamp; no double counting between backing ledger and ordinary surplus; owner-only per-currency reporting; user USD aggregate only when all valuation inputs are valid; no trading or conversion API reachable before all gates are enabled.


## Owner-approved SWENETR conversion fee — 2026-10-27

- A future approved TAHAWY-to-SWENETR conversion carries a **2.5% fee on gross SWENETR conversion value**. The account holder bears the fee; the net SWENETR result is reduced by the fee and the fee is recorded as additional project income.
- This fee is a separate conversion-service income component, **not** part of the fixed sales-commission pool and must not modify the 50% project / 20% registration-referral / 20% transaction-referral / 10% Association split.
- Calculate and retain fee basis by original source-currency partition. Any aggregate valuation must use an approved, timestamped FX basis; never sum unlike nominal currencies. Fee precision, rounding and any indivisible remainder must be explicit, deterministic, auditable and tested.
- Record the 2.5% rate/policy version, gross basis, fee amount, net conversion result, source claim, currency/precision and valuation evidence, idempotency key, timestamps and linked compensating reversal. Keep the fee ledger separate from the project's commission entitlement, ordinary Budget Surplus, Association/referral ledgers and restricted SWENETR backing ledger.
- This is an approved policy rule, **not activation authorization**. Because denomination and valuation remain unresolved, do not calculate or post a real fee, debit a user, credit project income, or enable the conversion until the denomination, valuation/FX, accounting, legal disclosure, rounding, reconciliation, security and explicit owner activation gates pass.


## Owner-approved referral model clarification — 2026-11-05

The referral portion of total commission is **40%**, made of two independent mechanisms. This preserves the fixed overall commission split of **50% project / 20% vertical referral / 20% horizontal referral / 10% Merchant Association**. The 50% project share remains protected.

### Vertical referral — 20% of total commission

The vertical referral mechanism has two independent subpaths:
- 10% for the merchant referral path.
- 10% for the customer referral path.

If both subpaths have verified eligible participants, each receives its configured 10%. If only one subpath exists and is verified, that available subpath receives the complete vertical 20%. If neither subpath has an eligible participant, the complete vertical 20% is recorded to SWENETR Budget Surplus with the correct no-beneficiary reason. Invalid, incomplete, or unverified evidence is not proof of absence and must remain held for review rather than being reallocated or sent to surplus.

Vertical-chain distribution preserves the owner's prior weighting rule: each lower level receives twice the immediately higher level's entitlement (1:2:4:8… from the oldest/root participant toward the newest eligible participant). Normalize to integer weights (for a three-person chain: 1:2:4), then use deterministic integer apportionment and exact conservation. The account whose own registration is being attributed is not its own referrer.

### Horizontal referral — 20% of total commission

The horizontal referral mechanism has two independent subpaths:
- 10% for the merchant referral path.
- 10% for the customer referral path.

If both subpaths have verified eligible participants, each receives its configured 10%. If only one subpath exists and is verified, that available subpath receives the complete horizontal 20%. If neither subpath has an eligible participant, the complete horizontal 20% is recorded to SWENETR Budget Surplus. Invalid, incomplete, or unverified evidence is not proof of absence and must remain held for review.

The merchant subpath follows the verified order-bound route. Its 10% is shared equally among the eligible prior participating merchants; the final executing merchant is excluded. The customer subpath must be independently evidenced and attributed; it must not be inferred from merchant route events or from the vertical registration chain.

### Isolation and accounting invariants

- Reallocation occurs **only between the merchant and customer subpaths inside the same mechanism**. Vertical and horizontal pools never transfer value to one another.
- The vertical pool always reconciles to exactly 20%; the horizontal pool always reconciles to exactly 20%; their combined referral entitlement is exactly 40%.
- If a subpath has eligible beneficiaries, distribute its assigned amount according to that subpath's rule. If it has no eligible beneficiary, its confirmed unearned amount goes to Budget Surplus. Minor-unit remainders are separately and deterministically accounted.
- An absent path is distinguishable from invalid or incomplete evidence. Only confirmed absence invokes within-mechanism redistribution; uncertain evidence fails closed.
- Preserve separate component identities, beneficiary evidence, attribution snapshots, rule versions, held states, idempotency keys and reversal links. No double counting between reserve, reward, and surplus ledgers.
- This clarification supersedes earlier wording that treated the two 20% mechanisms as one combined 40% pool or moved the vertical pool into the horizontal mechanism (or vice versa). It does not alter the 2.5% gross commission rate, the project share, Association share, buyer-pays-commission rule, or historical immutable order snapshots.

### Implementation status

The existing implementation has a customer registration ancestry resolver and a merchant stockout-route attribution resolver. It does not yet prove separate merchant/customer subpaths for both vertical and horizontal referral. The current V2 channel helper also incorrectly reallocates between the vertical and horizontal 20% components. Treat that implementation as superseded and blocked: no new production allocations, settlement, payout, or migration may rely on it until the four-subpath evidence model, independent within-mechanism allocation, database snapshots, tests, and rule-version migration are implemented and verified.


### V3 subpath arithmetic implementation checkpoint — 2026-11-06

A pure V3 arithmetic layer now models merchant and customer subpaths independently inside a single mechanism (vertical or horizontal): two verified-present subpaths split that mechanism's pool equally; one verified-present plus one verified-absent subpath receives the full mechanism pool; two verified-absent subpaths send only that mechanism's pool to Budget Surplus; any unverified subpath holds the entire mechanism pool. This rule is implemented for ordinary-currency minor units and TAHAWY, including deterministic odd-unit conservation (the customer side receives the indivisible half-unit remainder).

The V2 destination planner is connected to accepted-order merchant/customer ancestry, horizontal eligibility and Association evidence in gate-closed fulfillment and its output is snapshotted in the pending vault under migration 0280. Normalized pending destination and Budget Surplus subledgers are committed atomically; post-commit inserts are blocked, and vault replay verifies the plan/evidence digests and persisted line/mirror totals. It is not yet connected to posted allocation rows, V4 enrollment/settlement persistence, funded Budget Surplus posting or promotion. End-to-end persisted-ledger tests remain unexecuted. Existing V1/V2 historical interpretations remain unchanged; V3 settlement behavior remains historical. Do not describe the new helper tests as proof of financial activation.


### Owner clarification — no horizontal customer commissions (2026-11-06)

The horizontal referral mechanism is merchant-only. Its full 20% mechanism pool is allocated equally among eligible prior merchants recorded in the persisted stockout-rescue order journey; the final executing merchant is excluded. Customers receive no horizontal referral entitlement for sharing links, recommending products, or suggesting purchases. Customer referral entitlement remains limited to the independently verified vertical registration ancestry path.

The V3 evidence contract and pure planner now represent exactly three paths: vertical merchant, vertical customer, and horizontal merchant. A verified absence of the merchant route sends only the horizontal pool to Budget Surplus; an unverified route holds it. No horizontal customer evidence, customer sharing tracker, or customer-horizontal ledger is required. This is not writer/replay or production financial activation.


### Owner-approved unverified vertical ancestry handling — 2026-11-19

If either role-bound vertical ancestry path cannot be authoritatively verified, the otherwise valid sale may still complete. The system must persist an immutable unverified evidence state and hold the **entire vertical 20% component**. It must not interpret uncertainty as absence, create vertical rewards or vertical Budget Surplus from that state, or transfer any of the held vertical value to the independent horizontal 20%.

The horizontal component remains independently eligible for its own verified route-merchant rewards or its own Budget Surplus disposition. The accounting invariant is:
- vertical reclassified + vertical held = exact vertical allocation share;
- horizontal reclassified = exact horizontal allocation share;
- both components together = original held referral reserve.

The source reserve remains reserved. The held component is an immutable accounting fact, not a payout or reserve release. Evidence resolution and any later release/distribution require a separate append-only, idempotent, owner-audited workflow; until that workflow is designed and verified, no beneficiary payout or reserve release is allowed.

Implementation status: source changes and migration 0252 provide the V2 held-component ledger, writer, read-back, and owner audit. Bun tests and migration-chain execution remain not executed; exact-head CI remains pending. V3 remains gated.

## Current owner-approved destination policy and minor-unit remainder rule — 2026-11-25

This section is the current rule for new destination-policy V2 orders and supersedes any conflicting historical referral percentages or customer-horizontal language elsewhere in this historical document.

- Total commission remains 2.5% of gross sale value; under the active shared-payer snapshot, the buyer bears 1.25% and the seller bears 1.25%. Destination allocation is 50% SWENETR project, 10% Merchant Association, 20% horizontal merchant-only transaction referrals, and 20% vertical registration referrals split initially 10% to each transaction side.
- There are no horizontal customer referrals. Customers do not earn horizontal commission for sharing links, recommending products, or suggesting purchases. Horizontal beneficiaries are only eligible prior merchants in the order-bound route; the executing merchant is excluded.
- Within each equal-share group (including Association beneficiaries, eligible horizontal merchants, and the two vertical sides when both are present), divide the available integer minor-currency units equally using floor division. Do not award the indivisible remainder to a selected beneficiary, executor, first participant, or last participant. Record the complete remainder as a separate pending Budget Surplus entitlement with reason `fractional_remainder`, preserving currency, source component, order, destination-line identity, idempotency, and immutable policy/evidence linkage.
- Vertical distribution inside each side's eligible ancestry remains weighted root-to-leaf 1:2:4:8...; it is not an equal-share group. Its deterministic weighted apportionment remains governed by the versioned registration-tree rule.
- Pending Budget Surplus rows are not collected cash, a spendable balance, or a posted cash-ledger entry. They remain separate from the existing cash Budget Surplus ledger and TAHAWY. No promotion, collection, payout, settlement, or deployment is authorized by this policy statement.
- Migration 0281 binds each pending surplus entry to its exact immutable destination line and makes both records append-only. The owner-only read model displays pending entitlements separately. Promotion/reconciliation remains unimplemented and fail-closed.

**Evidence status (2026-11-25):** source inspection confirmed the migration columns used by the owner read query. Regression tests were authored for pending-entry immutability, exact destination-line reconciliation, and rejection of destination-line mutation/deletion. These tests were not executed; automated tests remain paused by owner instruction.


## Current integrated V4 referral and commission-gate status — 2026-11-28

The controlling referral destination split remains 50% SWENETR project, 10% Association, 20% vertical registration referrals, and 20% horizontal merchant-only transaction referrals. The vertical and horizontal pools are independent: an absent or ineligible path sends only its own mechanism share to Budget Surplus; it never transfers value to the other mechanism. Within the vertical 20%, the merchant and customer ancestry paths each receive 10% when both are verified present; if exactly one is verified present and the other authoritatively absent, the present side receives the full vertical 20%. If both are absent, the vertical pool goes to Budget Surplus. Any unverified vertical subpath holds the entire vertical pool. Horizontal beneficiaries remain eligible prior merchants only, excluding the executing merchant and both order principals.

The V4 currency-minor and exact TAHAWY pending projections are now connected to the same atomic fulfillment batch. Migration 0308 adds an immutable TAHAWY-unit-domain projection whose lines must match the canonical pending TAHAWY lines one-to-one; it is not a second journal and does not enable collection, promotion, payout, or settlement. The existing V3 evidence schema remains the order-bound provenance format; V4 settlement policy explicitly disables cross-mechanism transfers.

The current integration branch is `fix/commission-base-reconciled-20261128`, PR #213. Its exact head `d3d37cc08e7a5a27f4e05d68d06f78d262f1881b` has a successful `ci/circleci: verify` status, whose configured job includes the full Bun test suite and D1/Worker/runtime checks. Source review remains in progress; PR #213 stays Draft/open. No real-money action, production migration, deployment, or public release is authorized.
