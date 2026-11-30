# SWENETR Architecture Roadmap

**Status:** Dependency-ordered planning baseline with current workstream evidence  
**Authority:** docs/architecture/CONTROL-PLANE.md  
**Last reconciled:** 2026-11-30  
**Rule:** A roadmap item is not complete because it is documented or because a different branch passed CI.

## 1. Release gates

These gates apply before any public release or production financial behavior:

| Gate | Required evidence | Current disposition |
|---|---|---|
| Product/source parity | Complete source/config/binding migration from the current Higgsfield project; tracked-file and approved-feature comparison | **Open** — README still states full source migration is incomplete |
| Architecture and policy | Owner decisions mapped to canonical domain contracts; no unresolved active-policy contradictions | **In progress** — isolated architecture branch; vertical weighting implementation gap explicitly remains |
| Legal, provider and privacy | Jurisdiction-specific activity classification, contracts, licensed payment-provider roles, privacy/consumer/tax review | **Open** — design boundary documented; no professional clearance claimed |
| Security and authorization | Least privilege, scoped roles, abuse controls, secrets handling, audit and negative authorization tests | **Open** — must be verified on the final source head |
| D1 and migrations | Disposable isolated D1, ordered migration, rollback, interrupted migration and backup/restore evidence | **Open** — local emulator evidence is not equivalent to real isolated D1 acceptance |
| Runtime and platform | Worker SSR/build, HTTP/RPC security, currency runtime, anonymous/static access and auth journey | **Open** — hosted/environment acceptance is not established |
| Full test suite | Full Bun suite and workspace suites green on exact candidate head | **Open** — current feature head is red; Termux result absent |
| Device acceptance | Full requested device run with exact SHA, logs and exit code 0 | **Open** — Issue #215 has no posted runner result |
| UI/design readiness | Approved design system, complete Arabic/English journeys, responsive/accessibility checks and final design QA | **Open** — this architecture PR does not implement UI |
| Owner release command | Explicit owner command after all required gates | **Not authorized** |

## 2. Dependency-ordered work packages

| ID | Priority | Work package | Depends on | Exit criteria |
|---|---|---|---|---|
| ARCH-01 | P0 | Canonical policy and source-of-truth | Owner decisions and repository history | One index maps each active decision, superseded source, domain owner, implementation branch and evidence |
| ARCH-02 | P0 | Source migration and repository integrity | Repository access and source system | Full tracked-file/config/binding parity; every exception resolved or explicitly blocked |
| ARCH-03 | P0 | Legal, provider, trust and privacy boundaries | Business model and jurisdictions | Written role map for buyer/seller/platform/provider, no-custody boundary, consumer/privacy/tax and professional review |
| CORE-01 | P1 | Identity and scoped authorization | ARCH-01/02, ARCH-03 | Role lifecycle, tenant/ownership boundaries, consent and negative authorization tests |
| CORE-02 | P1 | Business entities and delegation | CORE-01 | Verified merchant/supplier entity, membership, branches, teams and delegation tests |
| CORE-03 | P1 | Product identity, store and currency | CORE-01/02 | Exact canonical identity/spec, merchant-approved price snapshot, currency definition/precision and history invariants |
| CORE-04 | P1 | Inventory and channels | CORE-03 | One stock/product identity across Store OS, POS, online, QR/barcode; atomic reservation and replay tests |
| CORE-05 | P1 | Orders and cancellation | CORE-01/03/04 | Immutable accepted-price/quantity facts; idempotent order; atomic full/partial cancellation and append-only adjustment |
| CORE-06 | P1 | Fulfillment and route network | CORE-05 | Sequential route evidence, stockout and restock episodes, merchant-only rerouting, route cap, retry/concurrency tests |
| FIN-01 | P1 | Commission engine and launch gate | CORE-05/06 and approved policy | One central engine; 2.5% basis; exact 1.25%/1.25% payer snapshot; gate-off/in-place activation guards |
| FIN-02 | P1 | Destination allocation and isolated pools | FIN-01 and owner-approved rules | 50/10/20/20 conservation; vertical/horizontal isolation; Association separate; missing-path surplus/hold behavior |
| FIN-03 | P1 | Canonical journal and pending evidence | FIN-01/02 | One append-only journal, source identity/digest, atomic pending vault; no duplicate V4 canonical writer |
| FIN-04 | P1 | Referral evidence and versioning | CORE-06, FIN-02/03 | Customer/merchant vertical ancestry; horizontal route; exact beneficiary identity; approved weighting version; historical compatibility |
| FIN-05 | P1 | Reconciliation, reversals and controls | FIN-03/04 | One-to-one reconciliation, idempotent reversals/compensation, reserve conservation and explicit settlement boundary |
| OPS-01 | P1 | Security, audit, backup and recovery | All write domains | Threat/abuse controls, isolated D1, rollback, backup/restore, observability and recovery rehearsal |
| UX-01 | P2 | Customer and merchant journeys | Stable CORE contracts | Complete responsive Arabic/English flows; Store OS/POS; customer order/cancellation and merchant fulfillment |
| UX-02 | P2 | Owner/developer control plane | FIN/OPS contracts and scoped access | Read-only reconciliation and policy visibility first; approval/audit boundaries; no direct balance mutation |
| AI-01 | P2 | Bounded AI orchestration | Stable APIs, CORE/OPS and capability contracts | Agent capabilities, task lifecycle, scoped grants, approvals, revocation and independent reconciliation |
| SUP-01 | P3 | Supplier and expanded business network | CORE-02/03/06 | Verified supplier/business, sourcing, fulfillment and trust contracts |
| EXP-01 | P4 | Buy Anywhere, C2C, customer AI and country expansion | Stable commerce/identity/settlement plus per-jurisdiction review | Separate fraud, legal, trust, data and operational acceptance per capability/country |

## 3. Parallelization rules

Parallel work is allowed only where contracts are stable and write ownership does not overlap. Approved candidates:
- Identity/business entities.
- Product identity/currency and inventory/channels.
- Order lifecycle and alternative routing.
- Financial source/journal and referral evidence, only after shared schema contracts are frozen.
- UI/design system and journey mapping against stable APIs.
- Agent governance and security audit.

Do not run two branches that independently rewrite the same migration sequence, commission writer, destination allocator or order lifecycle without an agreed integration owner. Do not merge a branch solely because it is ahead or mergeable.

## 4. Current candidate branches and evidence

This is an evidence snapshot for **2026-11-30**, not an acceptance claim for the repository as a whole.

| Scope | Last checked head | Current evidence | State |
|---|---|---|---|
| PR #202 — integrated Issue #200 source | `d0523937c935a9f14a1bd2f37ce3802e17a5cd91` | CircleCI `ci/circleci: verify` success on this exact head | Hosted CI success; PR remains Draft/open |
| PR #220 — architecture baseline | `ac63186e27aa7889514d43dd793c0bb36566f564` | CircleCI `ci/circleci: verify` success on this exact head after removing an unrelated Claude workflow from the documentation branch | Hosted CI success on last checked head; this evidence-table refresh requires its own exact-head check |
| PR #218 — V4 read-only reconciliation | `effcf7315e5781c2b283459fb17345b6e8ecf218` | CircleCI success; GitHub Actions full verification run `46456728702` passed UI/adaptation, lint and TypeScript and remains in the full automated test suite | Hosted CircleCI success; GitHub Actions suite in progress; Termux/device acceptance remains separate and unverified |
| PR #224 — source/migration repair stack | `8192fa720dbbc46011111c6580b430cc21410f5a` | Closed as superseded by PR #218; not merged | Historical duplicate integration path; do not reopen as a parallel merge target |
| PR #225 — typed referral distribution and login role narrowing | `02028e12887edc2db140e0529672161b61f3656c` | Latest CircleCI `ci/circleci: verify` failure on this exact head; authenticated failure output unavailable | Open; not CI-accepted; no merge |
| `feat/six-domain-unification-20261130` | `58efcadd74166f3b1c5b735728747dff70ffb32c` | CircleCI failure on exact head | Active implementation branch; not accepted |
| Issue #215 — Termux/device full suite | Requested run does not have a posted result/comment | No device exit code 0 established | Open; device verification pending |

The PR #218 migration repair preserves the original initial migration and moves the table rebuild to forward-only migration 0315. CircleCI success is hosted evidence only; it does not replace Termux/device verification. PR #220 is documentation-only after removal of the unrelated workflow. PR #225 remains red on its exact head. CircleCI failure logs were not accessible through the current repository connection, so no root cause is asserted from status alone. PR #224 is closed as superseded by #218; no duplicate migration integration path remains open.

PR #223 contains a superseded 1% commission policy and must not be treated as the current policy baseline or merged as a policy source.

## 5. Work-package acceptance template

Each implementation package must include:
- Stable ID, bounded context, accountable owner and explicit source decision/version.
- Scope, non-goals, dependencies and blockers.
- API/event/data contracts and write ownership.
- Legal, security, privacy and financial effects.
- UI/user-journey impact.
- Migration, rollback and historical-data compatibility.
- Acceptance tests, including negative, idempotency, concurrency and failure cases.
- Exact implementation commit and exact test/CI/device/environment result.
- Explicit status and remaining blockers.

## 6. Immediate execution sequence

1. Complete the owner-approved vertical weighting version boundary without rewriting historical records or changing the legacy splitter in place.
2. Reconcile all active policy decisions to code, migrations, tests and user journeys; keep older decisions archived as history.
3. Resolve source-level defects and merge conflicts on isolated implementation branches before running another full suite.
4. Obtain accessible exact-head CI logs for the red heads and correct actual source causes, not fixture-only symptoms.
5. Complete isolated D1/Worker/security/backup-restore and Termux acceptance.
6. Finish design and Arabic/English experience QA against stable domain contracts.
7. Do not deploy, collect, settle, release reserves, pay or publish without all gates and the owner's explicit command.
