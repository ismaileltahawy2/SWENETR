# SWENETR AI Agent Coverage Matrix — v1

**Status:** Proposed architecture extension for PR #4  
**Purpose:** Ensure SWENETR has sufficient functional agent coverage to manage, operate, monitor, and improve the whole project without confusing agent count with the number of separate AI models.

## Core rule: complete coverage, not maximum headcount

SWENETR should define specialist roles for each critical responsibility. Several roles may initially run on one model through a central orchestrator, provided that permissions, task contracts, audit trails, and independent checks remain separate. Split roles into separately deployed services only when scale, security, reliability, or independent review requires it.

A critical workflow is not production-ready until it has: a named owner, bounded permissions, an authoritative data/service source, a reviewer or deterministic guardrail, a failure path, an audit trail, and acceptance tests.

## Proposed agent roster

### A. Executive governance and platform operations

| ID | Role | Coverage |
|---|---|---|
| GOV-01 | Executive AI Office / General Manager | Cross-functional summaries, priorities, escalations; recommends but cannot override controls |
| ORCH-01 | Central Orchestrator | Task routing, context minimization, sequencing, timeout/retry rules |
| PLAN-01 | Project Planning & Delivery Agent | Roadmap, dependencies, milestones, blocked work, release readiness |
| ARCH-01 | Architecture & Integration Agent | Architecture consistency, interfaces, data contracts, dependency impact |
| DEV-01 | Software Engineering Agent | Implementation proposals, code changes, refactoring under repository workflow |
| QA-01 | Quality & Test Agent | Unit/integration/regression tests, acceptance criteria, test reports |
| REL-01 | Release & Reliability Agent | Staging checks, deployment readiness, rollback plan, uptime/error monitoring |
| OBS-01 | Observability & Incident Agent | Logs/metrics/alerts, incident triage, root-cause hypotheses and escalation |
| DOC-01 | Knowledge & Documentation Agent | Master project record, decision log, versioning, source/status preservation |

### B. Commerce and merchant operations

| ID | Role | Coverage |
|---|---|---|
| MERCH-01 | Merchant Operations Agent | Store setup, merchant workflows, operational exceptions |
| CATALOG-01 | Product & Catalog Agent | Product data quality, attributes, category mapping, duplicate detection |
| INV-01 | Inventory & Availability Agent | Stock consistency, reservations, low-stock alerts, availability evidence |
| ROUTE-01 | Alternative Sales Route Agent | Supplier/partner alternatives, route comparison, failed-route recovery |
| SUP-01 | Supplier & Procurement Agent | Supplier onboarding evidence, sourcing, offer freshness, procurement exceptions |
| ORDER-01 | Order Lifecycle Agent | State transitions, fulfillment coordination, cancellations and exception routing |
| FUL-01 | Fulfillment & Delivery Agent | Delivery options, dispatch milestones, late/failed delivery handling |
| CRM-01 | Customer Care & CRM Agent | Customer questions, case classification, communication drafts, escalation |
| GROW-01 | Marketing & Growth Agent | Campaign proposals, channel performance, attribution, merchant growth |
| CHANNEL-01 | Commerce Channel Integration Agent | Sync between POS, online store, and approved external sales channels |
| LAUNCH-01 | Local Brand Launchpad Agent | Early-stage brand readiness, launch checklist, catalog and market-fit guidance |
| MARKET-01 | Opportunity & Reverse Marketplace Agent | Match supply/demand opportunities and structured requests, subject to verification |

### C. Finance, risk, trust, and compliance

| ID | Role | Coverage |
|---|---|---|
| FIN-01 | Accounting & Reconciliation Agent | Sales, fees, commissions, settlement reconciliation, discrepancy reports |
| PRICING-01 | Pricing & Margin Analysis Agent | Cost/price comparisons and margin scenarios using deterministic calculation services |
| FRAUD-01 | Fraud & Abuse Detection Agent | Suspicious patterns, duplicate abuse, anomalous activity; flags, does not adjudicate alone |
| SEC-01 | Security & Privacy Agent | Least privilege, data exposure checks, secret handling, security alerts |
| ASSURE-01 | Independent Assurance & Review Agent | Cross-checks high-impact recommendations against evidence and policy |
| LEGAL-01 | Trade & Compliance Research Agent | Jurisdiction-specific research, source citations, uncertainty and counsel escalation |
| DISPUTE-01 | Disputes & Returns Agent | Evidence collection, policy-based case routing, fair review and escalation |
| ID-01 | Identity & Merchant Verification Agent | Verification workflow and expiry checks; final legal decisions remain with authorized processes |

### D. Intelligence, analytics, and user experience

| ID | Role | Coverage |
|---|---|---|
| DATA-01 | Data Quality & Analytics Agent | Metric definitions, data freshness, dashboards, trend summaries |
| SEARCH-01 | Search & Matching Agent | Product/merchant/supplier matching, relevance and duplicate checks |
| UX-01 | User Experience & Accessibility Agent | Role-based usability, mobile parity, language/accessibility checks |
| I18N-01 | Localization Agent | Global language support, translated UI consistency, locale-aware formatting |
| HELP-01 | User Guidance Agent | Contextual guidance for customers, merchants, suppliers, and business roles |
| RND-01 | Research & Innovation Agent | Evaluates proposed capabilities, feasibility, risks, and evidence before roadmap admission |

**Roster size:** 37 defined functional roles, including the central orchestrator and independent assurance. This is a coverage map, not a requirement to run 37 separate paid models or 37 always-on processes.

## Mandatory cross-cutting controls

1. **Identity and scope:** Every task inherits authenticated actor, role, tenant/store scope, and a narrowly defined allowed-action list. Prompts alone are not security controls.
2. **Deterministic authority:** Money, commissions, inventory counts, order states, identity verification status, and access permissions come from authoritative services—not free-form model output.
3. **Independent review:** The authoring agent cannot self-certify high-risk actions. Independent checks should use source records, deterministic validation, or separate review logic.
4. **Human approval:** Require the authorized approval path for refunds, financial movements, destructive actions, legal commitments, identity/permission changes, and customer-visible commitments where policy requires it.
5. **Auditability:** Record task/agent/version, evidence references, tool actions, policy decisions, approval, result, and error; minimize personal data and never log secrets.
6. **Safe degradation:** On tool failure, stale evidence, conflicting records, or uncertain policy, stop, preserve current state, and escalate.
7. **No hidden autonomy:** Agents do not create accounts, external commitments, integrations, deployments, or production data mutations outside explicit allow-listed workflows.
8. **Monitoring the monitors:** Track reviewer false negatives/positives, disagreement rates, tool failures, unauthorized-action denials, cost/latency, and incident recurrence. Review policy and test coverage periodically.
9. **Provider-neutral design:** Agent roles are logical boundaries. Model/provider choices can change without rewriting business rules.
10. **Role-based interface:** Present one coherent SWENETR interface per user role, not a confusing maze of individual chatbots.

## Coverage assurance checklist

For every critical capability in the product architecture, maintain a coverage record containing:
- capability and business owner;
- responsible agent role;
- authoritative data/service;
- allowed tools and prohibited actions;
- independent check / deterministic rule;
- approval requirements;
- failure and escalation route;
- privacy classification;
- tests and last verified result;
- current implementation status: proposed, designed, coded, tested, staging-verified, or production-verified.

Any critical capability without an owner or safe failure path is a coverage gap and blocks the corresponding production-readiness claim.

## Recommended implementation order

### Wave 0 — Guardrails and visibility
ORCH-01, SEC-01, ASSURE-01, QA-01, OBS-01, DOC-01, plus typed task/result contracts, policy enforcement, audit events, and test fixtures.

### Wave 1 — Core commerce workflow
ROUTE-01, ORDER-01, INV-01, SUP-01, CATALOG-01, FIN-01. Begin read-only and proposal-only; do not enable live order changes until authorization and acceptance tests pass.

### Wave 2 — Merchant and customer operations
MERCH-01, CRM-01, CHANNEL-01, FUL-01, PRICING-01, DATA-01, SEARCH-01.

### Wave 3 — Risk and expansion
FRAUD-01, ID-01, LEGAL-01, DISPUTE-01, GROW-01, LAUNCH-01, MARKET-01, UX-01, I18N-01, HELP-01.

### Wave 4 — Engineering and executive automation
GOV-01, PLAN-01, ARCH-01, DEV-01, REL-01, RND-01 and other advanced capabilities. Development agents must work through branches, reviews, tests, and explicit release gates; never self-deploy to production.

## Readiness definition

A role is **defined** when this document specifies its scope. It is **implemented** only when code exists. It is **tested** only when reproducible tests pass. It is **production-verified** only after end-to-end tests on the live system confirm behavior and monitoring is in place. Never use these statuses interchangeably.

## Relationship to project constraints

- Preserve the historical milestone “ولادة الفكرة واختيار الاسم” dated 1 October 2026.
- Start with free/available resources and avoid assuming a paid model or separate runtime per role.
- Do not claim all 37 roles are implemented or live.
- The current repository README says full application source migration from Higgsfield is incomplete; map real services and schema before connecting agents to production data.
- This file is an architecture proposal and does not authorize deployment, database mutation, or public-gallery publication.


## Detailed domain specifications

The following domain specification expands the merchant, accounting, and payment/financial transaction responsibilities into implementation-level roles, boundaries, workflows, and acceptance tests:

- [Merchant OS, Accounting, Payments & Financial Transactions Agents](./MERCHANT_OS_ACCOUNTING_PAYMENTS_AGENTS.md)

These detailed roles refine the 37-role coverage matrix; do not add the counts mechanically as if every role must become a separate AI model or deployed service. Reconcile role IDs and ownership in the implementation registry as code is introduced.
