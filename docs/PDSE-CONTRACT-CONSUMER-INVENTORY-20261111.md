# PDSE Contract Consumer Inventory
**Date:** 2026-11-11  
**Status:** Source inventory confirmed; contract-to-consumer assignments not yet approved  
**Branch:** `docs/parallel-development-engine-20261110`

## 1. Confirmed analyzer workstream registry

The current `scripts/pdse-impact-analyzer.mjs` defines these 15 workstream IDs. Titles and domain mappings below are transcribed from the source, not inferred.

| ID | Source-defined title | Domain mapping in source |
|---|---|---|
| GOV | Governance and decision registry | governance |
| ARC | Architecture and shared contracts | architecture |
| FIN | Finance and accounting contract review | finance |
| DB | Data schema and migration design | data_schema |
| BE | Backend and persistence | commerce_backend |
| API | API and event contracts | api_contracts |
| DSN | Design system | design_system |
| UX | UX journeys and interaction states | ux_journeys |
| UI | UI implementation | ui |
| SEC | Security and authorization review | security |
| EXT | External integration adapters | integrations |
| QA | Test impact and verification plan | testing |
| DOC | Documentation and execution register | documentation |
| REL | Release readiness assessment | release |
| INT | Integration and evidence gate | no direct domain mapping declared in `DOMAIN_TO_WORKSTREAMS` |

## 2. Confirmed contract inputs

The analyzer currently reads `manifest.contracts` as an optional array. Each record contains:
- `contract_id`
- `version`
- `state` (`draft`, `frozen`, or `deprecated`)

The manifest schema does not include a consumer/workstream field in each contract record. Therefore, no source-level association currently identifies which contract is required by which workstream.

The analyzer also imports the UI surface contract as a separate input and applies its unresolved state specifically to UI when UI is impacted. This is a special-case path rather than a general contract-consumer registry.

## 3. Contract identifiers found in the checked-in PDSE inputs

The current branch provides the following evidence-backed identifiers:

| Contract ID | Version | State | Evidence | Classification |
|---|---:|---|---|---|
| `PDSE-CHANGE-MANIFEST` | `1.0.0` | `draft` | `changes/SWN-20261110-PDSE-001.json` | Declared by the active PDSE change manifest |
| `PDSE-UI-SURFACE-CONTRACT` | `1.2.0` | `draft` | `schemas/pdse-ui-surface-contract.json` | Dedicated UI impact-mapping input imported by the analyzer; version 1.2.0 includes the source-backed API-contract journey mappings recorded below |

The test suite also uses `ORDER-API` and `UI-API` in synthetic contract-gate cases. These are test data, not evidence of separately checked-in production contract definitions. They must not be added to the approved contract catalogue on that basis.

The inventory is limited to the checked-in PDSE inputs inspected for this change. It is not a claim that every product/API/finance contract in the full repository has been discovered.

## 4. Confirmed current gate behavior

- Any absent manifest contract list sets `contractsMissing`.
- Any manifest contract whose state is not `frozen` is unresolved.
- If contracts are missing or any manifest contract is unresolved, the analyzer blocks whichever of `DB`, `BE`, `UI`, and `EXT` are present in the impacted workstream nodes.
- An unresolved UI surface contract separately blocks UI.
- The aggregate gate reports `missing`, `not_frozen`, or `frozen`.
- `execution_authorized` and `write_operations` remain false.

This confirms the global fallback is hard-coded to four IDs. It does not establish that these four workstreams are the complete or correct consumer set.

## 5. Contract inventory result

No approved exhaustive contract catalogue or consumer-dependency mapping has yet been established by the inspected analyzer, manifest schema, and main analyzer tests. Existing test IDs such as `ORDER-API`, `UI-API`, and `PDSE-UI-SURFACE-CONTRACT` are test fixtures or a dedicated UI surface contract reference; they are not sufficient evidence for a complete production contract catalogue.

Accordingly, no consumer-to-contract assignment is declared in this inventory. In particular, an empty requirement list must not be interpreted as "no prerequisite" until that consumer has been explicitly reviewed and approved.

## 6. Registry design correction

The proposed registry must enumerate all 15 workstream IDs and distinguish three states:
- `unreviewed`: mapping has not been assessed; the engine must not interpret this as no prerequisites.
- `reviewed_none`: an authorized review has confirmed no contract prerequisite for this consumer.
- `reviewed_requirements`: an authorized review has recorded one or more exact contract IDs and accepted versions.

Missing or duplicated consumer IDs, unsupported states, malformed contract IDs, or invalid accepted-version lists are configuration errors. They fail closed for the affected consumer and produce deterministic diagnostics. They must not silently block or unblock unrelated consumers.

The registry itself is proposed architecture only. Its consumer entries remain unreviewed until repository evidence and owner review establish the exact dependency mapping.

## 7. Evidence boundaries

- Confirmed source: `scripts/pdse-impact-analyzer.mjs` at the current PDSE branch.
- Confirmed schema: `schemas/change-manifest.schema.json`.
- Confirmed tests: `tests/pdse-impact-analyzer.test.ts`.
- Not performed: exhaustive repository-wide contract search, implementation, test execution, or CI validation.
- No production contract, finance rule, approval state, or execution permission is changed by this inventory.


## 8. Follow-up verification — 2026-11-12

The UI surface contract has since advanced from `1.1.0` to `1.2.0`. The `api_contracts` domain now explicitly maps to these five journeys, each of which has a corresponding source route in `journey_sources`:

| Journey | Route evidence |
|---|---|
| `customer_browse_and_order` | `src/routes/index.tsx` |
| `customer_checkout` | `src/routes/index.tsx` |
| `merchant_order_management` | `src/routes/dashboard.tsx` |
| `merchant_inventory_and_fulfillment` | `src/routes/dashboard.tsx` |
| `owner_accounting_review` | `src/routes/developer.tsx` |

This is a domain-to-journey impact mapping, not a consumer-to-contract prerequisite assignment. It does not approve any of the 15 consumer registry entries. The architecture domain remains intentionally without a journey mapping; the analyzer emits explicit UI/UX mapping-gap review tasks rather than inferring one.

Regression coverage now asserts the five API journey mappings, the remaining architecture mapping gap, review-task assignment integrity, and the hard-false execution/write authorization boundary.

**Verification:** CircleCI `ci/circleci: verify` passed for mapping commit `56499c5e8325801da4248b73c1eece13f6fb1ee0`, surface-contract version commit `8f5b6e5e3bf0d3fee9afdf1a0ebc5726a776ba67`, regression-test commit `2458c66f979bf033e7ee7c41d9c0ccf5052e5eb4`, and daily-report commit `804e71da419f284b87f0e4e331aa77d475f2f971`.

The inventory remains intentionally incomplete: no exhaustive repository-wide contract catalogue or owner-reviewed consumer-to-contract mapping is claimed.


## 9. Read-only source evidence discovery — 2026-11-12

Added `scripts/pdse-source-evidence-inventory.mjs`, exposed as `bun run pdse:inventory`. It walks the configured repository evidence roots (`schemas`, `src`, `scripts`, `migrations`, `drizzle`, `tests`, and `docs`) and emits deterministic JSON to stdout. It records exact values found under `contract_id`, `contractId`, `registry_id`, and qualifying schema `$id` fields, plus separately captured exact `consumer_id` markers from the 15-ID registry allowlist. Each marker remains a location-only sighting; the output also summarizes sightings per registry consumer (including zero counts). Co-occurrence in a file does not establish that the consumer depends on a contract. Evidence includes repository-relative paths, exact line/column coordinates, byte counts, and SHA-256 hashes.

The output shape is declared in `schemas/pdse-source-evidence-inventory.schema.json`, including the non-authorizing boundary and line/column evidence fields. The scanner is intentionally bounded and non-mutating: it ignores dependency/build/cache directories and symbolic links, skips files larger than 1 MB, rejects roots outside the repository, and does not write an inventory file or alter source files. Its output is explicitly marked `consumer_assignment: not_performed`, `review_state: evidence_pending_owner_review`, and `implementation_authorized: false`.

This is a source-evidence collection primitive, not a consumer map. An identifier appearing in a file does not establish that a workstream depends on it. No automatic consumer assignment, contract requirement, approval, or gate migration is performed. Owner review remains necessary before any evidence can be promoted into the 15-consumer registry.

Regression tests cover exact identifier extraction, explicit consumer marker sightings (including marker-only files), line/column coordinates, deterministic ordering, exclusion behavior, repository-root containment, and source immutability. CircleCI verification for the scanner and test additions passed; the package command registration is awaiting its own CI result at the time of this update.


## 10. Relative module-reference evidence — 2026-11-12

The source-evidence scanner now captures static relative TypeScript/JavaScript import and re-export specifiers, including `import type`, with exact source line/column coordinates. These records are explicitly marked `relative_specifier_unresolved`: this pass does not resolve aliases, extension/index fallbacks, package exports, dynamic runtime loading, or transitive reachability.

A relative module reference is only a source-level edge candidate. It does not prove that the referenced module is a contract, that the importing file is an approved consumer, or that a runtime dependency is active. The output remains read-only and non-authorizing. The JSON Schema requires the new evidence field; regression tests cover imports, re-exports, type-only imports, and source coordinates.


## 11. Conservative relative-module resolution — 2026-11-12

The scanner now attempts deterministic local resolution for relative import/re-export specifiers. It checks the exact path, common TypeScript/JavaScript/JSON extensions, and conventional index files. A successful result records a repository-relative `target_path`; unresolved references retain a null target and the `relative_specifier_unresolved` state.

Resolution rejects paths outside the repository and ignores symlink targets. It does not implement TypeScript path aliases, package exports, conditional exports, bundler-specific resolution, or runtime reachability. A resolved source path is evidence of a static module edge only, not proof of a contract dependency or consumer approval.

The resolver also compares the candidate's real filesystem path with its repository-relative lexical path and refuses symlinked files or symlinked parent paths. This keeps static edge evidence from silently traversing linked content.

The top-level inventory also reports total, resolved, and unresolved relative module-reference counts. These counters summarize static source edges only and do not represent runtime-loaded modules or approved contract dependencies.

### Resolver coverage and safety boundary — 2026-11-12

The resolver checks exact relative paths, common source extensions (including `.mts`, `.cts`, `.jsx`, `.cjs`, and declaration files), and conventional `index.*` candidates. It canonicalizes the repository root, rejects candidates whose real path escapes that root, and refuses candidates reached through symlink ancestors. Missing or unsafe targets remain unresolved rather than being guessed.

This remains a deliberately bounded resolver, not a TypeScript compiler module-resolution implementation. It does not resolve `tsconfig` path aliases, package `exports`/conditional exports, package `main` fields, bundler aliases, or runtime-computed imports. The regex-based extractor may miss uncommon syntax and should not be treated as a complete AST parse.

### Transitive identifier reachability evidence — 2026-11-12

Each inventoried file now receives a `reachable_identifier_candidates` list derived from resolved relative module edges. The scanner performs deterministic breadth-first traversal, guards cycles with a visited set, and records the identifier-bearing file plus the module path chain that led to it. Only exact identifiers already extracted from reached files are emitted.

This is a static source-level candidate relationship. It does not establish runtime loading, semantic use, contract ownership, consumer assignment, or approval. Unresolved edges are not traversed, and files outside the bounded inventory are not inferred.

### Import extraction scope clarification — 2026-11-12

The extractor now uses the repository's TypeScript compiler API to parse static `import`, `import type`, `export ... from`, and type-level `import("./module").Type` references. It records only relative literal module specifiers. Executable dynamic `import()` calls, computed imports, and imports embedded in comments/non-code text are excluded. AST extraction improves syntax fidelity but does not make the resolver a complete TypeScript or bundler module-resolution implementation.

### Reachability traversal boundedness — 2026-11-12

The breadth-first traversal now de-duplicates targets at enqueue time. This bounds queue growth for repeated edges and cycles while preserving deterministic shortest discovered module chains. A cycle regression fixture verifies that cyclic imports do not recurse indefinitely.

### Scan-root symbolic-link boundary — 2026-11-12

Caller-supplied scan roots are checked component-by-component for symbolic links before traversal. Roots that traverse a symbolic link are rejected, even when the link resolves inside the repository; roots resolving outside the canonical repository root are also rejected.

### Optional scan roots — 2026-11-12

Configured roots that do not exist are skipped, preserving the scanner's prior optional-root behavior. Missing path components are not mistaken for symbolic links; existing path components are still checked for symbolic links before traversal.

### tsconfig path-alias evidence — 2026-11-12

The resolver now reads the repository's `tsconfig.json` with the TypeScript compiler API and resolves relative literal imports plus specifiers matching declared `compilerOptions.paths`. Alias resolution is constrained to the canonical repository root and rejects symlink-traversing targets. This covers the checked-in `@/*` and `@higgsfield-ai/icons/*` mappings. Bare package imports, Vite-only aliases not mirrored in `paths`, and package/runtime resolution are not inferred.

### Alias and serialized-path safety regression — 2026-11-12

The tsconfig-alias regression fixture now verifies that an alias resolving through a symlink directory remains unresolved. The JSON Schema also constrains module targets, reachable identifier source paths, and every module-chain entry to repository-relative paths without parent-directory traversal.

### Workspace package coverage — 2026-11-12

The default scan roots now include `packages`, matching the repository's declared Bun/npm workspace glob `packages/*`. This ensures local workspace package source is included in identifier and static module-reference evidence. The root remains optional and is safely skipped if absent.

### Module-edge kind classification — schema 1.1.0

The inventory schema and emitted payload are now versioned at `1.1.0`. Every module-reference record carries a `kind`: `import`, `import_type`, `export`, `export_type`, or `import_type_query`. This distinguishes runtime import candidates from type-only and re-export edges without treating any edge as an approved contract dependency.

### Module parser input and declaration coverage — 2026-11-12

AST module parsing is restricted to TypeScript/JavaScript source extensions; Markdown, SQL, and JSON text are not parsed as source modules, preventing code examples and prose from creating import edges. Relative resolution now includes `.d.mts` and `.d.cts` declarations and their conventional `index.*` forms.

### Module-reference classification contract 1.2.0 — 2026-11-12

The inventory payload and schema are now versioned at `1.2.0`. Static module-reference kinds include `import_equals` for TypeScript external-module import assignments. Inline type-only named imports such as `import { type T } from "..."` are classified as `import_type` when all imported specifiers are type-only; mixed value/type imports remain `import`. The parser still excludes executable dynamic imports and bare package specifiers.

### Local workspace package export resolution — 2026-11-12

The resolver now reads direct string targets from each non-symlink `packages/*/package.json` `exports` map and adds package-root, named-subpath, and single-wildcard mappings to the TypeScript resolver. Export targets are constrained to remain inside their package directory. Conditional export objects, non-string export targets, package imports outside the local workspace, and Vite runtime-only resolution remain outside this evidence resolver.

### Workspace resolver repository-level verification — 2026-11-12

The repository CLI integration test now asserts that real imports `@higgsfield/fnf/media` and `@higgsfield/quanta/avatar` resolve to local workspace source files. The resolver handles the current workspace manifests' direct string export targets, including root, named subpath, and single-wildcard entries. Conditional export objects and package resolution outside `packages/*` are not inferred.

### TypeScript module resolution and overlapping roots — 2026-11-12

Relative imports and configured/workspace aliases now use the TypeScript compiler's module resolver, with JavaScript resolution enabled for inventory discovery and symlink preservation enabled so repository-boundary checks can reject symlink traversal. Caller-supplied repeated roots are normalized, and overlapping roots no longer duplicate file evidence. The resolver remains constrained to the repository root and retains unresolved records when resolution fails.

### External and built-in module reference inventory — schema 1.3.0

The inventory now records all literal static import/export specifiers, not only relative paths and configured aliases. The payload/schema version is `1.3.0`. Resolution states distinguish repository files, unresolved relative paths, unresolved configured path aliases, unresolved runtime aliases (`@/`, `~/`), external package specifiers, and Node built-ins. External package and built-in edges have null `target_path`; they are evidence records, not resolved source files. Executable dynamic imports remain intentionally excluded.

The alias-symlink fixture now uses the dedicated `path_alias_unresolved` status rather than the relative-path status. External package and Node builtin reference classification is covered by synthetic tests, including explicit exclusion of executable dynamic imports.

### CommonJS literal require edges — schema 1.4.0

The inventory payload/schema version is now `1.4.0`. TypeScript/JavaScript AST traversal also captures one-argument literal `require("...")` calls as `require_call` references. Relative require targets use the TypeScript resolver; bare package and Node builtin specifiers use the same non-file classification as ESM imports. Non-literal require calls and executable dynamic `import()` calls remain excluded.

### Literal dynamic imports and CommonJS loading evidence — inventory 1.5.0

The AST scanner records literal `import("./module")` calls (including calls with import attributes) as `dynamic_import`. It records direct `require("./module")` and `module.require("./module")` calls as `require_call`. Dynamic import expressions whose argument is not a string literal are intentionally omitted because their target cannot be established statically. Schema descriptions now make these semantics explicit.

### Module-reference kind summary — inventory 1.6.0

The top-level inventory now emits a deterministic `module_reference_kind_summary` containing all eight supported syntax kinds, including zero-count kinds. The eight counters sum to `module_references_found`. This allows reviewers to distinguish runtime imports, type-only imports, re-exports, import assignments, CommonJS calls, and literal dynamic imports without scanning every file record.

### Reachability chain semantics

For each origin file, the breadth-first traversal records one deterministic shortest discovered module chain to each reachable evidence-bearing file. It does not enumerate every alternate route. This keeps cyclic graphs bounded and output stable while preserving a traceable representative path; the chain remains candidate evidence only.

### Reachable identifier summary — inventory 1.7.0

The top-level output now reports `reachable_identifier_candidates_found` and `files_with_reachable_identifiers`. These counters reconcile directly with the per-file candidate arrays, allowing impact-review triage without changing the non-authorizing evidence model.

### TypeScript config symlink guard — 2026-11-12

The inventory refuses a symlinked root `tsconfig.json` before reading compiler options. This prevents config discovery from following a repository entry to an external file. A regression test verifies the rejection; ordinary in-repository config parsing and the no-config workspace fallback remain unchanged.

### Module-resolution outcome summary — inventory 1.8.0

A deterministic six-outcome `module_reference_resolution_summary` now reports counts for resolved, relative-unresolved, path-alias-unresolved, runtime-alias-unresolved, external-package-unresolved, and built-in module references. All six outcomes are present, including zero-count entries, and their counters reconcile to `module_references_found`.

### Canonical scan-root handling

Caller-supplied scan roots are now normalized to repository-relative POSIX paths, duplicate aliases such as `./schemas` and `schemas` are collapsed, and descendant roots are removed when an ancestor is already scanned. Explicit roots under excluded directories (for example `node_modules`) are skipped, so callers cannot bypass the scanner's exclusion policy by naming a nested path directly.

## 9. Runtime registry strictness — 2026-11-12

The consumer resolver now rejects unsupported properties at three selected-record boundaries:

- Registry root: only `registry_id`, `version`, `status`, and `consumers` are accepted.
- Selected consumer entry: only the declared identity, review state, prerequisite list, and review-evidence fields are accepted.
- Each prerequisite record: only exact `contract_id` and `version` fields are accepted.

This mirrors the schema's `additionalProperties: false` behavior at the runtime resolver boundary, so unrecognized metadata cannot silently influence a selected consumer's result. Validation remains consumer-scoped for unrelated entries while the migration-parity evaluator retains its separate whole-registry integrity check.

**Regression coverage added:** unsupported root, consumer-entry, and prerequisite-record fields all produce `configuration_error`; `implementation_authorized` remains false.

**Verification:** resolver implementation commit `6617d08127769b1f10b274afc5786a845e528222` — CircleCI passed. Regression-test commit `6db9f89396396c1cc43454d003e6ce7c4b07483f` — CircleCI pending at report time. The tests are not marked CI-verified until that run completes.


## 12. CI-executed evidence inventory artifact — 2026-11-12

The read-only `bun run pdse:inventory` command is now invoked in the branch's CircleCI verify job after the full test suite and local D1 migration smoke test. The generated JSON is stored as a CircleCI artifact at `pdse/pdse-source-evidence-inventory.json` for that run.

This makes the current-head source-evidence snapshot retrievable from CI rather than relying only on source-level test fixtures. It does not change the scanner's meaning: identifier sightings and resolved static relative imports are evidence candidates only; they do not establish a consumer-to-contract dependency, runtime reachability, owner review, or approval. The output remains marked `consumer_assignment: not_performed`, `review_state: evidence_pending_owner_review`, and `implementation_authorized: false`.

**Verification boundary:** this workflow change is not considered accepted until CircleCI succeeds on the exact resulting commit and the artifact is confirmed present in that run. The inventory command does not write to the repository source tree in developer/production runtime; the output file is created only in the ephemeral CI checkout for artifact collection. No registry entry was reviewed or populated, and no analyzer semantics were changed.

## 13. Partial workstream source-review matrix — 2026-11-12

A separate evidence matrix now records bounded source review for GOV, SEC, DSN, UX and UI:

- `docs/PDSE-WORKSTREAM-SOURCE-REVIEW-MATRIX-20261112.md`
- Source checkpoint: `d5f0237d9996e6d15240d239d1ec22737e02d536`
- The matrix records what exact source evidence establishes and what it does not establish. In particular, it does not equate route/import/test presence with a required contract assignment.
- The current checked-in UI surface contract is `PDSE-UI-SURFACE-CONTRACT@1.5.0`, state `draft`. References to 1.2.0 in earlier audit notes are historical checkpoints, not the current schema version.
- The UI journey test verifies source-level navigation and server-authorization assertions; it is not a browser-based accessibility, visual-regression or end-to-end test.
- The registry remains `inventory_pending`; no consumer entry was promoted and no `required_contracts` value was populated. ARC, FIN, DB, BE, API, EXT, QA, DOC, REL and INT remain outside this partial review.

This is a documentation evidence checkpoint only. It does not replace owner review or authorize consumer-map, manifest, analyzer, UI runtime, or security changes.
