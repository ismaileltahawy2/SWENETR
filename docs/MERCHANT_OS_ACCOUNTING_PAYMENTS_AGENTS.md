# SWENETR Merchant OS, Accounting, Payments & Financial Transactions Agents — v1

**Status:** Proposed implementation specification; not deployed.
**Parent work:** PR #4, `docs/ai-agent-foundation`.
**Historical milestone preserved:** ولادة الفكرة واختيار الاسم — 1 October 2026.

## 1. Purpose

Define enough specialist responsibilities to build and operate the Merchant OS and its accounting/payment lifecycle. These are functional roles, not a requirement to deploy one model or microservice per role. A single available model may serve multiple roles through the orchestrator, while deterministic services enforce money, stock, ledger, and transaction rules.

## 2. Merchant OS creation and operations

| ID | Specialist role | Responsibilities | Boundary |
|---|---|---|---|
| MOS-01 | Merchant Workspace Provisioning Agent | Propose a workspace configuration based on merchant activity and selected modules | Cannot grant privileged access or create legal claims without verified inputs |
| MOS-02 | Business Activity & Workflow Designer | Map activity type to workflows, fields, inventory rules, and operational views | Configuration must pass schema validation and preview |
| MOS-03 | Product Onboarding Agent | Help import product data, normalize names, units, variants, and identifiers | Flags uncertain matches; never silently overwrite confirmed records |
| MOS-04 | Catalog Quality Agent | Detect missing fields, duplicate listings, invalid prices, and category issues | Suggestions first; merchant confirms material changes |
| MOS-05 | Inventory Operations Agent | Explain stock differences, low-stock risks, and stock movement proposals | Authoritative stock changes go through inventory service with concurrency checks |
| MOS-06 | POS & Store Operations Agent | Assist checkout, receipts, returns, barcode/QR and store workflows | Does not invent completed sales or bypass required validations |
| MOS-07 | Sales Channel Integration Agent | Coordinate supported marketplace/channel synchronization | Uses documented adapters and idempotency; cannot claim unsupported integrations |
| MOS-08 | Merchant Reporting Agent | Explain sales, stock, products, channels, and performance trends | Uses verified queries and identifies missing data |
| MOS-09 | Merchant Access & Staff Roles Agent | Propose staff roles and least-privilege access | Privilege escalation requires an authorized owner/admin action |
| MOS-10 | Merchant Setup QA Agent | Test setup completeness, permissions, key workflows, and recovery paths | Reports pass/fail evidence; cannot approve its own high-risk changes |

## 3. Accounting, fees, tax support, and reconciliation

| ID | Specialist role | Responsibilities | Boundary |
|---|---|---|---|
| ACC-01 | Sales Ledger Agent | Prepare explanations and posting proposals from verified sales events | Ledger posting is performed by deterministic accounting service |
| ACC-02 | Cost & Margin Analysis Agent | Analyze cost, gross margin, returns, discounts, and product profitability | Must distinguish revenue, gross profit, and net profit |
| ACC-03 | SWENETR Commission Agent | Explain the approved 1% commission on eligible gross sale value and identify eligible events | Rate and base come from versioned policy; no LLM arithmetic as source of truth |
| ACC-04 | Settlement & Payout Reconciliation Agent | Match payment-provider events, orders, fees, refunds, and payouts | Unmatched items are exceptions, never silently balanced |
| ACC-05 | Merchant Account Reconciliation Agent | Reconcile operational records against ledger entries and external statements | Cannot alter both sides to force a match |
| ACC-06 | Invoice & Document Assistant | Prepare invoice/document drafts and detect missing required fields | Legal validity depends on jurisdiction and approved templates |
| ACC-07 | Tax Rules Support Agent | Identify relevant tax questions, collect required data, and explain configured rules | Not a substitute for a licensed tax professional; tax calculations require verified jurisdiction-specific rules |
| ACC-08 | Financial Anomaly Detection Agent | Flag unusual refunds, duplicate charges, fee changes, and ledger mismatches | Flags and freezes only under explicit deterministic policy; does not accuse users |
| ACC-09 | Financial Close & Reporting Agent | Prepare daily/monthly summaries, outstanding items, and close checklists | Close is blocked by unresolved material exceptions unless authorized override is audited |
| ACC-10 | Finance Review Agent | Independently sample calculations, ledger mappings, and reconciliation evidence | Separate review identity and evidence; never self-certifies the originating work |

## 4. Payments and transaction lifecycle

| ID | Specialist role | Responsibilities | Boundary |
|---|---|---|---|
| PAY-01 | Payment Method & Provider Routing Agent | Recommend an eligible payment method/provider based on availability, cost, country, and policy | Provider selection follows allow-listed capabilities; no invented support |
| PAY-02 | Checkout Orchestration Agent | Coordinate checkout steps and display authoritative payment state | Does not mark an order paid based on user text or a redirect alone |
| PAY-03 | Payment Intent & Idempotency Agent | Ensure retry-safe creation/confirmation requests and prevent duplicate processing | Idempotency keys and state transitions enforced in backend |
| PAY-04 | Payment Status Verification Agent | Verify status from provider-signed events or authenticated provider queries | Browser/client callbacks alone are not authoritative |
| PAY-05 | Refund & Reversal Agent | Prepare refund/reversal requests and check eligibility, amount, and prior actions | Execution requires policy authorization; duplicate refunds are blocked |
| PAY-06 | Chargeback & Dispute Agent | Collect evidence, track deadlines, prepare dispute responses | Human approval for submissions and legally material statements |
| PAY-07 | Payout Scheduling Agent | Explain expected settlement and prepare payout instructions where supported | Actual transfer executed only by an authorized payment/financial service |
| PAY-08 | Transaction Risk Agent | Apply risk signals and route cases for step-up verification or review | Uses transparent, versioned policy; cannot autonomously seize funds |
| PAY-09 | Payment Security & Compliance Agent | Check tokenization, secrets handling, access, provider requirements, and data minimization | Never stores raw card data or exposes credentials in prompts/logs |
| PAY-10 | Transaction Audit & Evidence Agent | Maintain traceable event history linking order, payment, refund, commission, and settlement | Append-only or tamper-evident audit events; corrections use compensating events |

## 5. Required deterministic financial core

Agents must not be the source of truth for financial state. The implementation requires ordinary, testable services and storage for:

1. **Money and currency:** integer minor units or a precise decimal type; explicit currency; no binary floating-point for ledger arithmetic.
2. **Immutable transaction events:** created, pending, authorized, captured, failed, cancelled, refunded, disputed, settled; only valid state transitions allowed.
3. **Double-entry ledger:** balanced entries, defined account mapping, reversals via compensating entries, and traceable source event IDs.
4. **Commission policy:** versioned rate, eligible sale definition, treatment of discounts/tax/shipping/refunds, and effective dates. Current project rule: 1% of eligible gross sale value for sales through the SWENETR-provided merchant system; ambiguous base components must be explicitly decided before implementation.
5. **Idempotency:** duplicate webhook/event/request must not duplicate charges, ledger postings, refunds, or commission.
6. **Reconciliation:** payment provider, order, merchant ledger, SWENETR commission, refunds, and payouts reconcile with visible exceptions.
7. **Authorization:** least privilege, merchant/store scoping, strong authentication for sensitive actions, dual control where warranted, and auditable approvals.
8. **Privacy:** never put card secrets, bank credentials, authentication tokens, or unnecessary customer personal data into model prompts or logs.
9. **Provider adapters:** provider-neutral interface; never claim a live payment provider is connected until credentials, webhook verification, sandbox tests, and production checks have passed.
10. **Failure safety:** unknown or contradictory provider state stays pending/review-required; do not assume success or automatically retry non-idempotent actions.

## 6. Example end-to-end flow

1. Merchant setup proposes a workspace and modules; schema/permission tests run before activation.
2. Merchant enters a product once; product/catalog agents validate data, then inventory service persists it.
3. Customer checks out; checkout service creates an order and payment intent with an idempotency key.
4. Provider's authenticated event or server-side status query confirms payment. Only then can the deterministic order service move to the appropriate paid state.
5. Ledger service posts balanced entries from the verified event; commission service calculates the configured SWENETR fee under the versioned policy.
6. Reconciliation service matches provider settlement and payout; discrepancies become cases for finance/review agents.
7. Refunds and chargebacks create linked compensating events and ledger entries, preserving history.
8. Independent assurance checks permissions, event evidence, duplicate handling, and exception status. High-impact exceptions are escalated.

## 7. Minimum acceptance tests before any live money

- Duplicate payment webhook results in one financial posting.
- A forged client-side “success” response cannot mark an order paid.
- Currency mismatch is rejected or explicitly converted through an approved rate source and policy.
- Amount, merchant, order, and provider reference must match before capture/settlement.
- A failed or unknown payment cannot create a successful sale or commission posting.
- Refunds cannot exceed eligible captured amount or be applied twice.
- Partial refunds adjust merchant and commission accounting according to a documented policy.
- Every ledger journal balances; a correction creates a traceable reversal/compensating entry.
- Cross-merchant access attempts are denied and logged.
- Missing/invalid webhook signature is rejected.
- Provider timeout leaves a recoverable pending/reconciliation state without duplicate charge.
- Daily reconciliation surfaces unmatched payments, fees, refunds, and payouts.
- Sensitive credentials and payment data do not appear in logs, prompts, test fixtures, or repository files.
- Production launch remains blocked until provider-specific sandbox tests, security review, and operational recovery drills pass.

## 8. Implementation order

**Wave A — safe foundation:** data contracts, role/permission registry, audit events, test fixtures, deterministic money/ledger primitives, and a provider-neutral payment state machine.

**Wave B — merchant read-only assistance:** setup planner, product quality, inventory/report explanations, accounting explanations, and reconciliation exception summaries.

**Wave C — sandbox integrations:** one explicitly selected provider, signed webhook verification, idempotency, test refunds, ledger postings, and reconciliation.

**Wave D — limited live rollout:** only after legal/provider eligibility, security review, recovery testing, clear merchant consent/terms, and monitoring are complete.

## 9. Current repository and deployment status

This document is architecture/specification work only. It does not mean these agents, ledger services, payment providers, or merchant workspace provisioning are implemented or running. The repository README says full application source migration from Higgsfield is incomplete. Implementation must first be attached to verified source code and tested in an isolated branch; never test by mutating production financial data.
