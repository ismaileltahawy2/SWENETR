# Core Bounded-Context Dependency Semantics and Cycle Audit

Date: 2026-11-14
Status: Static architecture-graph audit; no dependency direction or module contract approved.

## 1. Scope and reproducible counts

Input: `schemas/swenetr-core-bounded-context-registry-v1.json`, version 0.1.0, current 16 candidate context records.

A deterministic traversal of each context's `dependencies` array yields:
- 16 candidate contexts.
- 50 directed dependency declarations.
- 12 reciprocal context pairs (24 directed declarations).
- 2 non-trivial strongly connected components:
  - Core commerce/identity/financial cluster (10 candidates): Identity & Access, Merchant & Business Workspace, Supplier Workspace, Product & Catalog, Inventory & Availability, Order Management, Route & Fulfillment, Pricing & Currency, Attribution & Commission, Financial Ledger & Settlement.
  - Governance & Trust ↔ Independent Assurance (2 candidates).
- 4 candidates outside those cyclic components: Demand & Customer, TAHAWY & Association, Intelligence & Agent Orchestration, Integration Gateway. Their lack of incoming edges in this graph does not mean they are unused or independent; it means only that no other context currently declares them as a dependency target.

The graph has no self-loops. Its cycles are properties of the current untyped target dependency declarations, not evidence of TypeScript import cycles or runtime call cycles.

## 2. Why the current graph cannot define extraction order

The registry uses a single `dependencies: string[]` field. It does not say whether an edge means:
- a read-contract dependency;
- a command request to the owning context;
- a workflow coordination dependency;
- an immutable evidence/event consumption dependency;
- an authorization/policy decision dependency;
- a shared primitive dependency;
- or merely a conceptual business relationship.

These relationships have materially different modular-monolith implications. For example, Order Management can depend on Inventory for a stock claim while Inventory consumes order intent; this is not permission for either module to update the other's tables. A fulfillment transaction may coordinate several owners atomically in one D1 batch without converting each participant into a direct code dependency. Financial allocation may depend on order snapshots and attribution evidence, while the order's lifecycle must not depend on a financial ledger implementation detail.

Therefore, do not topologically sort this graph or split modules based on the existing edge list. The present graph is a conceptual relationship map, not an approved source-code import graph, command graph, or deployment graph.

## 3. Required edge vocabulary

Every future dependency declaration must carry an explicit `kind`, direction and evidence:

| Kind | Meaning | Permitted modular-monolith form |
|---|---|---|
| `query_contract` | Consumer reads an owner's published projection | Typed query interface; no direct table ownership |
| `command_request` | Consumer asks owner to execute a domain command | Typed command interface; owner validates actor, state and idempotency |
| `event_evidence` | Consumer reads immutable facts emitted/owned elsewhere | Append-only evidence contract; consumer cannot rewrite source |
| `workflow_coordination` | One business use case coordinates multiple owners | Explicit application workflow/transaction coordinator; atomicity documented |
| `policy_authorization` | Consumer needs a policy/approval decision | Narrow authorization contract; decision does not grant data-write ownership |
| `shared_kernel` | Stable primitive/value object intentionally shared | Small dependency-light package; no business persistence |
| `conceptual_relation` | Business relationship only, not a code dependency | Architecture context map only; excluded from import DAG |

Each edge should include:
- `from`, `to`, `kind`;
- `evidence_status`: source_confirmed, target_proposed, or unresolved;
- `evidence_refs`: exact source files/tests/migrations, or empty for target-only;
- `contract_id`: stable interface identifier if one exists;
- `transaction_scope`: none, same_database_atomic, or multi_step_saga;
- `owner_action`: the decision/action that remains exclusively with the target context.

Do not invent a contract ID or claim source confirmation where no contract exists.

## 4. Cycle-resolution rules

A reciprocal business relationship is not automatically a defect. A reciprocal **implementation dependency** is a defect candidate and must be resolved deliberately.

1. Prefer a one-way dependency on an owner-published query/command contract.
2. For shared invariants, place only stable value types or pure calculations in a dependency-light shared kernel; do not move database writes or business policy there.
3. For multi-owner atomic work in the current D1 modular monolith, use an explicit application coordinator that calls owner-owned statement builders/commands. The coordinator may compose a D1 batch, but each owner must define its statements and invariants. The coordinator must preserve current atomicity, first-primary session, idempotency and exact readback.
4. If a use case genuinely requires a multi-step process, specify durable workflow state, retry/recovery and compensation before introducing a saga. Do not turn an existing atomic transaction into a saga merely to remove an import cycle.
5. Keep governance decisions and independent assurance evidence separate. Assurance may inspect governance evidence; governance must not author or alter assurance conclusions. Reviewer independence is a policy constraint, not just an import direction.
6. Never resolve a cycle by allowing one context to write another context's tables directly, by introducing a generic event bus, or by prematurely creating microservices.

## 5. Candidate ownership implications

- **Identity & Access:** expose actor/session and membership contracts. Domain contexts may request scoped authorization; they do not own session tables or password/session mutation.
- **Merchant / Supplier Workspace:** business profile and future supplier commercial lifecycle are distinct from account authentication. Supplier remains target-only for commercial operations; do not create cross-writes between merchant and supplier workspaces.
- **Product & Catalog:** owns canonical identity and listing facts; Inventory owns stock position/restock facts. A listing creation workflow may coordinate initial listing and identity creation, but the current non-atomic identity-then-listing sequence must remain documented until owner policy decides whether orphan identities are valid.
- **Inventory & Availability:** owns stock quantity and restock epoch. Order placement/cancellation may request inventory statements in the same atomic D1 batch; this does not make Orders the inventory owner.
- **Order Management:** owns order snapshot and lifecycle. Route/fulfillment and financial allocation consume order facts or participate through explicit coordination; they must not independently rewrite order lifecycle.
- **Route & Fulfillment:** owns route chain/hop and fulfillment evidence. Order placement may snapshot route intent; route eligibility is revalidated by the route owner contract.
- **Pricing & Currency:** owns immutable price/currency context and FX evidence. Financial readers must consume full currency provenance; they must not infer a release from a current registry.
- **Attribution & Commission:** owns attribution and commission allocation policy facts. Financial Ledger owns postings/reserves and settlement instructions. The current fulfillment batch is an explicit cross-owner coordination seam, not permission to collapse those owners.
- **Financial Ledger & Settlement:** owns held reserves and ledger postings; it does not decide attribution eligibility or alter order facts. No external settlement/payout capability is inferred.
- **TAHAWY & Association:** owns non-cash TAHAWY entries/claims and exact-product Association cohort evidence. It must not be treated as a cash ledger or a generic financial settlement path.
- **Governance & Trust / Independent Assurance:** policy decisions and approval records remain distinct from independent review conclusions. Current source evidence is partial; independent assurance must not be represented as a fully operational case-management context.
- **Demand & Customer, Intelligence & Agents, Integration Gateway:** no incoming dependency in the present graph. This does not imply authority to write other domains. Agent orchestration remains non-authoritative; integration remains target-only; demand/customer needs a source-backed ownership contract before it is used to drive cross-context commands.

## 6. Required next graph artifact

Before module extraction, publish a second registry version with typed edges. For each edge:
1. cite source evidence or mark target_proposed/unresolved;
2. identify the authoritative owner of every persisted fact;
3. name the query/command/evidence contract;
4. mark whether it participates in an atomic D1 batch or a multi-step workflow;
5. generate two separate graphs: conceptual context relationships and source-code contract dependencies;
6. run SCC detection only on the source-code contract graph;
7. block extraction when an unapproved cyclic import or foreign-table write remains.

## 7. Status and limitations

This is a deterministic analysis of the current JSON dependency arrays. It does not inspect every import, migration, SQL statement or runtime call and does not prove actual code cycles. It is not a frozen domain decision. No code, schema, migration, financial policy, data or runtime behavior was changed; no tests were run.
