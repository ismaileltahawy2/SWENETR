# SWENETR — Security, Legal, Assurance and Release Gates
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Release-control architecture. This document is not legal advice, a security certification or production authorization.

## 1. Release principle

SWENETR is **BLOCKED / NOT ACCEPTED for public production release** until source provenance, architecture, design, security, legal/accounting, data migration, end-to-end journeys, operational recovery and explicit owner release authorization are evidenced.

A successful build, CI run, schema test, local Worker RPC test, or provider adapter implementation does not independently establish release readiness.

## 2. Legal and commercial review register

The platform's intended commerce, referral, supplier, Association, wallet and future financial capabilities create distinct legal/accounting review requirements. A qualified professional must assess applicable Egyptian law and any additional jurisdiction before the platform serves users in that jurisdiction.

| Review area | Questions that must be answered by qualified review | Current gate |
|---|---|---|
| Entity and operator model | Who is the legal operator/merchant of record? What is the legal form, contracting entity and responsibility allocation? | Not established by this repository audit |
| Consumer protection and e-commerce | Required seller identity, pricing/fee disclosure, cancellation/returns, delivery, complaints and consumer rights | Review required before public transactions |
| Commission/referral/agency | Legal characterization of referral, agency, brokerage, affiliate rewards, merchant Association and tax treatment | Review required; do not infer that labels determine legal status |
| Payments and custody | Whether the platform may collect, hold, escrow, reclassify or transmit funds; licensing/provider obligations; safeguarding and reconciliation | No collection/payout/settlement activation |
| Tax and accounting | VAT/sales tax, invoices, withholding, commission revenue recognition, unearned balances, cross-border treatment and records retention | Professional accounting/tax review required |
| TAHAWY/SWENETR future concept | Whether any proposed unit, accumulation, backing, conversion, redemption or mining feature creates a regulated financial/virtual-asset activity | Denomination unresolved; issuance/conversion/trading disabled |
| Privacy and personal data | Lawful basis, notices, purpose limitation, retention, deletion, data subject requests, processors, cross-border transfers and breach response | Privacy policy and data map incomplete/unverified |
| Identity/business verification | KYC/business verification requirements, document retention, fraud/abuse handling and appeal | Supplier/business verification workflow not complete |
| Electronic contracts and consent | Validity of electronic acceptance, audit evidence, fee consent, order changes, supplier commitments and notices | Consent/evidence contract must be completed |
| Disputes and liability | Returns, refunds, failed delivery, chargebacks, seller disputes, referral disputes and limitation of liability | End-to-end dispute process not complete |
| Marketing and communications | Consent, opt-out, advertising claims, paid placement and use of customer/merchant data | External campaigns and mass messaging disabled |

No document should claim compliance until the applicable legal analysis and operational controls are signed off by qualified reviewers.

## 3. Security architecture gates

### 3.1 Identity and access
- Authenticated principal and account state must be server-derived.
- Enforce merchant/customer/business/tenant/resource ownership on every query and command.
- Owner identity must be configured and checked server-side; do not infer it from a role label.
- Reviewer grants must be scoped, time-bound, revocable and independent from the requester.
- Workload identities are distinct from human accounts; least-privilege capabilities are versioned and audited.

### 3.2 Application and API security
- Validate input schemas server-side and reject unknown/ambiguous states.
- Enforce CSRF/origin/session protections for state-changing server functions.
- Apply abuse/rate controls to public entrypoints and high-cost/provider operations.
- Prevent object-level authorization failures, mass assignment, IDOR, replay and cross-tenant data access.
- Keep UI route visibility separate from authorization.
- Do not expose generic template routes or demo data as a real SWENETR product journey.

### 3.3 Financial and data integrity
- Immutable order, policy, attribution, reserve and source-entitlement snapshots.
- Integer/BigInt arithmetic and exact conservation; no floating-point ledger calculations.
- Append-only audit and compensating events; no silent edits to historical financial facts.
- Exact idempotency, concurrent state transitions and readback after ambiguous acknowledgement.
- Separate cash, TAHAWY, Budget Surplus, beneficiary entitlements and future backing ledgers.
- No agent direct database access or financial mutation outside domain-owned commands.

### 3.4 Secrets and cryptographic custody
- No secrets or private keys in Git, D1 plaintext, logs, issues, chat, browser storage or ordinary artifacts.
- Workload/verifier credentials must be individually scoped, revocable, rotated and quarantined on failed cleanup.
- Root-key custody requires supported provider backup and tested restore for both envelope families.
- D1 backups and root-key recovery must be tested as one coordinated recovery path.
- No production root-key binding until the non-production recovery drill and two-person custody review pass.

### 3.5 Operations and resilience
- Defined SLOs, error taxonomy, incident response, audit retention, monitoring and cost ceilings.
- Backup/restore and rollback rehearsals before migration.
- Provider timeouts, idempotency and outcome-unknown reconciliation.
- Scheduler/cron requires an explicit trigger, bounded batch, leases, timeout/renewal proof, hosted D1 acceptance and owner activation.
- Disable external side effects and public publishing by default.

## 4. Assurance evidence ladder

Every result must be tagged with exact commit, environment, command/workflow, date and artifact/log reference.

| Evidence class | What it proves | What it does not prove |
|---|---|---|
| Static/source review | Code/config/document contract exists at a ref | Runtime behavior or test pass |
| Pure unit test | Deterministic helper behavior | SQL, auth, Worker or D1 behavior |
| SQLite migration/service test | SQL constraints and service behavior in test adapter | Cloudflare D1-specific semantics or production data compatibility |
| Local Worker + disposable D1 | Built Worker/RPC behavior with isolated D1 | Hosted D1 concurrency, production bindings or provider behavior |
| Exact-head CI | Configured checks passed on the exact commit | Hosted D1, production deployment, legal approval or real money movement |
| Hosted isolated staging | Provider/runtime behavior under separately provisioned test resources | Production data migration or public release |
| Production readiness | Only after all legal/security/operational gates and explicit owner approval | Nothing beyond the tested scope; ongoing monitoring remains required |

Do not upgrade one evidence class into another by wording.

## 5. Current risk register

| Risk | Evidence | Priority | Required action |
|---|---|---|---|
| Branch divergence/source provenance | `main` and working branch have materially different trees and compare as diverged | P0 | Preserve branches; complete provenance and merge-base review |
| Incomplete source/configuration parity | README still marks full source migration incomplete; external source parity not fully reconciled | P0 | Compare approved source export/revision and bindings |
| Finance policy conflicts | Tree weights, total referral pool/subpaths and broad mechanism transfer disagree across docs/code | P0 | Direct owner reconciliation before referral writer changes |
| Large commerce API façade | `commerce.functions.ts` is 4,545 lines at baseline | P1 | Extract bounded-context server-only commands incrementally without wholesale rewrite |
| Agent-to-domain adapter gap | Agent control plane exists; no complete domain adapter set established | P1 | Capability-to-command map and server-only adapter contracts |
| Hosted D1 and production bindings | No hosted D1 acceptance in this audit | P0 | Isolated authorized staging and populated migration/concurrency tests |
| Root-key recovery | Runbook exists; provider restore drill not executed | P0 before production credential use | Non-production provider restore drill and two-person custody |
| Legal/accounting readiness | No qualified review evidence in repository snapshot | P0 before public commerce/financial use | Legal/tax/accounting review register and signed gate |
| User journey gaps | Supplier onboarding, Store OS/POS, customer history/disputes and full finance UX incomplete | P1 | Complete route-to-command journey maps |
| External connectors | No active payment/shipping/supplier/notification delivery integrations identified | P1/P2 | Approved connector contracts and provider rehearsal |
| Public release | Owner release command absent for current state | P0 | Keep private/unpublished until explicit authorization |

## 6. Release checklist

All items are mandatory and evidence-linked. Partial completion does not authorize launch.

- [ ] Authoritative source/repository/ref and platform binding provenance reconciled.
- [ ] Architecture baseline, bounded-context ownership, invariants and role journeys accepted.
- [ ] Referral policy conflicts resolved by direct owner decision and all affected docs/code/version defaults reconciled.
- [ ] Complete migration-to-domain ownership and populated-upgrade tests.
- [ ] Authentication, authorization, CSRF/origin, tenant isolation and abuse controls independently reviewed.
- [ ] Order/inventory/commission/referral/Association/TAHAWY/compensation end-to-end acceptance.
- [ ] Supplier/business onboarding and required verification, or explicit exclusion from launch scope.
- [ ] Privacy notice, terms, fee disclosure, cancellation/return/dispute process and consent.
- [ ] Qualified legal, tax and accounting review completed for the launch jurisdiction.
- [ ] Hosted isolated staging D1 and Worker acceptance completed.
- [ ] Backup/restore, rollback, root-key recovery and incident response rehearsed.
- [ ] External connectors have scoped permissions, idempotency, timeouts, cost ceilings and reconciliation.
- [ ] Mobile/desktop, Arabic/English, accessibility and responsive design acceptance completed.
- [ ] No demo/template content or disabled feature is presented as a live SWENETR capability.
- [ ] Exact release commit has successful CI and staging evidence.
- [ ] Owner explicitly authorizes the specific production migration/deployment/public exposure.

## 7. Non-actions

This architecture review does not:
- deploy or publish the site;
- change DNS, public visibility, access controls or production secrets;
- create a hosted Worker/D1 or provider account resource;
- run production migrations or alter customer/order data;
- activate scheduled jobs, payments, payouts, reserves, wallet movement or SWENETR issuance;
- certify legal compliance or security readiness.

**Current decision:** BLOCKED / NOT ACCEPTED for public production release.
