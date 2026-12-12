# SWENETR repository instructions

These instructions apply to all work in this repository. They supersede inherited website-template, scroll-scrub, Higgsfield-template and unrelated scaffold instructions.

## Source authority and project state

- Product/business vision and owner-approved policy: `docs/SWENETR-MASTER-PLAN.md` and `docs/SWENETR-CANONICAL-POLICY-BASELINE-20261127.md`.
- Current policy-to-implementation traceability: `docs/SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md`.
- Current repository map: `docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md`.
- Current execution order: `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`.
- Cumulative implementation evidence: `docs/EXECUTION-REGISTER.md`.
- Current defect register: `docs/ERROR-TRIAGE.md`.
- Navigation and source precedence: `docs/KNOWLEDGE-BASE-INDEX.md`.
- Historical and superseded material belongs in `docs/archive/`; it is provenance, not authority for new behavior.

If records conflict, follow the explicit owner-approved current policy and the source-authority hierarchy above. Do not revive an archived rule because it appears in an old test, migration, report or design.

## Work discipline

1. Finish and verify existing scope before proposing or creating new product features, routes, migrations, branches or workstreams.
2. Do not create a new branch for routine continuation. Work on the explicitly selected existing integration line unless the owner changes that instruction.
3. Preserve existing branch/PR history. Never bulk-close, retarget, rebase, force-push, merge or delete branches/PRs as a cleanup shortcut.
4. Make the smallest coherent source change. Inspect callers, migrations, tests, API boundaries and cross-domain invariants before editing.
5. Never rewrite applied migration history, immutable financial facts, order snapshots, append-only evidence or ledger entries to make the current tree look cleaner.
6. Do not delete tests, weaken assertions, bypass gates or raise timeouts as a substitute for fixing the underlying defect.
7. Separate implemented, tested, locally integrated, hosted-verified and production-verified states. A green check on another SHA is not evidence for the current SHA.
8. Run focused tests after a source change, then the affected package and complete acceptance suite. Record exact SHA, commands, exit codes and skipped gates.
9. No production D1 writes, deployment, commission collection/activation, entitlement promotion, reserve release, settlement, payout, wallet transfer, FX write or public launch without the relevant gates and explicit owner authorization.
10. Never commit secrets, credentials, customer data or production database exports.

## Product and financial invariants

- SWENETR is a commerce network with merchant stores, order lifecycle, exact-product identity and controlled referral recovery.
- Current commission payer policy is 2.50% total: 1.25% buyer and 1.25% seller. Destination allocation is a separate 50% project / 10% Association / 20% horizontal / 20% vertical split.
- Horizontal and vertical referral pools are independent. Missing verified recipients and indivisible remainders go to the corresponding Budget Surplus component, never across channels.
- Association is distinct from TAHAWY. TAHAWY is a separate exact-unit accounting domain, not a traded currency or FX instrument.
- Preserve exact canonical-product matching, real fulfilled-sales eligibility, append-only cancellation/evidence history and atomic order/stock/commission invariants.
- Use `المتجر` as the Arabic product term; do not reintroduce superseded policy variants for new writes.

## Repository/tooling constraints

- Read the root `package.json` scripts and the current verification workflow before running checks.
- Android Termux/Bun and hosted CI may differ; report the actual runtime and command used.
- Local SQLite compatibility tests are not proof of Cloudflare D1/Worker behavior. Keep local, hosted and production evidence distinct.
- Follow the active queue in `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`; update existing registers rather than creating competing trackers.
