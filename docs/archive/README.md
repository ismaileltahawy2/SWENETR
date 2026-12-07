# SWENETR document archive

**Last organized:** 2026-12-07.

This directory contains historical, superseded, completed-snapshot and dated audit material. Archiving preserves provenance; it does not erase the fact that an earlier decision or implementation existed.

## Rules

1. The archive is read-only reference material. It cannot authorize current product behavior, new financial writes, migrations, deployment, release or a change to owner policy.
2. Current policy is controlled by `../SWENETR-CANONICAL-POLICY-BASELINE-20261127.md`; current policy-to-code mapping by `../SWENETR-POLICY-TO-ARCHITECTURE-TRACEABILITY-20261203.md`.
3. Current work order is `../ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md`; current source navigation is `../KNOWLEDGE-BASE-INDEX.md`.
4. A file moved into the archive is preserved verbatim after an archive banner. Its former path remains a short pointer so existing references do not break.
5. Historical migrations, tests needed for replay, immutable order/financial snapshots, append-only evidence and source history are not deleted as cleanup.
6. If a historical contract is still needed to interpret legacy data, retain it here and identify the exact version/reader that consumes it. Never use it for new writes.

## Archive areas

- `historical/`: superseded policy drafts, old priority queues, dated branch/CI inventories, closed audit snapshots, V2/V3 compatibility evidence and cumulative progress history.
- `POLICY-ARCHIVE-REGISTER-20261127.md`: policy supersession classification and historical decision provenance.
- Root-level archived policy files: earlier archive material retained from prior reconciliation.

## 2026-12-07 organization

The current archive operation moved full content out of active `docs/` paths for:
- Superseded policy and architecture drafts: owner-policy reconciliation addendum, entitlement core, weighting decision, V2/V3 settlement design, financial-flow snapshot, buyer-pays-full snapshot contract and old payer correction.
- Superseded planning: architecture inventory reset and architecture execution order.
- Dated snapshots: October readiness audit, November market radar, branch/CI and staging status, PR #83 and stale draft-PR/migration inventory, 15-file semantic parity review, referral end-to-end audit, Budget Surplus verification, V3 referral migration/fulfillment audit, referral evidence gap, commerce security coverage, target-branch CI/migration coverage, CBE access audit and CLDR metadata audit.
- Cumulative daily progress log, replaced at its former path by a compact current-state dashboard.
- Historical repository status, hosting assessment, Cloudflare adapter branch report and superseded retroactive commission-restatement contingency; none authorizes current deployment or financial writes.

All moves preserve the original contents and dates in `historical/`; former active paths now point to the archived originals. See the archive register for policy-specific precedence.
