# SWENETR Architecture Roadmap

**Status:** Planning baseline; no implementation status is implied.  
**Authority:** docs/architecture/CONTROL-PLANE.md

## Priority rules

- Foundational dependencies precede advanced features.
- Legal, security, privacy and financial controls are gates, not post-launch tasks.
- Every work package names its source decision, dependencies, acceptance criteria, owner approval, tests and evidence status.
- Parallel work is allowed only across independent bounded contexts with agreed shared contracts.
- Roadmap completion alone never authorizes launch, deployment or financial activation.

## Ordered roadmap

| Priority | Workstream | Required outcome | Depends on | Exit evidence |
|---|---|---|---|---|
| P0 | Source-of-truth and repository integrity | Canonical index, document ownership, source migration inventory and evidence map | Repository access | Exact file/commit map and unresolved gaps |
| P0 | Legal/regulatory and trust boundaries | Country activity classification, no-custody boundary, provider responsibilities, consent/privacy/consumer/tax checklist | Business model | Professional review plan and blocked activities |
| P1 | Identity and scoped authorization | Authentication, roles, scoped permissions, verification and consent | P0 | API/data contracts and negative authorization tests |
| P1 | Business entities | Merchant/supplier/entity membership, branches and delegated authority | Identity | Role and authority lifecycle tests |
| P1 | Product identity and currency | Exact product identity, immutable currency definitions and listing snapshots | Identity, entities | Precision/version invariants and migration evidence |
| P1 | Inventory | Stock ledger, reservations, idempotent adjustments and availability | Product identity | Concurrency, replay and rollback acceptance |
| P1 | Channels | Store/POS/online/QR/barcode over one product and inventory identity | Product, inventory | Cross-channel consistency tests |
| P1 | Orders | Immutable order snapshots, lifecycle, cancellation and party permissions | Identity, product, inventory | Atomic order/cancellation acceptance |
| P1 | Fulfillment and alternative routing | Sequential merchant route, stockout evidence, bounded reroutes and route snapshots | Orders, inventory | Route conservation, eligibility and replay tests |
| P1 | Commission and canonical journal | Versioned payer/destination snapshots, isolated pools, pending holds, canonical journal and read-only reconciliation | Orders, fulfillment, approved policy | Exact arithmetic, idempotency, reversals and populated-DB acceptance |
| P1 | Security, audit and observability | Threat model, least privilege, immutable audit, recovery and incident evidence | All write domains | Negative tests, audit coverage and recovery drills |
| P2 | Customer and merchant experiences | Role-specific journeys, responsive accessible UI and localization | Stable domain contracts | Journey acceptance and design QA |
| P2 | Owner control plane | Protected governance UI, policy versions, approvals, audit and financial read models | Authorization, journal, audit | Owner-only tests; no direct balance mutation |
| P2 | AI agent orchestration | Bounded runtime, task lifecycle, capability registry, approvals, recovery and independent audit | Stable APIs and security | Scope-escape tests and human approval enforcement |
| P3 | Supplier network and expanded business capabilities | Supplier discovery, sourcing and business workflows | Merchant/entity foundations | Trust and fulfillment acceptance |
| P3 | AI evolution and experimentation | Suggest/prepare/test/approve/controlled-execution loop | Stable agents and governance | Sandboxed experiments and explicit approvals |
| P4 | Customer AI, Buy Anywhere and C2C | Customer discovery/purchasing and person-to-person marketplace | Commerce, identity, settlement and legal gates | Separate legal, fraud, trust and fulfillment acceptance |
| P4 | Country expansion and future digital concepts | Country adapters and future regulated/digital capabilities | Country legal review and owner approval | Per-country authorization; no inferred approval |

## Parallelization policy

Parallel packages proceed only when contracts and dependencies are stable. Candidate tracks:
- identity and business entity architecture;
- product/catalog/currency and inventory;
- order journey and alternative routing;
- canonical journal and financial policy documentation;
- UI design system and role-specific journeys;
- agent governance and audit.

A dependency owner publishes the contract before downstream implementation. A changed shared invariant returns affected packages to impact analysis.

## Required work-package template

Each package records: ID, title, bounded context, accountable owner, source decision/version, objective/non-goals, dependencies/blockers, API/event/data contracts, security/privacy/legal/financial impact, UI/journey impact, migration/rollback, acceptance criteria/tests, implementation commits, exact test/environment evidence and status.

## Immediate next slices

1. Publish the source-of-truth index and document ownership map.
2. Build traceability from approved decisions to domain docs, roadmap packages, UI journeys and tests.
3. Audit architecture claims against source migration status: documented, implemented, tested or blocked.
4. Define the AI capability/approval matrix and sensitive-action boundary.
5. Create customer/merchant/owner journey maps from the same domain contracts.
