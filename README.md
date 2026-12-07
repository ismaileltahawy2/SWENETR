# SWENETR — Smart Trade Network

**Arabic identity:** شبكة تجارة ذكية تربط التجار والموردين والعملاء وتجد مسارات بديلة لإتمام البيع.  
**Historical first milestone:** 1 October 2026 — birth of the idea and selection of the SWENETR name.

## Project status

This repository is an advanced development line, not a production-ready deployment and not a byte-identical mirror of the owner-designated primary source. Full application-source migration, platform bindings, hosted D1/Worker verification, authenticated end-to-end journeys and release gates remain incomplete.

- **Primary product source:** SWENETR Trade (`swenetr-trade`).
- **Backup source:** SWENETR Network (`swenetr-network`).
- **GitHub repository:** implementation/reconciliation target; do not assume its routes, APIs, tests or migration lineage match Trade.
- **Release state:** blocked until the exact source, integration, runtime, security, legal/accounting and owner-acceptance gates pass.

## Start here

1. [Knowledge Base and Source-of-Truth Index](./docs/KNOWLEDGE-BASE-INDEX.md) — source precedence and canonical project records.
2. [Architecture Governance and Priority Order](./docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md) — the single active work queue. Finish existing scope before creating new scope.
3. [Repository Inventory and Reconciliation](./docs/REPOSITORY-INVENTORY-AND-RECONCILIATION.md) — exact branch, PR, file and source-parity inventory.
4. [Canonical Policy Baseline](./docs/SWENETR-CANONICAL-POLICY-BASELINE-20261127.md) — owner-approved current policy for new behavior.
5. [Policy-to-Architecture Traceability](./docs/SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md) — maps approved decisions to implementation and evidence.
6. [Execution Register](./docs/EXECUTION-REGISTER.md) and [Error Triage](./docs/ERROR-TRIAGE.md) — cumulative evidence and active defects.
7. [Archive index](./docs/archive/README.md) — superseded decisions, dated audits and historical reports.

## Engineering safety

- Do not create new product routes, feature paths, migrations, branches or parallel trackers while existing approved scope remains incomplete.
- Never rewrite applied migration history, immutable financial snapshots, append-only evidence or ledger records to simplify the repository.
- Keep source-authored, test-passed, locally integrated, hosted-verified and production-verified states distinct.
- Never delete tests, weaken assertions, bypass required gates or treat skipped stages as success.
- Do not commit production database exports, customer data, environment secrets, access tokens or private keys.
- No production D1 write, deployment, commission activation/collection, entitlement funding/promotion, reserve release, settlement, payout, wallet/FX write or public launch without all applicable gates and explicit owner authorization.

## Development

Read the root [AGENTS.md](./AGENTS.md), the root `package.json` scripts and the active verification workflow before making changes. Record the exact commit SHA, runtime, command, exit code and skipped gates for every verification claim.
