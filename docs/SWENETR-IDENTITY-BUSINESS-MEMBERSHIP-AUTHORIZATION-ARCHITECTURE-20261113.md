# SWENETR — Identity, Business Membership & Authorization Architecture

**Document ID:** SWN-ARCH-CORE-004  
**Version:** 0.1.0  
**Date:** 2026-11-13  
**Status:** Target security/identity architecture proposal / owner review required  
**Parent:** SWN-ARCH-CORE-001 and SWN-ARCH-CORE-002

## 1. Purpose

Identity answers who authenticated. Business membership answers which organization or merchant workspace that person represents. Authorization answers which action that principal may perform on which resource, under which conditions. Legal/business verification answers whether an identity or organization has supplied the evidence required for a regulated or trust-sensitive capability.

These are separate questions. A successful login does not prove legal identity, business ownership, supplier status, or permission to access another merchant's records.

## 2. Source-confirmed baseline

The current initial commerce schema defines users with roles customer, merchant and supplier, and sessions linked to users. The server API derives the current user from the session cookie and database session row. The current Worker binding contract also includes protected owner/admin identity configuration. These are implementation facts, not a complete target role or business membership model.

Evidence:
- migrations/0002_commerce_core.sql
- src/lib/api/commerce.functions.ts
- src/lib/bindings.server.ts
- app.manifest.json

Current evidence does not establish a complete business-entity membership model, delegated staff permissions, multi-location access, legal verification lifecycle, or comprehensive endpoint-by-endpoint authorization acceptance.

## 3. Target identity model

### Principal types

- **Person account:** human authentication identity. A person can act as a customer and may also hold one or more merchant/business memberships.
- **Business entity:** legal or operational organization, separate from the login account. It may own locations, listings, inventory positions, contracts and provider connections.
- **Business membership:** explicit link between a person account and a business entity, with a scoped role and grant/revocation history.
- **Service principal:** a provider integration or internal service identity with narrowly scoped machine permissions. It is not a human user.
- **Agent principal:** an AI agent run acting under a human or platform delegation. It has no inherent rights; every action is bounded by delegated capabilities and policy.

### Identity and trust records

1. Account identity and authenticators.
2. Session and session lifecycle.
3. Person identity evidence, where required.
4. Business entity identity and jurisdiction.
5. Business verification case and evidence.
6. Membership and delegated authority.
7. Role/capability grant and revocation.
8. Consent and approval record.
9. Risk/step-up authentication requirement.
10. Audit record.

No verification field supplied by the client is authoritative. Verification state changes only through a reviewed evidence workflow.

## 4. Role and capability model

Roles are capability bundles, not proof of legal identity and not universal permission to every record.

| Principal / role | Typical permitted scope | Explicitly excluded by default |
|---|---|---|
| Customer / person | Own profile, own demand/orders, own consent and communication preferences | Merchant stock, other customers' personal data, owner accounting |
| Merchant operator | Own merchant workspace, own listings/inventory, orders assigned to that merchant, own operational notifications | Other merchants' records, platform-wide ledger, owner policy |
| Supplier / manufacturer / importer / farmer | Own supply offers, capacity, fulfillment tasks and agreed partner data | Customer private data beyond assigned transaction, other suppliers' stock |
| Business owner | Business profile, locations, memberships and delegated access within that entity | Other business entities and platform owner controls |
| Business manager | Only delegated business operations within assigned locations/resources | Ownership transfer, legal identity changes, platform financial controls |
| Business staff | Narrow assigned tasks such as inventory, order processing or customer support | Role grants, sensitive finance, unrelated customer data |
| Logistics/service partner | Assigned fulfillment or service tasks and minimum required delivery data | Merchant catalog administration, commission policy, unrelated orders |
| Platform owner | Explicit platform-wide governance and owner-only accounting/policy controls | Self-approval of sensitive actions without independent assurance |
| Platform support/admin | Narrow operational support scope with logged access and purpose | Automatic owner authority or unrestricted financial actions |
| AI agent | Delegated task-specific capability for one run and bounded resource set | Independent identity proof, policy changes, money movement, payouts or self-approval |

A person may have multiple roles through separate grants. A business may have multiple members. Do not force one permanent role into the account record as the complete authorization model.

## 5. Authorization decision model

Every protected command evaluates:

**principal + action + resource + scope + context + policy + evidence**

The evaluator must verify:
- The session is valid and the principal is active.
- The requested action is explicitly granted.
- The resource belongs to the selected person/business/tenant scope.
- The membership/grant is active and has not expired or been revoked.
- Required verification, consent, step-up authentication or owner approval is present.
- The action is permitted in the current jurisdiction and operational state.
- Any expected version, idempotency key and state precondition match.
- The decision and its evidence are recorded for sensitive operations.

Default is deny. UI route visibility is not authorization. Client-supplied user IDs, merchant IDs, owner flags, roles, balances, eligibility flags or verification claims are never authoritative.

### Scope hierarchy

- **Self:** one person's own profile, preferences, consent and customer records.
- **Resource:** a specific order, product, listing, inventory position or case explicitly assigned to the principal.
- **Business:** resources owned by a business entity and limited by membership role and location scope.
- **Partner transaction:** only the minimum data required for a specific agreed fulfillment/connector operation.
- **Platform:** platform-wide controls, available only through explicitly protected owner/admin capabilities and independent audit.

## 6. Sensitive action classes

| Class | Examples | Required control |
|---|---|---|
| Read-public | Public active listings and public aggregate counters | Public projection only; no private fields |
| Read-private | Own order, merchant inventory, customer contact/delivery details | Authenticated scoped read; data minimization |
| Operational write | Create/update own listing, update own inventory, accept assigned order | Scoped grant, precondition, idempotency where needed, audit |
| Trust-sensitive | Verify business, grant staff membership, change legal/business profile | Evidence workflow, step-up/owner review as policy requires, immutable decision record |
| Financial-sensitive | Commission policy, ledger, reserve, reversal, surplus, TAHAWY claim, settlement | Dedicated finance permission, source-specific invariant, independent review; no generic admin bypass |
| Platform-sensitive | Change platform policy, connector permissions, public publication, production configuration | Explicit owner authorization, dual/independent review where defined, release gate |
| Agent-executed | Any action performed through an AI tool | Inherits caller scope, explicit delegation, action-class restrictions, run log and verification |

## 7. Business verification lifecycle

The target model separates:
- submitted — evidence received but not validated;
- under_review — assigned for review;
- verified — required checks passed for the declared scope/jurisdiction;
- rejected — evidence failed, with reason and appeal path;
- expired — time-limited evidence is no longer valid;
- suspended — capability temporarily disabled due to risk or new evidence.

These are proposed verification-case states, not current user-role values. Verification applies to a defined capability and jurisdiction; it is not a universal badge that grants all business actions.

## 8. Delegation and agent authority

- Membership grants are explicit, scoped, time-bounded where appropriate, revocable, and auditable.
- Delegated staff cannot grant themselves broader authority.
- A business owner may delegate operational tasks but not transfer platform-owner powers.
- An AI agent receives a short-lived task capability derived from an authorized principal and policy. It cannot create a new principal or expand its own scope.
- Sensitive actions require human approval before execution and an independent post-action check where required.
- Emergency stop revokes or blocks agent execution without deleting prior run evidence.

## 9. Open decisions before contract freeze

1. Can one account hold multiple business memberships and multiple merchant workspaces? Proposed default: yes, with explicit active workspace selection.
2. Which legal documents and verification levels are required for each country and capability?
3. Which roles can accept/cancel/fulfill orders, and how do staff/location scopes constrain them?
4. Is support/admin a distinct role, a temporary capability grant, or both?
5. Which low-risk writes may be delegated to agents, and what are their autonomy ceilings?
6. Which sensitive actions require dual control versus owner-only approval plus independent audit?
7. How are account recovery, MFA, step-up authentication and compromised-session response handled?
8. What is the retention/deletion policy for identity documents, customer phone/address data and audit evidence?

## 10. Acceptance criteria for future implementation

- Authorization matrix covers every server command and every protected read.
- Tests prove cross-merchant, cross-business, cross-location and cross-customer access is denied.
- Role changes and membership revocation take effect server-side without trusting stale client state.
- Business verification claims cannot be self-supplied or escalated through client payloads.
- Owner-only controls fail closed when protected owner identity configuration is absent or mismatched.
- Agent calls cannot exceed delegated scope and cannot self-approve sensitive actions.
- Sensitive reads/writes produce audit evidence with actor, resource, purpose, policy version and correlation ID.
- Privacy tests prove only the minimum personal data is exposed to each role.

**No auth schema change, role expansion, runtime permission change, financial write, deployment or publication is authorized by this proposal.**
