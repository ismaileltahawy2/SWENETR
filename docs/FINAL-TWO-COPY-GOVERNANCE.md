# SWENETR — Final Two-Copy Governance Decision

**Decision date:** 2026-10-20  
**Status:** Approved project instruction; implementation in progress.  
**Scope:** All four Higgsfield website copies and the source-control workflow.

## Binding target state

The final maintained website set is exactly two copies:

1. **SWENETR** — primary canonical build, source of truth for approved code, design, features, and documented decisions.
2. **SWENETR emergency** — recovery/continuity copy. It must be brought into sync with every approved change to SWENETR, with a recorded commit/build identifier and verification result. It must not silently diverge.

The two names describe the intended maintained roles. Do not rename or redeploy the live Higgsfield sites as a shortcut while construction is in progress, because the available rename operation redeploys production and there is no confirmed website-delete operation in the available website tools.

## Privacy and release gate

- Both maintained copies must remain non-public/non-visitor-accessible during construction.
- Do not change access to “Anyone with the link”, publish to the Community feed, or otherwise enable visitor access.
- The 401 access issue is deferred until release preparation; do not “fix” it by making either site public.
- Do not call production deploy or rename operations as part of this merge workflow unless a later explicitly approved release plan authorizes it.
- Official launch requires completed build, reviewed tests, verified backup/restore, confirmed privacy settings, and the owner's explicit approval.

## Four-copy source inventory

| Existing copy | ID | Current role/data that must be preserved |
|---|---|---|
| swenetr-trade | 75b56649-0425-45ef-b485-699f2f8b2ad3 | Commerce copy with existing production data. Preserve its database and business records; do not overwrite or migrate data without a backup and migration plan. |
| swenetr-network | 7ae3ecfc-aa8d-43f2-afce-fada95e2d22e | Cinematic/network copy with design and motion assets and its own D1 database. |
| swenetr-marketplace | 7d900fe6-db70-4ebe-9b84-f3b78d367774 | Undeployed prototype; inspect for unique code/assets before retirement. |
| swenetr | 88fb8db0-6c30-46ce-934e-99dc4cc99d2a | Undeployed prototype; inspect for unique code/assets before retirement. |

The detailed baseline comparison is documented in FOUR-COPY-MERGE-INVENTORY.md.

## Required merge and retirement sequence

1. Freeze changes to the four copies while collecting a fresh inventory of files, environment configuration names, migrations, database schemas, assets, and unique functionality.
2. Export/version a recoverable backup of each source copy. Back up the trade database separately and verify the backup can be read; never treat a file-count comparison as a backup.
3. Compare both prototypes against the trade and network copies, including history where available. Record every unique feature, asset, migration, and setting before retiring either prototype.
4. Build a merge candidate from the network design foundation and selectively port approved commerce functionality from trade. This is a proposal based on the prior inventory, not permission to overwrite the live database.
5. Test migrations against isolated copies first. Plan and verify the data migration separately; preserve the trade source database unchanged until reconciliation and rollback are proven.
6. Run build, typecheck, UI/contract tests, auth/access checks that can be done privately, and commerce tests using test data. Record pass/fail evidence and unresolved gaps.
7. Create the emergency copy from the verified primary source and verify equivalent code/configuration and a recoverable data strategy. Document the synchronization procedure and verify both copies against the same source commit.
8. Only after backups, merge, and verification are confirmed may the two undeployed prototypes be permanently deleted. Deletion must target exactly IDs 7d900fe6-db70-4ebe-9b84-f3b78d367774 and 88fb8db0-6c30-46ce-934e-99dc4cc99d2a, and only if the unique-content review shows nothing remains unpreserved.
9. Keep the primary and emergency sites private. Defer the 401 access change until the separately approved launch process.

## Synchronization policy

Every approved code, design, feature, configuration, dependency, or documentation change must be recorded against the primary source first, then propagated to the emergency copy. Before declaring synchronization complete, compare commit IDs and relevant configuration/migration versions and run the same verification suite against both. If a change cannot safely be mirrored (for example, production data or secrets), document the difference and the controlled recovery procedure rather than copying secrets or production data blindly.

## Current implementation boundary

This document records the final instruction and the safe sequence. It does not claim that the copies have already been merged, renamed, synchronized, made inaccessible, or deleted. Current tool inventory shows the two deployed copies and two undeployed prototypes above. The available website tools expose list, checkout/push, deploy, rename, status, secrets-name, and read-only database operations, but no confirmed website-delete or visitor-access-management action. Therefore no rename, deploy, access change, database write, or deletion is performed by this record update.
