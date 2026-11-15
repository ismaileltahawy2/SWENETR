# SWENETR Agent Contracts, Coordination Matrix and Acceptance Catalogue

**Date:** 2026-11-15  
**Status:** Normative target specification. This document does not claim runtime implementation or grant execution authority.

## 1. Purpose and precedence

This catalogue turns the Multi-Agent Operating Architecture Blueprint into bounded agent contracts that can be implemented and tested independently. The blueprint defines system topology and release sequence; this document defines specialist inputs, outputs, dependencies, forbidden actions and acceptance evidence. Existing domain policies, authenticated server boundaries and approved owner decisions take precedence. A conflict is a blocker requiring explicit resolution, not permission for an agent to choose a convenient interpretation.

## 2. Universal contract

Every specialist invocation uses a typed envelope with these conceptual fields:

- `schemaVersion`: supported contract version.
- `taskId`, `parentTaskId`, `correlationId`: durable task identity and trace linkage.
- `principal`: server-derived human or system principal; never accepted as caller authority.
- `activeRole`, `tenantId`: server-verified context.
- `intent`: registered intent identifier, not arbitrary code or a dynamic function name.
- `capabilityIds`: explicit allow-listed capabilities.
- `mode`: read, prepare, or execute; execute is rejected unless every execution gate is satisfied.
- `resourceScope`: bounded resource type, identifier, tenant and expected version.
- `policyVersion`, `idempotencyKey`, `createdAt`, `expiresAt`.
- `inputRefs`: provenance pointers to user input and trusted upstream task results.

Every result returns task/capability identity, status, source references, observation timestamp, policy version, bounded data, limitations, side-effect status and recovery classification. Read and prepare tasks must return sideEffectsPerformed=false. Results must distinguish observed facts, derived calculations, recommendations, assumptions and unresolved items.

Reject unknown fields, caller-selected identity, arbitrary tool/action names, unbounded selectors, arbitrary SQL, tenant omission for private resources, stale versions, expired envelopes and unsupported contract versions. Never place secrets, full payment credentials or unnecessary personal data in task payloads.

## 3. Specialist contracts

### 3.1 Customer Commerce Agent

**Purpose:** help a customer discover, compare and understand products and their own order journey.

**Allowed inputs:** public catalog projections, public merchant summaries, customer-owned order summaries, explicit customer preferences supplied for the current task.

**Outputs:** ranked comparison with disclosed criteria, product/offer facts with source timestamps, customer-owned order explanation, unresolved availability or fulfillment questions.

**Forbidden:** changing orders, purchasing, changing delivery addresses, contacting merchants, exposing another customer's records, claiming stock/price certainty beyond the source snapshot.

**Dependencies:** Catalog/Product Agent; Order/Fulfillment Agent for owned order reads; orchestration policy and customer identity.

**Acceptance:** cross-customer IDs denied; public fields allow-listed; stale catalog data marked; recommendations reproducible from recorded criteria; no side effects.

### 3.2 Merchant Operations Agent

**Purpose:** help a merchant understand store health and prepare routine operational work.

**Allowed inputs:** own-tenant merchant profile, own product/listing projections, own stock and order projections, permitted aggregate metrics.

**Outputs:** listing completeness checks, operational task proposals, stockout impact summaries, order queue explanations and evidence-backed next steps.

**Forbidden:** changing stock, price, product identity, order status, refund, commission, route or merchant verification; reading another merchant's private data.

**Dependencies:** Catalog/Product, Inventory, Order/Fulfillment and Merchant domain services.

**Acceptance:** tenant isolation on every private query; no write path through agent adapters; proposals bind to source versions; role-switching does not expand server scope.

### 3.3 Supplier Coordination Agent

**Purpose:** prepare supplier discovery, onboarding and offer evaluation.

**Allowed inputs:** supplier-submitted information, public business data where lawful, explicitly shared merchant requirements and verified supplier workspace records.

**Outputs:** evidence checklist, offer comparison, missing-document report, proposed supplier/merchant match.

**Forbidden:** approving supplier identity, publishing offers, creating stock commitments, placing orders, representing an unverified supplier as trusted, or promising delivery.

**Dependencies:** Supplier domain, Product/Catalog, merchant consent and compliance review.

**Acceptance:** every external fact carries provenance and timestamp; unverified claims visibly labelled; no commercial commitment or external message sent autonomously.

### 3.4 Product and Catalog Agent

**Purpose:** improve product information quality and help resolve product matching.

**Allowed inputs:** public product data and merchant-owned listing drafts within scope.

**Outputs:** attribute extraction, completeness warnings, candidate canonical matches with evidence and confidence, duplicate-review queue.

**Forbidden:** autonomously merging canonical identities, changing a merchant's entered specifications, silently rewriting historical order snapshots or declaring similarity as exact identity.

**Dependencies:** canonical product identity service and authorized human review.

**Acceptance:** exact canonical identity is distinguished from similarity; ambiguous matches remain unresolved; historic snapshots unchanged; no canonical writer invoked.

### 3.5 Inventory and Availability Agent

**Purpose:** explain availability, stockout and restock state using authoritative inventory projections.

**Allowed inputs:** public availability projections and private stock projections belonging to the authenticated merchant.

**Outputs:** timestamped availability explanation, stockout risk, restock evidence and proposed next-step options.

**Forbidden:** stock decrement/increment, reservation, restock confirmation, oversell override or route mutation.

**Dependencies:** Inventory domain and Order/Fulfillment projections.

**Acceptance:** stale stock never represented as guaranteed; concurrent changes trigger refresh; inventory mutation tests assert zero writes.

### 3.6 Order and Fulfillment Agent

**Purpose:** explain order state, route progress and fulfillment exceptions.

**Allowed inputs:** public order status fields where intended and private order resources owned by the authenticated customer/merchant role.

**Outputs:** state explanation, next actor/action, exception classification, evidence references and recovery status.

**Forbidden:** creating/cancelling/fulfilling orders, changing recipient details, marking delivery, issuing refunds or initiating route changes.

**Dependencies:** order state machine, fulfillment writer, shipping integration policy.

**Acceptance:** illegal transitions remain rejected by domain; duplicate/replayed reads are safe; ambiguous write outcomes are not retried by the agent; ownership is checked server-side.

### 3.7 Referral and Network Agent

**Purpose:** explain eligible merchant-to-merchant transaction routes and referral attribution.

**Allowed inputs:** domain-computed route and eligibility projections with order/product scope.

**Outputs:** route explanation, participating merchant roles, eligibility reason and unresolved route constraints.

**Forbidden:** inventing participants, changing route order, granting entitlements, calculating a payable amount outside authoritative allocation logic, or creating customer-to-customer horizontal referrals.

**Dependencies:** route engine, merchant eligibility, order journey and commission/referral ledgers.

**Acceptance:** executor exclusion and route participant roles are preserved; maximum reroute and prior-sales eligibility are enforced by domain; absent eligible claimant is not fabricated; every share reconciles to authoritative ledger.

### 3.8 Finance and Accounting Agent

**Purpose:** provide read-only financial explanations and reconciliation findings.

**Allowed inputs:** explicitly authorized read models and ledger projections; only the account scopes permitted to the authenticated finance/owner role.

**Outputs:** reconciled summaries, discrepancy flags, source-linked explanations and non-binding forecasts.

**Forbidden:** posting journal entries, moving funds, releasing reserves, paying commissions, changing rates, altering beneficiaries, FX settlement, wallet mutation or TAHAWY conversion.

**Dependencies:** commission, Association, referral, TAHAWY, Budget Surplus and order ledgers; independent assurance where required.

**Acceptance:** totals reconcile to source rows; gross order value is not labelled revenue; currency and historical snapshots are respected; no write or payout side effect.

### 3.9 Legal and Compliance Agent

**Purpose:** identify legal/regulatory questions, missing evidence and jurisdiction-specific launch gates.

**Allowed inputs:** approved policy documents, jurisdiction, product/transaction descriptors and authorized compliance evidence.

**Outputs:** issue list, source-backed research brief, required human/legal review and unresolved jurisdictional assumptions.

**Forbidden:** providing legal certification, making final legal determinations, approving a regulated activity, changing terms or overriding a blocked compliance gate.

**Dependencies:** jurisdiction rules, qualified external counsel, owner decision and compliance evidence.

**Acceptance:** jurisdiction and source date are explicit; uncertainty is stated; no legal clearance is inferred from absence of a warning.

### 3.10 Independent Assurance Agent

**Purpose:** independently test whether important decisions and records satisfy defined invariants.

**Allowed inputs:** separately authorized read-only views, immutable task/approval evidence and source-ledger readbacks.

**Outputs:** reproducible check result, exceptions, severity, evidence references and recommended containment.

**Forbidden:** editing source records, approving the action it audits, sharing unrestricted admin credentials or suppressing its own failed check.

**Dependencies:** independent identity, append-only audit evidence and source-domain read APIs.

**Acceptance:** write attempts are denied; source evidence can be independently replayed; audit findings cannot be erased by the subject agent; separation-of-duties is tested.

### 3.11 Owner Executive Agent

**Purpose:** present owner-level portfolio status, risk, priorities and policy proposals.

**Allowed inputs:** owner-authorized project metrics, roadmap, risk register, architecture decisions and scoped financial summaries.

**Outputs:** decision briefs, prioritized proposals, variance reports and explicit approval requests.

**Forbidden:** treating owner identity as blanket execution consent, self-approving proposals, silently changing architecture/financial policy, deploying or publishing.

**Dependencies:** authenticated owner session, governance ledger, finance read models and independent assurance.

**Acceptance:** owner and AI-admin scopes remain distinct; proposals are immutable and approval-bound; no production change occurs from a report or recommendation.

### 3.12 Marketing and Growth Agent

**Purpose:** prepare content, campaign analysis and merchant growth recommendations.

**Allowed inputs:** merchant-approved brand assets, consented performance aggregates, approved product facts and platform connector permissions.

**Outputs:** draft content, campaign hypotheses, channel-specific asset requirements, performance analysis and experiment proposals.

**Forbidden:** publishing, spending, scraping, contacting users, making unverified product/financial/legal claims or using third-party content outside permission.

**Dependencies:** merchant consent, content policy, connector capability matrix and human review.

**Acceptance:** every outbound action requires a separate approved connector and review gate; ad spend has a separate cap/approval; source claims and asset rights are recorded.

### 3.13 Administrative and Technical Agent

**Purpose:** diagnose platform health, summarize operational telemetry and prepare maintenance proposals.

**Allowed inputs:** allow-listed operational metrics, build/test evidence, non-secret logs and repository metadata.

**Outputs:** incident classification, reproducible failure summaries, change proposals and test plans.

**Forbidden:** secret retrieval, production shell access, arbitrary SQL, permission changes, direct deployment or disabling security controls.

**Dependencies:** CI, observability, repository governance and incident policy.

**Acceptance:** secret redaction tests pass; diagnostic reads are scoped; proposed patches receive code review and exact-head CI before merge.

## 4. Coordination and dependency matrix

| Mission | Required specialist sequence | Parallelizable work | Hard gate |
|---|---|---|---|
| Customer product discovery | Customer → Catalog → Merchant public summary | Product attribute checks | Public projection only |
| Customer order explanation | Customer → Order/Fulfillment | Independent status evidence read | Customer ownership |
| Merchant listing preparation | Merchant → Catalog | Listing completeness and image/attribute checks | No canonical identity write |
| Merchant stockout assessment | Merchant → Inventory → Referral/Network explanation | Supplier evidence gathering | No stock or route mutation |
| Supplier onboarding preparation | Supplier → Legal/Compliance → Merchant review | Document completeness checks | No trust approval or commitment |
| Commission discrepancy review | Finance → Independent Assurance | Source-ledger reads by component | No settlement or ledger write |
| Growth campaign preparation | Marketing → Legal/Compliance review → Merchant approval | Draft variants and analytics | No publish or spend |
| Platform incident diagnosis | Technical → Independent Assurance | CI/log analysis | No production remediation without separate authorization |
| Owner policy proposal | Owner Executive → Legal/Finance/Assurance as applicable | Impact analysis | Human owner approval; no self-execution |

The orchestrator must reject dependency cycles, duplicate task IDs, mismatched tenant/resource scope and untrusted upstream results. Parallel tasks are permitted only when their reads are independent or their domain explicitly supports concurrent execution. The final synthesis must preserve conflicting evidence rather than hide it.

## 5. Shared status and failure taxonomy

Use distinct states for queued, planned, running, waiting_for_human, succeeded, partially_succeeded, blocked, failed, cancelled, expired and outcome_unknown. A timeout is not equivalent to failure where a side effect may have occurred. An agent must not report succeeded until persisted evidence and any required readback exist.

Every failure includes a stable machine-readable reason, retryability classification, safe next action and evidence pointer. Retry requires the original idempotency identity for the same intent; a changed payload or resource version creates a new proposal and approval cycle.

## 6. Security and data classification

Classify data as public, tenant-private, personal, financial, security-sensitive or regulated. Each capability declares permitted classes and fields. Minimize payloads, redact secrets, avoid copying full personal records into task history and apply retention policy to prompts/results. Logs must not leak session cookies, access tokens, credentials, payment secrets or unnecessary phone/address data.

Agent prompt instructions are not security controls. Authorization, tenant filtering, field selection, validation and write restrictions must be enforced in trusted server/domain code and tested adversarially.

## 7. Acceptance catalogue

Before a specialist is marked implemented, provide:
1. Contract/schema validation and version compatibility tests.
2. Authenticated role and tenant isolation tests.
3. Negative tests for forbidden fields, resources, capabilities and actions.
4. Provenance, stale-data and result-limitation tests.
5. No-side-effect assertions for read/prepare modes.
6. Timeout, duplicate delivery, idempotency and recovery tests where applicable.
7. Independent audit and separation-of-duties tests for sensitive domains.
8. End-to-end journey evidence using disposable isolated fixtures.
9. Exact commit SHA and CI result; pending is not passing.
10. Documentation update to execution register and master plan with verified/untested boundary.

## 8. Implementation work packages

**W1 — Contract baseline:** normalize task/result envelopes and error taxonomy against existing ledgers; do not add a parallel task store.

**W2 — Specialist registry:** define metadata, capabilities, allowed roles, data classes, dependencies and output schemas; registry entries do not grant command authority.

**W3 — Mission planner:** build a deterministic dependency DAG validator, cycle detection, bounded fan-out, deadlines and cancellation semantics. Planner output is a proposal until persisted and authorized.

**W4 — Read/prepare adapters:** connect only existing domain read models and safe preparation functions. Add per-adapter tenant and no-write tests.

**W5 — Orchestration runtime:** execute bounded specialist tasks, persist provenance, aggregate partial results and expose blocked/waiting states. No generic server-function dispatch.

**W6 — Independent assurance:** separate read-only principal, independent source readback and append-only findings.

**W7 — First command candidate review:** only after W1–W6 and explicit owner approval, evaluate one low-impact domain command as a complete vertical slice. Candidate status is not authorization.

**W8 — Expansion:** review each command/domain separately, with fresh version checks, idempotency, atomic domain writer, audit, readback, recovery and exact-head adversarial CI.

## 9. Current state boundary

This document is a specification only. It does not establish that specialist runtimes, mission DAG execution, cross-agent messaging, independent assurance runtime, marketing connectors, supplier onboarding automation or command dispatch are implemented. The executable command registry remains empty. No source code, schema, migration, capability grant, financial ledger, payout, production binding, deployment or public publication is changed by this specification.
