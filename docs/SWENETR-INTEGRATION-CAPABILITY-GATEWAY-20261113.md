# SWENETR — Integration Capability Gateway Architecture

**Artifact:** CORE-07  
**Date:** 2026-11-13  
**Status:** DRAFT — target architecture; no connector activation is authorized  
**Depends on:** CORE-01 context boundaries; CORE-03 identity/authorization; CORE-05 financial boundaries; CORE-06 AI operating architecture.

## 1. Purpose

The integration gateway is the controlled boundary between SWENETR domain modules and external providers, channels, devices and data sources. It prevents provider-specific APIs, credentials and failure semantics from leaking into core commerce domains.

The gateway is not a generic unrestricted proxy. Each integration is a registered, typed capability with an explicit owner, purpose, data scope, consent basis, credential boundary, rate limit, jurisdiction status, failure policy and manual fallback.

## 2. Current evidence versus target design

The repository master plan records a full-stack TanStack Start application using Cloudflare Worker bindings and a live D1 database, and describes a candidate hosting migration. That does not prove that any external commerce, payment, AI, logistics, messaging or FX connector is currently active or approved.

No provider is treated as connected based only on product vision or documentation. A per-connector source/configuration inventory is required before implementation. This document does not create credentials, connect accounts, change hosting, or authorize production traffic.

## 3. Logical topology

Domain modules call internal capability contracts, never provider SDKs directly:

1. Domain module issues a typed request with actor, tenant, resource, purpose and correlation scope.
2. Gateway policy validates the caller, capability, consent, jurisdiction, data class and provider status.
3. Adapter translates the canonical request into provider-specific protocol.
4. Secret broker supplies narrowly scoped credentials at runtime; secrets are never returned to domain code or model context.
5. Provider response is normalized into a typed result with provenance, timestamps and provider request ID.
6. Gateway records an audit event and health/cost/latency metrics.
7. Domain module validates the response and commits its own domain transition.
8. On failure or unavailability, a declared fallback is used or the operation is rejected safely.

The gateway does not own orders, inventory, pricing, commissions, balances or settlement state.

## 4. Capability contract

Every connector capability must declare:

- stable capability ID and version;
- provider and adapter version;
- owning bounded context and accountable internal owner;
- operation and supported request/response schemas;
- permitted actor types, tenant scope and resource scope;
- purpose and required user/business consent;
- data classification and fields transmitted/received;
- jurisdiction, residency and legal review status;
- credential type, secret reference and rotation procedure;
- rate, concurrency, timeout and budget limits;
- idempotency and provider-side replay semantics;
- webhook signature and replay protection requirements, where applicable;
- error taxonomy, retry policy and circuit-breaker behavior;
- availability/health state and provider deprecation status;
- manual or alternate-provider fallback;
- audit fields and retention classification;
- test fixtures, sandbox evidence and production approval state.

Unknown or missing capability metadata means disabled.

## 5. Capability classes

| Class | Examples | Default posture |
|---|---|---|
| Commerce channels | POS, online storefront, QR/barcode, external marketplace | Read/propose until product, stock and order contracts are frozen |
| Communication | Email, SMS, push, support channels | Draft first; send only with consent, rate limits and approved templates |
| Logistics | Carrier quotes, shipment tracking, delivery events | Read/propose; domain validation before fulfillment transitions |
| AI/model providers | Text/image models, embeddings, classification | Provider-neutral adapter; data-classification gate; no mandatory paid provider |
| FX/reference data | Public currency reference rates | Display-only reference with source/time/provenance; never commission accounting input |
| Identity/trust | Verification providers and fraud signals | Evidence ingestion only; domain policy owns final status |
| Payment/financial rails | Payment processor, bank, payout provider | Disabled; separate legal, security, accounting and owner authorization gates |
| Analytics/export | Reporting destinations and data warehouses | Minimized, tenant-scoped export; explicit data-owner approval |

The list is a target taxonomy, not a claim of existing provider integration.

## 6. Credential and trust boundary

- Store secrets in a platform-approved secret facility; never in source control, client bundles, logs, task payloads or model prompts.
- Give each adapter a dedicated least-privilege credential; avoid shared all-purpose tokens.
- Resolve secrets only at execution time and only for the requested capability.
- Separate development, sandbox and production credentials and endpoints.
- Rotate/revoke credentials with recorded actor, reason and affected capabilities.
- Validate webhook signatures, timestamp windows and replay/idempotency identifiers.
- Treat all provider responses, webhooks, uploaded files and connector search results as untrusted input.
- Apply schema validation, size limits, content-type checks and domain-level validation before accepting external data.
- Never let a provider response grant a role, consent, owner status or financial entitlement.

## 7. Consent, privacy and jurisdiction

Before enabling a capability, record the lawful purpose, data controller/processor relationship where applicable, user/business consent requirements, data minimization, retention/deletion behavior, cross-border transfer implications and applicable jurisdiction.

Sensitive personal, financial, identity and private-message data must not be sent to an external provider by default. A data-classification policy and legal review must explicitly permit each field and purpose. Consent is scoped and revocable; revocation blocks future requests and triggers the declared provider-side deletion/retention process where available.

## 8. Reliability and cost controls

- Enforce per-provider, per-capability and per-tenant quotas.
- Use bounded connection/read timeouts and request budgets.
- Retry only transient, explicitly retryable failures; use idempotency keys for side-effecting requests.
- Do not blindly retry payment, shipment creation, message send or other uncertain side effects.
- Normalize provider errors without leaking credentials or private payloads.
- Use circuit breakers, health states and provider deprecation controls.
- Provide manual fallback or alternate provider where operationally meaningful.
- Record estimated/actual usage and cost; default to free/public sources where reliable and lawful.
- No paid provider or subscription is mandatory without explicit owner approval.

## 9. Provider lifecycle

Proposed states: proposed → security_review → legal_review → sandbox_only → approved_for_limited_use → enabled → degraded → suspended → retired.

Transitions require evidence and an accountable approver. Production enablement is a separate decision from adapter implementation. Emergency suspension must revoke capability dispatch while preserving audit history. Retiring a provider must include credential revocation, webhook shutdown, data-retention disposition and migration/fallback plan.

## 10. Manual fallback and graceful degradation

Every critical connector must document whether the business flow can:
- continue with manual operator input;
- use a second approved provider;
- remain read-only until service recovers;
- queue a retry safely;
- or fail closed without changing domain state.

A manual override is still authenticated, scoped, reason-coded and audited. It must not bypass exact-product identity, inventory reservation, order state, financial ledger or owner approval invariants.

## 11. Integration with AI agents

Agents may discover and invoke only capability IDs explicitly present in their task capability set. The gateway revalidates every invocation. Model-generated provider names, URLs, credentials or arbitrary tool arguments are not authority.

AI agents cannot:
- add or enable a connector;
- retrieve raw secrets;
- broaden tenant or data scope;
- approve a provider's legal/security status;
- execute financial-rail operations;
- disable audit, rate limits or circuit breakers.

CORE-06 autonomy tiers apply in addition to connector-specific gates; the stricter gate wins.

## 12. Acceptance gates before implementation

1. Inventory actual provider SDKs, environment bindings, webhook routes, secrets references and outbound network use in the current source.
2. Build a capability registry with disabled-by-default state and owner/context mapping.
3. Define canonical request/result/error contracts and adapter conformance tests.
4. Test secret non-disclosure, tenant isolation, consent revocation, signature validation and replay protection.
5. Test timeout, retry, idempotency, circuit-breaker, provider outage and manual fallback behavior.
6. Complete privacy, security, legal, jurisdiction and cost review for each connector.
7. Enable one bounded non-financial sandbox/read-only connector only after explicit approval.
8. Keep payment, payout and financial rails disabled until separate end-to-end legal/security/accounting approval.

## 13. Unresolved decisions

- Which first connector creates measurable value without expanding sensitive-data exposure?
- Which provider/data residency and cross-border transfer rules apply?
- Which secret-management facility is available in the selected hosting environment?
- What are the owner, legal approver and security approver for each capability class?
- What retention/deletion guarantees can each provider actually satisfy?
- Which critical flows require a second provider versus manual fallback?

## 14. Non-authorization statement

This artifact does not connect an external account, provision a secret, enable a provider, change hosting, send messages, ingest production webhooks, initiate payment, create payout, move money, deploy or publish SWENETR.
