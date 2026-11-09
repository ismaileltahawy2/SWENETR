# Commission reserve partial-reversal boundary audit

Date: 2026-11-08
Reviewed branch head: e3230b091bb623da9e7eba340f55da6bff87be3c
Status: static migration and fixture audit; no production reversal implementation

## Authoritative reserve source

The source table is created in migration `0005_merchant_association_pool.sql`, not in a later standalone reserve migration. Its row contains:

- `id` primary key;
- `allocation_id` foreign key to `commission_allocations`;
- `bucket_key` constrained to referral, association, or rounding;
- `amount_minor` as an integer amount;
- `reason`, `status` and `created_at`;
- unique `(allocation_id, bucket_key, reason)`.

The reserve row has no currency column. Currency is inherited through its exact allocation. Neither the reserve nor the allocation stores the immutable source-time currency minor-digit exponent or currency-definition release ID. A production reserve reversal cannot safely snapshot or validate precision by guessing from a current registry.

## Effective migration guard sequence

- `0005`: creates the reserve source and protects its financial facts from mutation/deletion; reserve release is fail-closed pending reviewed payout controls.
- `0014` and `0040`: make released/reversed reserve states terminal and non-reopenable.
- `0015`: requires every newly inserted reserve to start as `reserved`.
- `0016`: caps reserve totals per allocation and bucket against the corresponding allocation share.
- `0029`: blocks a first transition to `reversed` until reviewed reconciliation controls exist.
- `0033` and `0036`: protect reserve allocation/bucket identity and row ID.
- `0041`: enforces reason-to-bucket consistency.
- `0047`, `0082`, and `0090`: require positive exact safe-integer minor-unit amounts on insert/update.
- `0122` (and its companion conservation work in `0123`): defines an append-only referral-reserve reclassification/settlement protocol. A committed settlement is supported by immutable destination evidence and conservation checks; the gross reserve row remains the source fact and is not an independently reversible copy of the destination rewards.

## Existing test fixture and proven scope

`tests/commission-reserve-terminal-states.test.ts` applies the numbered migration chain to an in-memory Bun SQLite database with foreign keys enabled. It seeds an accepted order, its immutable commission allocation, then exercises the reserve guards.

Existing tests already cover:
- terminal-state entry/reopening restrictions;
- immutable reserve amount, reason, bucket, allocation identity and deletion;
- direct insertion into terminal reserve states;
- allocation-bucket cap on inserts and attempted updates;
- exact safe-integer amount boundaries through the applied migrations;
- aggregate referral share conservation across reserve, referral rewards and Budget Surplus.

The terminal-state test deliberately drops and restores narrowly named guards to seed historical terminal rows. This is a fixture technique to test terminal immutability, not an authorized production transition.

## Boundary decision

The production `commission_reserves` row is not ready to become a partial-reversal source. Its missing source-time precision/release provenance is a hard blocker. In addition, referral reserve amounts may already have been reclassified into immutable reward and Budget Surplus destinations under 0122/0123. Reversing the gross reserve independently after that reclassification could double-compensate the same minor units.

Therefore:
1. Do not add a production reserve-reversal table or writer yet.
2. Do not change reserve status, amount, reason, allocation, or bucket.
3. Do not reverse a fully reclassified reserve as if it remained an unconsumed entitlement.
4. A disposable reserve-shaped minor-unit fixture may test generic source-scoped append mechanics, but its synthetic source and provenance must be clearly distinguished from production `commission_reserves`.
5. Before production work, define the authoritative net-reserve/source-consumption contract, source-time currency-definition provenance, source-scoped idempotency/replay semantics, actor authorization and atomic readback. Preserve all existing migration guards.

## Verification limits

This was a static review of migration SQL and the existing Bun SQLite fixture. No test command was executed in this audit. No production schema, writer, source state, settlement, payout, reserve release, deployment, or money movement changed. CircleCI exact-head status for the reviewed head is tracked separately; success does not turn this static audit into hosted Cloudflare D1 evidence.


## Disposable minor-unit SQL prototype

Added `tests/commission-reserve-partial-reversal-sqlite-prototype.test.ts`. It uses a deliberately synthetic reserve-shaped source table; it does not alter or extend production `commission_reserves`. The fixture tests exact minor-unit source caps, per-source isolation, source currency/precision/version matching, reserved-state gating, safe-integer bounds, same-key duplicate suppression and changed-payload conflict, both REPLACE collision dimensions, append-only facts, and transaction rollback after a later audit failure.

The direct-SQL duplicate attempt is rejected by the unique constraint even when its payload is identical. That proves no duplicate row is appended; it does **not** implement the API contract that an exact retry returns the original persisted result. The prototype also does not simulate post-commit acknowledgement loss, Worker authorization, or hosted Cloudflare D1 concurrency. Those remain separate gates.


## Net-consumption cap refinement

The synthetic fixture models `consumed_minor` as the total amount already reclassified, including pending reclassification rows; `pending_minor` is a subset of `consumed_minor`, not an additional amount. This matches migration 0123, whose view calculates `consumed_minor` from all reclassification rows and separately reports the subset whose destination row is still pending. Its direct-SQL reversal cap is therefore:

`gross amount - total reclassified amount (committed + pending)`

New cases verify a partly reclassified source can only reverse its remaining net amount, a fully consumed or fully pending source rejects any new reversal, and pending cannot exceed total reclassification. The fixture still uses synthetic in-memory SQLite and does not replace the production 0123 balance contract or prove hosted D1 behavior.


The synthetic source gross/consumed/pending snapshot is also immutable in the fixture. This prevents the test model itself from allowing a caller to rewrite consumption totals to manufacture additional reversal capacity.


## Alignment correction to migration 0123 semantics

A direct read of migration 0123 confirms that `consumed_minor` includes every append-only reclassification row, including those whose destination has not yet been inserted; `pending_minor` is a subset of that total. The reversal-available amount is gross minus total reclassified amount. Pending is not subtracted a second time. The synthetic fixture was corrected to use this same interpretation and to enforce `pending_minor <= consumed_minor <= gross_minor`.


The synthetic SQL source is explicitly constrained to the `referral` reserve bucket. Its net-consumption model follows migration 0123 and must not be generalized to Association or rounding reserve buckets, which have different source/destination contracts and require separate analysis.


## 2026-11-09 — cross-ledger double-consumption blocker

A follow-up comparison of the disposable partial-reversal fixture with the production referral settlement migrations found a critical missing invariant. The prototype correctly caps its own partial-reversal rows at `gross_minor - consumed_minor`, where `consumed_minor` models all existing reclassification rows and `pending_minor` is a subset. However, the production reclassification ledger in 0122/0123 does not read or subtract any partial-reversal ledger because no production partial-reversal table exists.

Consequently, simply implementing the prototype as a separate table would allow the same reserve minor units to be counted twice across two independent writers:

1. A partial-reversal append could consume part of the reserve's apparent remaining amount.
2. The existing 0122 reclassification guard would still allow a reclassification up to the full reserve amount, because its cap sums only existing `commission_reserve_reclassifications` rows.
3. The 0122 settlement commit guard requires the total reclassification for the settlement to equal the entire reserve gross amount, and 0123's balance view likewise treats all reclassification rows as consumed. Neither contract has a term for previously reversed reserve amounts.

The synthetic fixture therefore proves only an isolated source-local cap. It does **not** prove mutual conservation between reserve partial reversals and the production reclassification/settlement ledger. A source that has been partially reversed must not subsequently be fully reclassified as though the reversed amount remained available.

### Required unified source-consumption contract

Before any reserve production writer/table is considered, define one authoritative per-reserve conservation equation covering at least:

- immutable gross reserve amount;
- all committed and pending destination reclassifications (pending is a subset of total reclassified, never added twice);
- all committed and pending partial reversals/compensations;
- any approved restoration/re-credit leg, if such a concept is permitted;
- remaining unconsumed capacity.

Both the partial-reversal writer and the existing 0122 reclassification writer/guards must enforce the same equation on the same primary database transaction/session. The settlement commit contract must be changed only through a separately reviewed compatibility migration that defines whether settlement may commit a reduced reserve, how its component shares/surplus are recomputed, and how prior partial reversal evidence is bound. Do not relax the current exact-full-reserve commit guard or reclassification cap without that contract.

The current source model also remains blocked by missing source-time currency minor digits and immutable currency-definition release identity (reserve inherits currency from an allocation that lacks that tuple), missing reversal-specific server-derived actor/capability evidence, and the fact that reserve status transitions to `reversed` remain blocked by 0029 while terminal statuses are immutable under 0014/0040. A partial append must not mark the whole reserve terminal unless the complete source is exhausted and the source-family policy explicitly permits that transition.

**Disposition strengthened:** referral reserve is the narrowest candidate for a disposable isolated prototype, but it is not yet a safe production source. The next design step is cross-ledger conservation and settlement compatibility, not a production table or writer. Preserve 0029, 0122 and 0123 fail-closed behavior.

**Evidence level:** static comparison of 0005, 0014–0016, 0029, 0040, 0122–0123 and the synthetic SQLite prototype. No Bun tests were executed; no code, migration, source row, status, reserve, reward, payout or balance changed.
