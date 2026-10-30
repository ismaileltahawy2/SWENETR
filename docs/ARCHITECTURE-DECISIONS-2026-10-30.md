# SWENETR Architecture Decisions — 2026-10-30

Status: owner-approved direction; this record does not claim implementation.

## Product experience
- One adaptive SWENETR interface exposes capabilities according to a user's roles and permissions.
- One account may hold multiple roles and entity memberships; activities requiring approval remain inactive until approved.
- Preserve a simple, enjoyable customer shopping journey; administrative complexity belongs in role-specific workspaces.
- AI agents are restricted to simulation/advisory use in this phase; they do not execute transactions or move funds.

## Identity and access
- Central identity supports email and phone sign-in, extensible additional methods, MFA, session/device management, secure recovery and revocation.
- Authentication is separate from personal identity, business verification and legal registration.
- Apply risk-based rate limiting, suspicious-activity detection, step-up checks, alerts, temporary suspension and safe appeal/recovery.
- Verify individuals, merchants, suppliers, companies and branches according to risk and requested permissions, with automated and human review.
- Central hierarchical authorization combines roles with fine-grained permissions scoped to account, entity, branch or department.

## Data and integration
- Start with a central relational data platform and logical domains for identity, entities, commerce, orders, inventory, finance and commissions.
- Define domain ownership and access boundaries so a domain can be extracted later without redesigning the whole system.
- Use versioned APIs plus domain events; support asynchronous processing, correlation IDs, idempotency, safe retries and observable outcomes.
- Use atomic transactions within one database boundary and Saga-style orchestration for multi-domain operations, with explicit states, compensation and reconciliation.
- Preserve order, inventory and financial consistency; keep entitlement and payout gates fail-closed until evidence and policy are approved.

## Assurance and resilience
- Central append-only audit records capture actor, time, source, action, target, before/after values and correlation ID.
- Restrict audit search/export by permission and apply legally reviewed retention.
- Encrypt backups, isolate recovery copies, support point-in-time recovery where available, and test restoration.
- Define RTO/RPO per domain from business impact.
- Collect structured logs, metrics and traces; alert on service degradation and redact sensitive values.

## Delivery order
1. Stabilize current commerce/commission integrity work and reconcile stacked branches.
2. Inventory existing login/session code; define canonical account, role, entity and membership relationships.
3. Implement scoped authorization and migrate server handlers with cross-entity/branch negative tests.
4. Implement staged verification, evidence expiry, review and appeal workflows.
5. Define domain ownership, API/event contracts, idempotency, retry and reconciliation boundaries.
6. Add audit coverage, observability and sensitive-data redaction.
7. Establish encrypted backups, restore drills and per-domain RTO/RPO.

## Deferred or prohibited in this phase
- No broad microservice split, autonomous agent execution, payout activation, public deployment, or paid provider commitment without the required owner approval and release/legal gates.

## Evidence rules
Approved decisions are requirements, not proof of code. Report implementation, tests, CI, provider smoke checks and production acceptance as separate evidence states. Never mark work tested without the exact successful command/commit evidence.
