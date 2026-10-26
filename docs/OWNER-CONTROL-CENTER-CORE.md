# SWENETR Owner Control Center — Core Architecture

Status: owner-approved foundation requirement, 2026-10-26.

## Purpose

The private Owner/Developer Control Center is a first-class system surface from the start, not a late-stage add-on. It has its own visual identity and is the future single point of oversight for SWENETR. The route and modules must remain extensible without rebuilding the authorization model.

## Authority model

- The verified project owner receives all ordinary application capabilities available through any supported login role, plus owner-only developer, configuration, review, and oversight capabilities.
- Owner privileges do not disable data-integrity constraints, immutable financial rules, idempotency, audit records, or safe transaction state machines.
- Owner authority is determined on the server from a trusted configured owner identity and authenticated session. Client role claims, route visibility, query parameters, and local storage are never authorization.
- Fail closed if owner identity or authentication context is missing, invalid, or ambiguous.
- Re-check authorization on every protected server operation, including reads, mutations, exports, wallet actions, and future integrations.
- High-risk changes should require explicit confirmation and create append-only audit records. Do not add a universal “bypass checks” mechanism.
- Keep Budget Surplus balances and entries private to the project owner through the developer interface. Ordinary admins, agents, merchants, customers, and referral participants cannot read them.

## Extensible module map

The owner shell should expose stable module boundaries and navigation for:
1. Overview and system health (only real, sourced measurements; no fabricated demo totals).
2. Identity, accounts, roles, and access review.
3. Commerce, orders, inventory, routing, and merchant systems.
4. Commission engine, component ledgers, TAHAWY precision, reconciliation, and audit/re-audit.
5. Separate financial ledgers and Budget Surplus, with strict owner-only server authorization.
6. Statistics, trends, operational reports, and export history.
7. AI agents, delegated responsibilities, approvals, and activity/audit history.
8. Integrations and configuration, including future e-wallet/payment providers.
9. Security events, failed authorization attempts, and configuration health.

A module may be visibly marked “not connected yet” until its real API, authorization, data contract, tests, and audit behavior exist. Do not present placeholders as live features.

## Project-owned commission-share exception control

- Provide a distinct opt-in setting in the private owner/developer interface for the project's own 50% commission share only.
- Default to disabled. Do not apply the exception automatically, and never expose the control to ordinary merchants, customers, referral participants, Association members, or non-owner admins.
- The exception may relax TAHAWY denomination/aggregation and SWENETR no-conversion/no-trading constraints only for the project-owned share. It does not change the commission split and must not affect other entitlements or Budget Surplus.
- Until a server-backed persisted setting, strict owner authorization, explicit confirmation, append-only audit event, idempotent operation semantics, and tests exist, render the control as visibly unavailable/disabled. A client-side checkbox must never itself authorize or perform a financial action.
- Enabling this policy setting does not by itself activate payment rails, wallet transfers, SWENETR issuance, or any payout. Actual movement remains separately gated by legal, accounting, reconciliation, and security review.

## Wallet/payment integration boundary

- Define provider-neutral server-side interfaces when wallet integration work begins; do not couple the owner UI to a single provider.
- Never store provider secrets, private keys, payment credentials, or webhook signing secrets in browser code or client-visible configuration.
- Verify provider callbacks server-side, validate idempotency and signatures, and record immutable transaction references and reconciliation results.
- No wallet provider, real-money transfer, or payout is considered enabled until credentials, legal/policy review, authorization tests, reconciliation, and failure/reversal handling are complete.

## Security requirements

- Authentication and owner authorization are separate checks.
- Server-side least privilege for non-owner users; owner-only scope is explicit and testable.
- Audit actor, action, target, timestamp, outcome, correlation/idempotency identifier, and relevant rule/configuration version without logging secrets.
- Protect against CSRF where applicable, replay, duplicate submission, IDOR, privilege escalation, stale sessions, and unsafe bulk exports.
- Rate-limit sensitive endpoints and avoid leaking whether protected records exist to unauthorized callers.
- Use secure session/cookie defaults and re-authentication/step-up confirmation for future high-risk operations when supported by the auth stack.
- Apply migrations additively, preserve existing commerce behavior, and test direct API calls as well as UI access.

## Design requirements

- Dedicated owner-only visual shell, distinct from customer and merchant interfaces, aligned with SWENETR brand.
- RTL-first Arabic presentation with mobile support, accessible keyboard navigation, clear loading/empty/error/denied states, and no sensitive values in unauthorized states.
- Navigation and panels are modular. Each module must define its data source, permissions, status, loading/error state, and audit requirements.
- Keep the first screen useful before all integrations exist: show the real status of connected modules and safe links to available modules.

## Acceptance gates

- An authenticated non-owner is denied on the server and cannot read protected data by direct API call.
- Missing owner configuration, missing session, and identity mismatch all fail closed.
- Owner can access ordinary application capabilities plus explicit owner modules without breaking tenant isolation or financial invariants.
- Sensitive reads, writes, exports, and future wallet actions have server authorization and auditable outcomes.
- Future modules can be added through defined server contracts without granting them implicit access to every ledger.
- UI never claims a module is active unless a real source and tested operation back it.
- No real-money payout or wallet transfer is enabled by the owner dashboard foundation alone.


## Owner decision: independent TAHAWY aggregation book vs Budget Surplus — 2026-10-26

- TAHAWY units explicitly selected for the future SWENETR path must be recorded in a dedicated aggregation financial book with exact TAHAWY quantity and original source amount/currency.
- This aggregation book is separate from Budget Surplus and all customer, merchant, commission, referral-tree, transaction-referral, and Association ledgers. It is not a wallet balance and does not establish cash custody, collateral, backing, or a redemption right.
- Existing `budget_surplus_tahawy_entries` records eligible/unearned TAHAWY disposition for surplus reasons defined by its schema. Do not repurpose this table as the aggregation book, and do not move aggregation amounts into it just because both are denominated in TAHAWY.
- Keep owner-only Budget Surplus access rules intact. The aggregation book must have its own data contract, server authorization, immutable source references, idempotency, reversal/reconciliation rules, and tests.
- Status: requirement documented; this is still a separate future aggregation-book workstream. Do not confuse the owner policy-setting migration with an aggregation-book schema or runtime implementation.


## Owner project-share exception persistence foundation — 2026-10-26

- Migration `0106_owner_policy_settings_audit.sql` adds a singleton `project_share_exception` setting with a disabled/version-zero default, plus an idempotency-keyed audit event table.
- Migration `0107_owner_policy_audit_state_guard.sql` requires each new audit event to match the setting's current enabled state and version before the event can be inserted.
- Database triggers reject audit updates/deletes, reject stale/fabricated audit events, and reject setting updates without a matching pre-inserted audit event, actor, before/after values, timestamp, and monotonic version in the same transaction.
- Schema tests cover the disabled default, unaudited update rejection, matching audited update, immutable audit rows, duplicate idempotency keys, and stale audit event rejection. The local D1 smoke harness checks the tables, guard triggers, and safe default.
- Runtime implementation now includes a server-side owner-only mutation endpoint, strict configured-owner identity check, explicit Arabic confirmation phrase, required reason, per-owner rate limit, idempotency-key replay/conflict handling, and a transactional audit-first setting update. Database triggers reject stale audit events and unaudited setting updates.
- The developer UI now reads the persisted setting and offers an explicit draft → reason → confirmation → save flow only after the owner-authorized server read succeeds. The checkbox itself only changes local draft state; the server handler is the authority.
- Worker RPC security tests cover unauthenticated/non-owner denial, owner enable/disable, idempotent replay, conflicting key reuse, atomic audit state/version changes, and unchanged financial ledger counts. The configured owner identity must still be protected as a server-only environment binding outside the test configuration.
- This setting changes policy metadata only. It does not transfer funds, issue SWENETR, convert balances, or bypass ledger controls; any actual financial movement remains separately gated by legal/accounting/security review.
- Remaining acceptance gates: full financial-path integration tests proving the flag can affect only the project-owned 50% share, concurrency/rollback verification for policy updates, and legal/accounting/security review before any financial action. The current flag is policy metadata only and is not consumed by a live payout, conversion, or commission-settlement path.
