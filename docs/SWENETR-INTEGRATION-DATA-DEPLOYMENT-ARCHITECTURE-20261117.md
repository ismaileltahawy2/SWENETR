# SWENETR — Integration, Data and Deployment Architecture
**Date:** 2026-11-17  
**Branch:** `fix/commission-reserve-terminal-states`  
**Status:** Current repository configuration inventory and target integration gates. No external provider or production resource was activated.

## 1. Runtime topology

## 0A. Source applicability

This is the GitHub working branch's runtime/configuration inventory and a target topology. It is not evidence that the primary SWENETR Trade Worker has the same bindings, secrets, schedules, migrations or integrations. Trade's hosting identity and live D1 lineage remain separate. The [source parity register](./SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md) governs any future port/migration planning.



Observed repository configuration:
- Application: TanStack Start, React and TypeScript.
- Build/runtime: Vite with Cloudflare Vite plugin and Wrangler; Worker SSR output is the intended Cloudflare runtime artifact.
- Database: D1 declared in `app.manifest.json` (`db: true`).
- Optional infrastructure: `r2: false`, `kv: false`, `durableObject: null`.
- `wrangler.jsonc` identifies itself as local build/dev configuration and contains placeholder app/resource identity. It is not the authoritative production deployment configuration.
- `package.json` has separate build, Cloudflare build, test, local D1 smoke, Worker RPC security and transport-check scripts.
- The current working branch contains 234 numbered SQL migration files (highest observed prefix 0246); the migration tree is not the same thing as an applied hosted D1 ledger.

**Target topology (not provisioned):**

```text
Browser / Mobile Web
        |
        v
TanStack Start Routes + Server Functions
        |
        v
Cloudflare Worker (server-side identity, policy, domain commands)
        |
        +-----------------------------+
        |                             |
        v                             v
      D1 Database              Provider Adapters
  migrations / ledgers       (allowlisted, scoped)
        |                             |
        v                             v
  Read models / audit          CBE display source
  idempotency / leases         future suppliers, shipping,
                               payments, email/push (not connected)

Agent Control Plane
        |
        v
Typed server-only domain command adapters
        |
        +--> Commerce / Finance / Support / Supplier contexts
```

The diagram is a target. It does not imply the Worker, D1 or provider accounts are deployed or production-bound.

## 2. Connector and capability register

| Integration | Current repository evidence | Allowed intended scope | Current status / gate |
|---|---|---|---|
| Cloudflare Workers | Cloudflare Vite/Wrangler toolchain and Worker build/test harness | SSR and server-side domain functions | Build/toolchain present; production Worker deployment/configuration not verified or authorized. |
| Cloudflare D1 | `app.manifest.json` declares D1; local D1 migration and Worker/RPC test scripts | Authoritative transactional store for orders, ledgers, agent runtime and audit | Local test harness evidence exists; hosted/production D1 schema, concurrency and binding state unverified. |
| R2 | `app.manifest.json` sets false | Future object storage only after retention/data-classification design | Not declared/provisioned. |
| KV | `app.manifest.json` sets false | Future cache/config only; not counters, locks or transactional state | Not declared/provisioned. |
| Durable Objects | `app.manifest.json` null | Future coordination only if a proven requirement exists | Not declared/provisioned. |
| CBE official exchange rates | Isolated read-only provider/parser/rate-selection/freshness/display arithmetic | Indicative product-price display only, explicitly selected; source freshness max four Egypt-local calendar days | Provider primitive exists; no customer-facing quote serving/storefront activation established. Never use for financial ledgers. |
| Payment collection | No active payment provider integration identified | Future separately authorized collection workflow | Not implemented/connected; no receivable collection or payment settlement. |
| Shipping/delivery | No live shipping API integration identified | Future shipment quotes, labels and delivery evidence | Not implemented/connected. |
| Supplier/manufacturer systems | No verified supplier connector or supplier onboarding API surface identified | Future verified supplier availability/RFQ/PO preparation | Not implemented/connected. |
| Email/SMS/push | Notification tables and in-app read APIs exist | Future consented delivery adapters | Database notification records exist; external delivery providers/workers not established. |
| POS/barcode/QR | Product/store code concepts in product vision; no complete external POS integration identified | Future Store OS channel adapters | Planned; not an active connector contract. |
| Higgsfield hosting/platform | Historical builder deployment and platform-generated binding model documented | Existing source/hosting provenance and source parity | Historical 401/access and source-parity issues remain documented; do not infer public accessibility or parity from old deployment status. |

Every connector must have a capability record covering official API/contract, account ownership, required scopes, data classification, consent, rate limits, cost, idempotency, timeout, retries, provider idempotency, failure/readback semantics, audit and revocation. No connector is enabled merely because its adapter can be compiled.

## 3. Data and trust boundaries

### 3.1 Browser boundary
- Browser receives only allowlisted projections and may submit untrusted command input.
- Client-supplied account, merchant, owner, beneficiary, amount, policy version, tenant, destination or authorization flag is never authoritative.
- Sensitive customer/merchant fields are minimized and scoped to the current principal.

### 3.2 Worker/server boundary
- Derive the human/service/agent principal from authenticated server context.
- Resolve tenant/resource ownership and policy version server-side.
- Revalidate material state immediately before each write.
- Keep secrets and root-key material in server-only bindings/providers; never in Vite client environment, repository files, logs, audit payloads or browser storage.

### 3.3 D1 boundary
- Domain command owns the atomic batch and its invariant checks.
- Migrations are forward-only; preserve historical filenames, numeric-prefix collisions and trigger dependencies.
- Local SQLite/D1 adapter behavior is not proof of hosted D1 isolation/transaction semantics.
- D1 leases are appropriate only for the defined same-database coordination contract; an expiring lease does not guarantee exactly-once external effects.
- For external provider calls, persist an effect intent/outbox record, call the provider with stable idempotency identity, then reconcile authoritative provider state. Do not hold a D1 transaction open across an external network call.

### 3.4 Provider boundary
- Each provider adapter receives the minimum typed data required for its capability.
- Redirects, hostnames, TLS, response size, schema, freshness, signature/authentication and error codes must be validated.
- Provider content is untrusted data; it cannot change policy, tenant, role or capability.
- Store source references/hashes and sanitized result metadata; do not persist secrets or unnecessary personal data.

## 4. Migration and release architecture

Current structural baseline:
- 234 migration files; highest observed filename prefix 0246.
- Commerce/finance schema spans early commerce migrations through V3/TAHAWY/FX boundaries.
- Agent control-plane schema begins at 0185 and extends through credential quarantine/leases at 0244.
- Migrations 0245 and 0246 are cross-context notification and referral-reserve guard changes.
- Duplicate numeric prefixes and historical gaps exist; do not renumber or rename applied migration history to make it look sequential.
- Migration ownership must be assigned by SQL objects/triggers and domain invariant, not filename prefix alone.

Required release sequence:
1. Verify exact source/ref and branch provenance.
2. Run clean migration chain against isolated local D1.
3. Run populated pre-migration compatibility fixtures for legacy orders, allocations, reserves, rewards, TAHAWY claims and agent records.
4. Run authenticated local Worker/RPC end-to-end tests with synthetic data.
5. Provision a distinct staging D1 in a separately authorized account; never reuse Higgsfield preview/production shared D1.
6. Apply and verify migrations in staging with backup/restore and rollback rehearsal.
7. Validate generated Worker config, bindings, secret names, origin/session/CSP and public/private route behavior.
8. Run role-based journeys and security/financial acceptance.
9. Obtain explicit owner release authorization before public exposure, DNS, production migration or production configuration changes.

## 5. Secret and key custody

The agent credential architecture includes envelope encryption, workload/verifier secret references, root-key retirement inspection and cleanup quarantine. The root-key recovery runbook is explicitly operational design only; no provider-specific backup/restore or production custody drill is evidenced.

Before production credential use:
- choose a provider with documented supported backup and recovery;
- run isolated non-production restore drills for both workload and verifier envelopes;
- prove coordinated D1 + root-key restore;
- verify two-person custody/review, access revocation and incident response;
- rehearse writer drain and key rotation;
- keep production binding/activation behind explicit owner approval.

A D1 backup without its corresponding root-key recovery path is not a complete credential backup.

## 6. Observability and operations

Required operational model:
- Correlate request, principal, tenant, mission/task, dispatch, lease, effect, domain command, provider call, audit event and reconciliation case.
- Track latency, retry count, provider result class, cost, stale/unknown outcomes and security denials.
- Never log passwords, bearer tokens, root keys, raw credential material or unnecessary customer PII.
- Define retention, redaction, access review, incident severity, backup/restore, rollback and recovery owner.
- Distinguish application logs and dashboards from authoritative domain records; dashboards are projections, not write authority.
- Define budget/cost ceilings before adding paid providers or background schedules. Prefer free/local tools but do not treat provider free tiers as permanent service guarantees.

## 7. Current external-operation gates

| Operation | Current status |
|---|---|
| Local build/test and local D1 harness | Repository scripts/tests exist; exact per-commit evidence must be checked |
| Hosted D1 migration / concurrency | Unverified; requires isolated staging and authorization |
| Production Worker deploy | Not verified / not authorized |
| Production secrets/root keys | Not verified; recovery runbook not executed |
| Cron/scheduled mission or secret cleanup | Not enabled; scheduler metadata/configuration and hosted rehearsal remain open |
| Payment collection/payout/settlement | Not enabled / not authorized |
| CBE quote serving and converted product display | Not activated |
| Supplier/shipping/POS integrations | Not implemented/connected |
| Public release or DNS switch | Blocked until build/design/security/acceptance and explicit owner command |

## 8. Next execution order

1. Complete per-migration SQL ownership/dependency/trigger inventory.
2. Build a binding/configuration matrix from every `bindings.server.ts` access, with secret names only.
3. Map all external fetch/network calls and classify provider, data, redirect, timeout, idempotency and cost controls.
4. Complete local and populated migration evidence matrix; keep hosted D1 separate.
5. Specify the minimal isolated staging topology and backup/restore plan without provisioning it.
6. Finish agent effect/outbox and provider reconciliation contracts before any external write.
7. Complete root-key recovery rehearsal in a non-production provider account before production credential use.

**No account resource, Worker, D1 database, secret, provider integration, scheduled trigger, production deployment or financial operation was created or activated by this document.**
