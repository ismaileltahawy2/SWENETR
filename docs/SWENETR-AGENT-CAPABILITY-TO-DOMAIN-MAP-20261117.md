# SWENETR — Agent Capability-to-Domain Command Map
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Parent:** `AI-AGENT-PLATFORM-ARCHITECTURE-20261115.md`  
**Status:** Capability architecture and current integration inventory. No new agent was activated and no domain adapter was created by this document.

## 1. Governing rule

## 0A. Source applicability

This map describes the GitHub branch's agent control plane and a proposed target integration contract. The primary Trade source inspected at commit `7ae6d363287fcc5c0c81b4484eb39532dc918ba7` has no corresponding complete agent runtime. Agent UI, migrations, missions and credential operations are not evidenced in Trade. Do not treat GitHub agent capabilities as live in Trade or port them into Trade before source parity, security and isolated runtime gates pass.



The agent platform is a control plane, not a second commerce system. It owns agent identity, capability grants, missions/tasks, dispatch, leases, effect intents, approvals, execution evidence, verification, reconciliation and agent audit.

Each business domain remains authoritative for its own data and commands. An agent may read an approved projection, recommend, prepare a proposal or request approval. A state-changing effect must pass through a typed, server-only command owned by the target domain. Agent services must not:
- write commerce/finance tables directly;
- call browser server functions by fabricating a client session;
- supply caller-selected owner, merchant, beneficiary, price, stock, commission or destination identity;
- self-approve or upgrade their own capability/risk tier;
- treat a task/effect intent/approval as proof that a domain action committed.

## 2. Shared control-plane capabilities observed

| Capability layer | Current source evidence | Status / boundary |
|---|---|---|
| Agent registry and lifecycle | `agent_registry`, owner overview/draft/lifecycle APIs, `/agents` | Present in repository; owner-only. Draft/active lifecycle is not proof an operational specialist is connected. |
| Capability registry and grants | `agent_capability_definitions`, grants, policy decisions, grant issue/revoke APIs | Present; exact tenant/resource/operation scope and policy version are required. No broad role grants. |
| Workload/verifier identity | Workload authentication, verifier registry, credential provision/revoke services, secret envelope stores | Present as code/schema; production secret-store binding, provisioning and custody remain separate gates. |
| Mission/task runtime | Mission plan validator, persistent task graph, dispatch, leases, heartbeat, completion/failure/recovery, result vault | Present as server-only primitives; not a fully exposed autonomous orchestrator. |
| Approval and human review | Owner effect approvals, tenant-scoped reviewer grants, reviewer queue/detail and task reconciliation review | Present. Task review is read-only in the UI; effect approval and task reconciliation are distinct workflows. |
| Effect intent/execution | Prepare/read/authorize/begin/recover/verify/reconcile effect services and append-only evidence | Foundation present. Generic effect intent is not an external domain adapter. |
| Independent verification | Trusted verifier registry/credentials and evidence independence guards | Present as architecture/schema/service primitives; provider-specific verification coverage remains gated. |
| Credential quarantine | Workload/verifier secret quarantine, leases, retry and audit | Present; scheduler is disabled and provider/hosted D1 rehearsal remains open. |
| UI | `/agents`, `/agent-approvals` | Owner control-plane and reviewer surfaces exist; no public agent marketplace or general mission dispatch UI is established. |

The current agent API export list is primarily registry, grant, approval, reviewer, notification, health and credential administration. It does not expose a general browser-facing mission creation/dispatch/execute API. Internal mission/task services exist but must remain behind authenticated server orchestration.

## 3. Agent family capability matrix

The agent families below are the target shared-platform roles specified in the platform architecture. A family is not an implementation claim.

| Agent family | Allowed read / prepare capability | Domain command owner | Prohibited autonomous effects |
|---|---|---|---|
| Executive Orchestrator | Decompose approved objectives, create dependency plans, delegate within parent scope, summarize evidence | Agent runtime owns mission/task orchestration | Grant authority, approve reserved actions, write any commerce/finance ledger |
| Architecture & Product | Read source inventory, domain map, tests and change-impact evidence; prepare versioned proposals | Architecture/governance owner | Change approved policy/vision, claim implementation without evidence, deploy |
| Commerce Orchestrator | Read public product/merchant projections; compare offers; prepare order/route options | Product, Order and Route contexts | Commit checkout, change price/stock, fulfill/cancel an order, invent eligibility |
| Merchant Operations | Read own merchant dashboard/inventory/order projections; prepare listing/restock/order actions | Merchant/Product/Inventory/Order contexts | Cross-merchant access, change another merchant's stock, fabricate fulfillment, release funds |
| Supplier & Procurement | Prepare RFQs, supplier matching, availability comparison and purchase-order drafts | Supplier/Procurement context (not fully identified in current API/routes) | Supplier commitment, PO acceptance, payment or contract binding without human approval |
| Finance & Reconciliation | Read approved financial projections; compare ledgers; prepare discrepancy/compensation cases | Finance/Commission/TAHAWY contexts | Payout, reserve release, wallet transfer, FX settlement, direct ledger mutation |
| Referral & Association | Explain deterministic eligibility; read verified route/ancestry snapshots; prepare evidence | Referral/Association contexts | Change weighting, choose beneficiaries, bypass exact product/three-sale/route rules, post reward |
| Accounting & Audit | Independently reconcile source facts, check conservation, produce exception reports | Each source domain owns correction commands | Alter the facts being audited or approve own correction |
| Legal & Compliance | Research jurisdictional requirements, maintain obligations checklist, prepare qualified-review package | Owner/legal reviewer | Give final legal sign-off or activate a jurisdiction without qualified review |
| Trust, Safety & Fraud | Read scoped risk signals, detect anomalies, prepare cases | Identity/Risk/Support contexts | Unsupported accusations, automatic irreversible account sanctions or data disclosure |
| Customer & Merchant Support | Read only the requester's/merchant's authorized records; explain state; collect missing facts | Support/Order/Account contexts | Cross-account reads, alter identity/financial facts, promise payout or fulfillment |
| Growth & Marketing | Prepare campaign drafts, attribution analysis and content | Marketing/content publisher with separate approval | Public publish, paid placement, deceptive claim or unauthorized personal-data use |
| Knowledge & Research | Source-backed research, competitor monitoring, document synthesis and proposed knowledge updates | Knowledge governance | Promote unverified model output to approved policy memory |
| Reliability & Security | Read CI/build/test/dependency/permission evidence; prepare incident triage | CI/reliability/security control plane | Claim tests passed without exact evidence, disable controls or alter secrets outside approved custody |

## 4. Domain command contracts required before execution

| Target domain | Minimum server-only command/query contract | Required principal/approval binding | Current gap |
|---|---|---|---|
| Product/store | `getPublicProductProjection`, `getMerchantListing`, `prepareListingChange`, `commitListingChange` | Public read or exact merchant owner; owner approval for policy-wide changes | Current commerce functions exist, but no shared internal adapter contract is published. |
| Inventory | `readInventory`, `prepareRestock`, `commitRestock`, `reserveStockForOrder` | Merchant scope; order/stock transaction invariants | Restock API exists but the observed dashboard route does not import it; agent adapter absent. |
| Order | `readOrderProjection`, `prepareOrder`, `placeOrderFromUserConfirmation`, `transitionOrder` | Customer/merchant role and exact resource scope; explicit user confirmation for order placement | Current public UI calls `placeOrder`; no internal agent command is approved. Agent may prepare, not commit. |
| Route/stockout | `readRouteCandidates`, `prepareNextHop`, `commitRouteHop` | Merchant eligibility, exact product, order/customer consent and route policy | Commerce route functions exist; no agent adapter. |
| Commission/referral | `readCommissionSnapshot`, `previewReferralEvidence`, `prepareSettlementPlan` | Owner/finance scope; policy version and source evidence | Owner preview/prepare APIs exist; no autonomous financial write authority. |
| Association | `readAssociationEligibility`, `previewAssociationAllocation` | Exact canonical product and three fulfilled-sale evidence | Current helper/DB guards exist; no agent command. |
| TAHAWY | `readOwnAggregationStatus`, `requestSourceClaim`, `requestCompensation`, `approveCompensation` | Account owner for claim; separate configured owner for approval | Commerce API functions exist; no wallet/payout/issuance adapter. |
| Budget Surplus | `readOwnerBudgetSurplus`, future reason-bound posting command | Configured owner identity and separate approval | Read function exists; no agent posting permission. |
| Supplier/procurement | `searchVerifiedSuppliers`, `prepareRFQ`, `preparePurchaseOrder`, future `commitPurchaseOrder` | Buyer/business tenant and supplier acceptance; human approval for binding commitment | Supplier profile, verified supplier search and command surface not identified. |
| Notifications | `prepareNotification`, `deliverNotification`, `readOwnNotification` | Recipient scope, consent, channel permission | Notification records/read APIs exist; delivery providers/workers not established. |
| Public publishing | `preparePublication`, future `publishAfterApproval` | Owner/publisher grant, explicit public-release authorization | Public publishing remains blocked by project policy. |

These names are conceptual contracts, not existing exported functions. Do not implement them as wrappers that simply expose the current browser server-function context to an agent. Define a server-only service boundary with typed inputs and a principal/capability envelope first.

## 5. Risk tier to autonomy policy

| Tier | Permitted autonomy | Examples | Gate |
|---|---|---|---|
| R0 | Autonomous read of public/low-sensitivity projections | Public product search, public statistics | Public allowlist and rate limits |
| R1 | Scoped private read | Own merchant dashboard or own account status | Authenticated principal, exact tenant/resource scope and audit |
| R2 | Reversible preparation only | Draft listing, RFQ, order/route proposal, reconciliation case | No external commitment; explicit draft state |
| R3 | Bounded reversible domain write | A future merchant-scoped restock or internal notification | Live capability, resource scope, idempotency and verified postcondition; approval according to policy |
| R4 | Material or externally binding action | Place order, accept supplier terms, mass customer communication | Explicit human confirmation/approval plus domain validation |
| R5 | Reserved/high-impact action | Commission policy, legal activation, payout/release, custody, public launch, irreversible deletion | Direct owner authority and independent review; disabled until separately approved |

The maximum impact of the combined action determines the tier. An agent cannot downgrade its own action by splitting it into smaller tasks.

## 6. Cross-domain effect protocol

Every effect must pass these stages:

1. **Read:** retrieve an allowlisted, tenant-scoped projection from the domain.
2. **Prepare:** produce typed intent, exact target, payload hash, idempotency key, expected postcondition and expiry.
3. **Authorize:** revalidate workload identity, capability, resource scope, policy version, parent mission, approval and current domain preconditions.
4. **Execute:** invoke only the owning domain's server-only command; the domain performs its own final validation and atomic write.
5. **Verify:** independent readback checks the persisted business fact and exact postcondition.
6. **Reconcile:** ambiguous outcomes remain `outcome_unknown` until authoritative evidence resolves them; never blindly retry.
7. **Close/escalate:** persist result evidence, audit correlation, costs and unresolved items.

Agent control-plane audit proves who requested/prepared/executed an effect. Domain audit proves what business fact actually changed. Both are required and correlated.

## 7. Current implementation and non-claims

**Present in the repository:** a shared agent registry/policy/capability model; persistent mission/task/dependency primitives; dispatch and execution leases; approval/reviewer grants; effect intent and execution evidence; trusted verifier primitives; reconciliation snapshots; credential envelope and quarantine controls; owner/reviewer UI.

**Not established by this inventory:** a set of operational specialist agents, a live autonomous orchestration trigger, production workload identities/grants, provider-specific external effects, commerce/finance domain adapters, public supplier/procurement integration, payout or settlement execution, or production secret custody/hosted D1 acceptance.

**Feature safety:** scheduled secret cleanup remains disabled. The agent platform must not be treated as permission to activate any background job, public route, financial action or provider connection.

## 8. Next execution sequence

1. Publish a canonical capability registry catalog with resource/operation/data classification and risk tier.
2. Classify every current agent API export and internal service by principal, scope, tables touched, audit event and test.
3. Define the first internal server-only domain adapter contract for read-only commerce projections.
4. Prove that no agent service imports or writes commerce/finance tables directly.
5. Add a read-only commerce discovery agent and independent audit agent only after those gates.
6. Add reversible merchant operations only after scoped command tests and explicit approval policy.
7. Defer supplier/procurement, finance writes, customer communications at scale and public publishing to later owner-approved phases.

**No agent was activated, no production capability grant was issued, no domain adapter or provider integration was created, and no financial state was changed by this document.**


## 9. Agent control-plane API export and authority inventory

The current `src/lib/api/agent-control-plane.functions.ts` exposes 27 server functions. The source derives owner identity through a session token joined to the protected `SWENETR_OWNER_USER_ID` binding; reviewer actions derive the authenticated session and then enforce an exact live reviewer grant. These helpers are distinct from the commerce module's `currentUser()` helper.

### Owner-only exports

- `getAgentControlPlaneOverview` — read-only registry, workload, grant, decision, approval and audit summary.
- `createAgentDraft`, `createCapabilityDraft` — create inert definitions.
- `changeAgentLifecycle`, `changeCapabilityStatus` — lifecycle changes with audit.
- `issueAgentCapabilityGrant`, `revokeAgentCapabilityGrant` — exact workload/capability/resource/tenant grant lifecycle.
- `decideOwnerAgentEffectApproval`, `revokeOwnerAgentEffectApproval` — owner decision and revocation for owner-class effects.
- `grantAgentHumanReviewer`, `revokeAgentHumanReviewerGrant`, `listAgentHumanReviewerGrants` — reviewer authority administration.
- `getAgentRuntimeHealth` — owner-only runtime health summary.
- `revokeAgentWorkloadCredential`, `revokeAgentVerifierCredential`, `provisionAgentVerifierCredential` — credential lifecycle; sensitive mutations include same-origin request validation.
- `listAgentVerifierSecretQuarantine`, `retryAgentVerifierSecretQuarantineCleanup` — verifier quarantine visibility/retry.
- `inspectAgentEnvelopeRootKeyRetirementStatus`, `listConfiguredAgentEnvelopeRetiringRootKeyIds` — root-key retirement metadata/inspection only.

### Reviewer-scoped exports

- `decideHumanAgentEffectApproval` — decision only under exact live reviewer grant and scope.
- `listHumanAgentApprovalQueue`, `readHumanAgentApprovalDetail` — scoped effect approval queue/detail.
- `listMyAgentReviewNotifications`, `markMyAgentReviewNotificationRead` — own reviewer notifications.
- `listMyAgentTaskReviewInbox`, `readMyAgentTaskReviewDetail` — scoped, read-only task reconciliation review.

### Security/architecture interpretation

- Owner authentication is not a client role flag: the helper joins the current session token to the configured owner user ID.
- Reviewer authority is not a general user permission: the handler must match the active reviewer grant to the exact tenant/mission/task/effect scope.
- The control-plane API writes agent registry, grant, approval, reviewer, notification, credential/quarantine and audit records. No commerce order, inventory, commission or beneficiary ledger writer is exposed here.
- The 27 exports do not include a general mission creation/dispatch/execute endpoint. Internal mission/task primitives are not thereby exposed as a complete autonomous runtime.
- The explicit same-origin helper is used by sensitive credential lifecycle operations. The complete state-changing export set still requires a framework-level CSRF/origin/session audit; this inventory does not infer either a vulnerability or complete protection from helper names alone.
- The owner UI can manage registry/capabilities/credentials and review status; it does not authorize production provider actions, payout, public release or domain writes.

**Remaining work:** for each export, record exact Zod schema, session/owner/reviewer helper, same-origin behavior, capability scope, SQL write set, D1 batch atomicity, audit correlation, failure result and test environment.
