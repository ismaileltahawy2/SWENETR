> **ARCHIVED — 2026-12-07.** Historical public-page access audit; current access controls require fresh verification.
> Preserved below as historical evidence only. It is not current policy, architecture, priority, implementation status or authorization. Consult `docs/KNOWLEDGE-BASE-INDEX.md` and `docs/ARCHITECTURE-GOVERNANCE-AND-PRIORITY-ORDER.md` for current authority.

---

# P0-A — CBE public exchange-rate page access audit

**Audit date:** 2026-11-07  
**Branch:** `fix/commission-reserve-terminal-states`  
**Scope:** Read-only inspection of official public CBE pages; no runtime integration or legal determination.

## 1. Official current-rate page

Inspected:

- Official CBE exchange rates: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates
- Official CBE average/client-market rates page: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- Official historical-data page: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates/historical-data
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer

The current-rate page was successfully extracted through a browser-backed public-page reader on 2026-11-07. It visibly exposes an HTML table with a publication/rate date, Currency, Buy and Sell columns. The observed table stated "Rates for Date: 05/11/2026" and "This page was last updated 05 Nov 2026". It showed 18 currency rows. Representative source-published values:

- US Dollar: Buy 53.8726, Sell 54.0120 EGP per USD.
- Euro: Buy 60.4504, Sell 60.6123 EGP per EUR.
- Japanese Yen 100: Buy 34.0083, Sell 34.1049 EGP per 100 JPY.

These are dated audit observations, not live/current quotes and not values to hardcode. The source's per-100-unit label must be preserved; do not normalize it silently.

## 2. Series separation

The separate CBE rates page is titled "Exchange Rates" and, in the inspected snapshot, its table section is labelled "Average Market Rate in EGP" with a distinct 05 Nov 2026 date and different values. It must not be substituted for or merged with the "CBE Official Exchange rates" series. Preserve the exact series identity in any future quote record and UI attribution.

## 3. Historical interface

The official historical-data page exposes a date-duration selection interface. The inspected page did not expose a populated data table, CSV/XLSX download link, or an explicit public API endpoint in its ordinary visible links. Its extracted page showed loading/error placeholder text ("Searching data..." / "Oops! Something went wrong.") with no result. This does not prove no backend endpoint exists; it means no stable public machine-readable contract was established by this bounded inspection.

## 4. Retrieval/access findings

- The ordinary web open request to the official current-rate page was rejected by the origin ("The requested URL was rejected. Please consult with your administrator.").
- A separate browser-backed public-page extraction could read the visible current-rate table successfully.
- The visible current-rate page exposes the table as page content; no documented API, JSON feed, CSV download, ETag/Last-Modified contract, or supported developer interface was identified in the inspected page output.
- Browser-backed extraction availability does not prove that SWENETR's Bun/edge runtime can directly fetch the origin. Nor does it establish an API contract, stability, rate limits, caching permission, or a supported automated ingestion path.
- Do not use a third-party intermediary (including AllRatesToday, Fexant, or another aggregator) as if it were CBE itself. Such services are not the CBE publisher and would require a separate source/provenance/rights decision.
- Do not reverse-engineer hidden endpoints or bypass origin controls. If a future official page fetch is used, it must be an ordinary public request, respect access controls and rate limits, and pass explicit HTML/table schema validation.

## 5. Owner decision and risk boundary

The owner has directed SWENETR to proceed on the operational assumption that CBE's officially public data may be used for the limited indicative product-display purpose. That owner decision removes a separate bespoke permission request as a project approval prerequisite. It is not a legal opinion, a licence issued by CBE, or proof that a hidden API/scraping route is authorized. The CBE disclaimer (10 Mar 2026) states that website content is CBE copyright, describes personal-use/short-extract/hyperlink use, and requires source attribution and accurate reproduction; the owner has chosen to accept the project-level risk assumption for the narrowly scoped public-data use. Keep the disclaimer and this owner decision visible in the source record. If CBE publishes contrary terms or objects, suspend the feed and escalate to the owner.

## 6. Implementation disposition

**Status: source values are verifiably published on the official page; stable automated retrieval contract is not yet verified.**

Do not activate a live provider client or scheduled ingestion based only on this audit. Next safe step is a bounded runtime-access spike in the supported server environment, using one ordinary GET to the official public page (no browser automation proxy), then validate:
1. HTTP success and acceptable content type/size.
2. Exact expected page identity/title and explicit publication date.
3. A unique table with expected Currency/Buy/Sell headers and known rows.
4. Numeric parsing that preserves source decimal text and unit multiplier (e.g. JPY per 100).
5. Rejection of duplicate currencies, missing values, malformed numbers, unknown units, wrong series, stale dates, and page-layout changes.
6. No writes to financial conversion/ledger tables and no effect on checkout/order/commission/inventory/settlement/payout.
7. Fail-closed behavior: if origin fetch, date validation, schema validation, or freshness fails, display the merchant's original price/currency only.

Until the runtime-access spike succeeds, use original-price-only behavior. Do not route production retrieval through the paid TinyFish browser service; it is a research/audit tool here, not a SWENETR provider.

## 7. Non-actions

No endpoint URL was guessed. No hidden API was called. No scraper, API client, worker, credential, quote cache, schema, migration, display preference, UI conversion, or financial behavior was activated. No live quote is approved by this audit. No local Bun test or production runtime test is claimed.


## 8. SWENETR runtime target — implementation implications

The active branch's `src/server.ts` is a Worker-style fetch entry point, and `src/lib/bindings.server.ts` imports `env` from `cloudflare:workers`. The root package scripts include Cloudflare build mode (`build:cloudflare`) and Bun tests. This confirms that a production retrieval spike must target the supported Cloudflare Worker runtime, not assume a desktop Node-only process.

A safe implementation sequence, if/when runtime work is authorized:
- Keep the provider adapter server-only; never expose CBE page fetching to the browser.
- Use the Worker runtime's ordinary global `fetch` with a strict timeout/response-size bound and a single canonical CBE URL.
- Parse only the intended official rates table; do not accept the separate Average Market Rate/Client Rate page.
- Avoid adding an HTML parser dependency until a minimal fixture proves it is necessary. Do not parse a live page with brittle positional regexes; if a robust parser is required, compare a small maintained dependency against a Worker-compatible native parsing strategy and record the zero-cost dependency decision.
- Keep the first implementation as a non-scheduled, manually invoked/read-only diagnostic or test-only probe if possible. Do not add a cron worker, public cache, customer preference, or production quote path before source validation and UI design are separately approved.
- Use fixture-driven tests for table identity, date, row uniqueness, numeric parsing, and per-100-unit scaling. Live origin access should be an opt-in diagnostic outside the deterministic unit-test suite.
- No real origin request has been run from a SWENETR Cloudflare Worker runtime in this audit. No deployment or staging environment was used.

The user-local Windows 7 environment is not a reliable place to claim a Cloudflare runtime probe; do not claim such a probe or local Bun test without evidence.


## 9. Additional public API/provider search — 2026-11-07

A follow-up search for a documented CBE developer API or official machine-readable feed did not identify a first-party CBE API specification, developer portal, public JSON contract, or downloadable current-rate dataset. Search results did surface third-party services that expose CBE-labelled rates through their own APIs and describe ingestion from CBE's published table. Those are intermediary services, not CBE-operated endpoints; their existence does not establish CBE endorsement, source authorization, exact fidelity, update guarantees, or suitability as the authoritative SWENETR source.

Disposition:
- Keep the Central Bank of Egypt's own Official Exchange Rates page as the selected publisher/source.
- Do not silently substitute AllRatesToday, Fexant, GlobalExchangeRates, or another aggregator for CBE. A third-party feed would require a separate owner decision covering provider identity, provenance, terms, costs/quotas, failure modes, and reconciliation against the official CBE page.
- Do not add API keys, credentials, paid quotas, third-party SDKs, or external provider dependencies under the current CBE-only decision.
- No official CBE API contract has been verified by this search. This is a bounded search result, not proof that no private, unpublished, or newly introduced official interface exists.
- The implementation gate remains an ordinary direct GET to the canonical public CBE page from a supported Cloudflare Worker-compatible environment, with bounded response handling and strict validation. If that cannot be executed without bypassing origin controls, preserve original-price-only display and escalate the technical blocker rather than route around it.

This search changed no runtime code, dependency, secret, schema, migration, cache, UI, financial path, or deployment.


## 10. Existing local Workerd diagnostic is not a CBE network probe — 2026-11-07

A source review found an existing diagnostic pair:
- `scripts/check-currency-precision-runtime.mjs`
- `scripts/currency-precision-worker-probe.mjs`

The script starts Wrangler local dev with a dedicated probe entry and compares Bun versus local Workerd `Intl.NumberFormat` currency precision against a small regression vector. The probe handler only returns runtime version metadata and the precision cases. It does not issue an outbound request to CBE, inspect HTTP response headers, parse the CBE HTML table, or validate network reachability.

Therefore, the existence of this local Workerd harness must not be reported as evidence that the CBE page is reachable from Workerd or from Cloudflare's deployed runtime. It may provide a useful execution pattern for an isolated diagnostic, but the CBE test must remain a distinct, opt-in network test with explicit origin access and no production schedule. The configured compatibility date is 2026-10-12 with `nodejs_compat`; any diagnostic must be tested against this project's actual configuration and remain server-side.

No code or test was added or run in this review.


## 11. Existing commerce guard source cross-check — 2026-11-07

Read-only inspection of the active branch's `src/lib/api/commerce.functions.ts` confirms:

- `createProduct` validates the entered major-unit price with two minor digits and inserts the product currency as the SQL literal `'EGP'`; no caller-supplied currency can enter through this writer.
- `placeOrder` loads the product's persisted currency and explicitly rejects any value other than `EGP`. This rejection occurs before the merchant-listed price calculation, buyer-paid commission calculation, and the subsequent stock-reservation update / order insertion.
- The currency guard is an existing transaction/commerce restriction, not a display-currency restriction. It must remain intact while CBE display-source work proceeds.
- The CBE display quote path must remain read-only and separate from these writers. It must not supply a currency value to `createProduct` or `placeOrder`, nor alter product/order currency snapshots.

This is a source inspection only. It does not establish database migration coverage, test coverage, or runtime behavior; those require separate migration/test inspection. No commerce code or database object was changed.


## 12. Initial commerce schema constraint boundary — 2026-11-07

Read-only inspection of `migrations/0002_commerce_core.sql` confirms the original `products.currency` and `orders.currency` columns are text columns with `DEFAULT 'EGP'`; this initial migration does not declare a currency allow-list CHECK constraint on either column. The active `createProduct` and `placeOrder` application handlers provide EGP-only write/transaction guards, but the initial schema alone is not a database-level proof that every possible writer or historical row is EGP.

Scope limitation:
- This finding is specifically about migration `0002_commerce_core.sql`; it does not establish the complete current migration chain or whether a later additive migration adds stronger constraints.
- The previously referenced migration filenames `0153_buyer_paid_commission_snapshot_egp_gate.sql` and `0154_order_allocation_currency_equality.sql` were not found at those exact paths on the inspected branch. Do not cite those names as verified migration evidence until the actual migration paths are located.
- No migration was changed. Do not add a CHECK constraint or rebuild a populated table based only on this partial inspection; first locate and audit the full ordered migration set, current schema, existing rows, all writers, and compatibility implications.
- The display FX design remains read-only and must not weaken the existing application guards or write FX-derived values into commerce records.


## 13. Full located commerce currency and buyer-paid snapshot guards — 2026-11-07

The actual migration directory on the inspected branch contains `0050_commerce_currency_code_shape.sql`, `0153_buyer_paid_commission_order_snapshot.sql`, and `0154_commission_allocation_order_snapshot_guard.sql`. The earlier migration numbers were correct; only the assumed descriptive filenames were wrong.

Verified schema behavior:
- Migration 0050 adds INSERT/UPDATE triggers for products and orders (and INSERT for commission allocations) that enforce exactly three uppercase ASCII letters. It explicitly validates code shape only, not an allow-list. Therefore it does not enforce EGP-only product/order currency.
- Migration 0153 adds the immutable buyer-paid commission snapshot. A snapshot marked required=1 must use EGP and the fixed 250bp buyer-pays policy with internally consistent amounts. Its fulfillment trigger rejects any fulfilled order lacking that complete snapshot. The default flag remains 0 for legacy compatibility; such rows cannot be fulfilled under this trigger until reconciled.
- Migration 0154 binds allocation gross, currency, commission, rate and split versions to the order snapshot. A legacy order with snapshot_required=0 is not accepted as fulfillment evidence; a separate trigger blocks accepted→fulfilled transition for it.
- The current `placeOrder` writer was inspected in this branch: it rejects a non-EGP product before listed-price/commission arithmetic and before the batch that reserves stock and inserts the order. Its INSERT explicitly writes `commission_snapshot_required=1` and all policy/amount snapshot fields. Thus normal new orders follow the guarded path.
- The current `createProduct` writer inserts literal `'EGP'`; no product-currency update writer was found in the repository code search. This does not prove external/direct SQL writers cannot bypass the application convention.

Remaining database-level gap:
- Products can still carry any three-letter uppercase currency through direct SQL because migration 0050 checks shape, not EGP. The order table also permits such codes at insertion, although a new required buyer-paid snapshot must be EGP and fulfillment is guarded.
- No production D1 database or populated production dataset was queried. Existing-row distribution, migration application state, and legacy order counts remain unverified.
- Do not add a product EGP-only database trigger yet. First establish all product write paths, current live schema/migration state, and whether any historical non-EGP rows exist; any future constraint must preserve read-only display-currency behavior without mutating stored product currency.
- The complete directory listing shows migration numbering gaps and parallel 0116–0119 names; never infer migration application order solely from filename lexical sort without reviewing the migration runner's ordering semantics.

No schema or runtime behavior was changed by this audit.


## 14. Migration ordering and production-data safety — 2026-11-07

- The repository's SQLite migration test harness enumerates `migrations/`, filters numbered SQL files, and applies them using JavaScript lexical `.sort()`. This is an observed test-harness convention, not proof of the exact production D1 migration state.
- The branch's migration directory has repeated numeric prefixes (0116, 0117, 0118, 0119) with distinct filenames, and later gaps before 0153. The test harness therefore orders same-prefix migrations lexically by the full filename. No migration runner change is proposed in this audit.
- Repository deployment documentation warns that Higgsfield preview and production share one D1 database; a preview migration can affect production data. No live D1 query, migration apply, seed, or write was attempted.
- Existing SQLite tests apply all migrations to an in-memory database, which validates migration compatibility only if those tests are actually run. A source inspection is not a test result.
- Before any database-level EGP constraint is considered, require a separately provisioned isolated D1 database or verified backup/rollback path, then inspect schema and row distributions read-only. Do not run exploratory migration commands against the shared preview/production binding.


## 15. Recheck of source freshness and target-branch migration-test presence — 2026-11-07

### CBE freshness observation
- A fresh web search result for the official CBE Official Exchange Rates page reports the latest visible rate date as 29 Oct 2026 and labels the page last updated 29 Oct 2026. The official page result is therefore at least nine calendar days behind the current audit date (07 Nov 2026) in the available indexed snapshot.
- A direct ordinary open of the official page was rejected by the CBE origin with the generic administrator rejection response. This is not evidence that all clients or Worker runtime GETs are blocked, but it prevents treating the search-index result as a live page fetch.
- The prior browser-backed extraction that observed 05 Nov 2026 remains historical evidence only. It does not establish the current page freshness on 07 Nov.
- Disposition: do not publish a CBE-derived amount as a current indicative quote when the source publication date is outside the eventual freshness threshold. Until direct runtime retrieval and freshness validation pass, display original product price only. Do not silently reuse the 29 Oct indexed values.
- A TinyFish browser attempt could not start because the connected TinyFish wallet balance is negative. No top-up was made; paid browser automation remains excluded from the free-tools-first path.

### Target-branch test presence correction
- A direct GitHub Contents lookup for `tests/referral-settlement-writer-sqlite.test.ts` at `fix/commission-reserve-terminal-states` returned 404, including at the inspected branch head. Therefore the previously recorded migration-harness description must not be treated as verified test coverage on this target branch.
- GitHub code search finds that test file on the repository's other/default-branch side (commit `5fc316ca80eec539a3a59c37047f6916a1680c9a`). A compare between that commit and the target branch reports divergent histories. The test must not be assumed to exist on or validate this target branch.
- No cross-branch cherry-pick or test copy was performed. Before claiming migration coverage, locate the actual migration tests present on this branch or add a branch-specific test after reviewing its dependencies and intended scope.

No application code, migration, database, source provider, cache, or deployment was changed by this recheck.


## Opt-in local Workerd direct-GET diagnostic added — 2026-11-07

- Added `scripts/cbe-worker-access-probe.mjs`: one ordinary server-side GET to the official CBE Official Exchange Rates URL from a local Workerd Worker, with a 12-second timeout and a 1 MiB response cap. It records status, final URL, content type, cache validators, response date, body size/hash, page/table-label indicators, and date candidates. It does not emit rate values, parse or approve quotes, use a browser/proxy, or bypass access controls.
- Added `scripts/check-cbe-worker-access.mjs` and the explicit package command `bun run probe:cbe:worker`. The runner first checks a local readiness endpoint, then triggers exactly one origin request and writes a diagnostic report to `test-results/cbe-worker-access.json`.
- This command is opt-in and is not part of the normal test suite or CI job. It has not been executed in this environment; no direct GET success/failure is claimed.
- A successful local Workerd result would prove only local Workerd egress and basic page transport/identity signals, not production Cloudflare egress, source licensing, HTML parser correctness, or freshness policy. Production ingestion remains blocked.

- The transport gate also requires the final redirected host to be exactly `www.cbe.org.eg`; a redirect to a third-party host cannot pass the probe's acceptance condition.


## Local Workerd transport probe — successful CI execution — 2026-11-07

A one-time diagnostic was run on the isolated branch `diagnostic/cbe-worker-access-20261107`, using a dedicated minimal Wrangler config (`wrangler.cbe-probe.jsonc`) with no production assets or D1 binding. The runner started a local Workerd worker and made exactly one ordinary GET to the official CBE Official Exchange Rates page. CircleCI `ci/circleci: verify` passed for probe commit `2a8d7aa9cce8e6bb20ba78d29a9e84bacd796e46`.

The runner exits successfully only when all of these checks pass: origin response is HTTP 200/OK; final URL host is exactly `www.cbe.org.eg`; response is HTML and no larger than 1 MiB; Currency, Buy, and Sell labels are present; the Official Exchange Rates series label is present; and the Average Market/Client series label is absent. Therefore these basic transport, final-host, response-size, and series-identity checks passed in local Workerd under the CircleCI runner.

**What this does not establish:** the actual publication date value/freshness, exact table DOM structure, row completeness, currency-code uniqueness, numeric parsing, quote-side/unit correctness, parser correctness, ETag/Last-Modified behavior, source terms/licensing, or production Cloudflare Worker egress. The script explicitly reports `parserValidated: false`; the probe does not parse or emit rates. The artifact report was generated by the runner, but its detailed headers/date/hash were not independently inspected in this audit; do not infer them.

**Updated disposition:** basic local Workerd direct GET is no longer an open transport blocker. Continue with an authentic official-page fixture and a bounded deterministic parser/validation design, then freshness-policy tests. Until publication date and parsed rows are independently verified, display the original product price only. Do not enable a production provider, cache, customer-facing converted amount, or financial FX behavior. The diagnostic branch is isolated and is not merged into the active target branch.


## Rendered official-page structure and publication-date recheck — 2026-11-07

A fresh browser-rendered extraction of the exact official URL was obtained on 07 Nov 2026:

- URL: `https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates`
- Page title: `CBE Exchange Rates`
- Page label: `CBE Official Exchange rates and prices are expressed in pounds.`
- Publication label: `Rates for Date: 05/11/2026`; page also reports `Last Updated: 05 Nov 2026` and `This page was last updated 05 Nov 2026`.
- Semantic table: one table with a header row exactly `Currency | Buy | Sell` and 18 currency rows.
- Currency labels observed: US Dollar, Euro, Pound Sterling, Canadian Dollar, Danish Krone, Norwegian Krone, Swedish Krona, Swiss Franc, Japanese Yen 100, Saudi Riyal, Kuwaiti Dinar, UAE Dirham, Australian Dollar, Bahraini Dinar, Omani Riyal, Qatari Riyal, Jordanian Dinar, Chinese Yuan.
- The source explicitly says rates are expressed in pounds. The Japanese Yen row is explicitly quoted per 100 JPY; the other rows are presented as single-currency units in the displayed table. Preserve the source's unit scale; never normalize JPY 100 as a one-yen quote without an exact decimal rescale.
- The source snapshot is dated 05 Nov, two calendar days before this 07 Nov audit. That aligns with the most recent Egyptian business-day publication visible in this snapshot, but no final maximum-age/holiday freshness policy has yet been owner-approved.

The extracted HTML is a browser-normalized semantic representation, not the raw origin response body. It is useful evidence for the visible table contract and exact publication labels, but it must not be mislabeled as a raw Worker HTML fixture. The local Workerd probe independently passed basic transport/series-marker checks; neither result alone validates the raw DOM structure seen by the production parser.

**Next parser gate:** obtain a controlled raw-body excerpt from the successful local Workerd response (or an equivalently trustworthy origin capture), retain only the attributed rates table and publication labels needed for tests, and add deterministic cases for 18-row completeness, exact headers, unique currency mapping, decimal precision, JPY 100-unit scale, date extraction, missing/duplicate/unknown rows, malformed numbers, and stale publication dates. Until that gate passes, display original product price only.


### Diagnostic-only raw table structure validation — 2026-11-07

An isolated branch run now goes beyond the initial transport probe. The diagnostic worker retains the bounded official-page table fragment (maximum 256 KiB) from the same ordinary Workerd GET. The runner validates the live response structure before marking the diagnostic successful: exactly one table; 19 `<tr>` rows (one header plus 18 currency rows); exact `Currency | Buy | Sell` header; exact reviewed 18-label currency set with no duplicates; three cells per row; four fractional decimal digits for both sides; positive values; buy not greater than sell; and explicit `Japanese Yen 100` scale metadata. It also requires an explicit English publication-date candidate. The table fragment and parsed diagnostic JSON are stored as CircleCI artifacts.

CircleCI `ci/circleci: verify` passed for diagnostic commit `390c959a7a84512d0834fd663e1260c09093015f`, which includes the bounded table capture and structural validation, and for `ccffdfc4ca1e17f775b4dddbf9f1543b3bfc7bf1`, which additionally stores the parsed JSON artifact. The exact-integer comparison correction (scaled `BigInt`, not floating-point quote ordering) and response-hash field-name correction passed `ci/circleci: verify` on diagnostic commit `aea4c28d8963cc7049e8a884cf3029f809a9d9fd`.

This is a live-source diagnostic check, not a production parser or an immutable fixture test. The HTML fragment was stored as an artifact but has not been independently inspected byte-for-byte in this review. The expected 18-row contract is intentionally strict: a new/renamed/removed currency or changed markup fails closed and requires review. No production provider, cache, database schema, display conversion, or financial FX path was enabled.

### Evidence correction — diagnostic table extractor regex — 2026-11-07

A post-pass source review found that the first version of the diagnostic-only `extractTableHtml` regex was over-escaped. Therefore the earlier green diagnostic commits must **not** be cited as proof that a raw table fragment was extracted or structurally validated; they prove only the checks actually exercised by that run, and the previous table-validation claim is withdrawn. The extraction regex and UTF-8 byte cap were corrected on isolated diagnostic branch commit `9578a10fcca8fd65d78792b088b0ccfc7f55f9f0`; the response digest label was corrected on `eddafd7a7534c33813b566547b9fc448a0ea5ee8`. Exact-head CircleCI for the runner commit is pending at this note. The live table parser/fixture gate remains open until the corrected run passes and the stored artifact is reviewed.


### Corrected extractor run result — 2026-11-07

The corrected diagnostic exact-head run completed successfully: `ci/circleci: verify` passed for `eddafd7a7534c33813b566547b9fc448a0ea5ee8` on the isolated diagnostic branch. Because the corrected runner fails the job if no table fragment is captured, and then checks the exact table count/header/row set/precision/ordering/date conditions, this run is evidence that the live response passed those diagnostic assertions. It also writes the bounded HTML table fragment and parsed summary as CI artifacts. The artifacts have not been independently inspected byte-for-byte in this review, so source fixture approval remains open. This corrects the previous note that the result was pending; the earlier over-escaped implementation remains withdrawn as evidence.


### Shared strict parser and live Workerd execution — 2026-11-07

Added `src/lib/commerce/cbe-official-rates-parser.ts` as a pure, read-only parser. It accepts only the CBE Official Exchange Rates series, explicitly requires pound denomination, requires exactly one `Rates for Date` and one `Last Updated` value with matching valid calendar dates, requires one table with exact Currency/Buy/Sell headers and the reviewed 18-row currency set, preserves all quote strings at four decimal places, uses exact `BigInt` ordering checks, and retains the JPY per-100 unit. Unknown/duplicate/missing rows, malformed values, wrong series, date mismatch, oversized input, and structural changes fail closed.

The parser has a normalized semantic fixture (explicitly not raw-origin HTML) and regression tests in `tests/cbe-official-rates-parser.test.ts`. The full configured CircleCI verification passed on active-branch commit `0fd2798bae14c4356e5ef9e617a9f981e3e07888`. The same parser module was copied to the isolated diagnostic branch and executed against the live raw CBE response inside local Workerd; the exact diagnostic commit `c1cdd347baf98c9d1fb8efc421faf65cf606fac5` passed CircleCI. The diagnostic runner also independently compares parsed output with the bounded extracted table rows.

This is still not production activation: the parser is not imported by any product/worker runtime path, no display quote cache/provider/UI is enabled, and no price conversion is performed. The artifact bytes remain unreviewed outside CircleCI. The parser checks publication-date consistency but does not decide freshness; the maximum-age/weekend/holiday policy remains open. Original-price-only fallback remains mandatory.

### Date-only freshness primitive — 2026-11-07

Added `src/lib/commerce/cbe-official-rates-freshness.ts`, a pure date-only predicate that requires three explicit inputs: CBE `publishedOn`, the current Egypt-local calendar date, and `maxAgeDays`. It validates real Gregorian dates, rejects future publications, and checks the exact calendar-age boundary. It has no default threshold and deliberately does not infer weekends or public holidays. The focused tests pass in the full CircleCI verification on exact active-branch commit `d289d1b47ebe63f7d5a9aca1a5a895acf30217e7`.

This helper is not connected to a serving path. The freshness policy is still an owner gate: choose an acceptable age and determine how the Friday/Saturday weekend and official holidays should affect display eligibility. Until that is approved and wired, no CBE quote is served to customers; show the original product price only.

### Isolated read-only CBE provider adapter — 2026-11-08

The direct official-page access probe and strict parser now have an isolated application-side read-only adapter at `src/lib/commerce/cbe-official-rates-provider.ts`. The adapter makes one ordinary HTTPS GET to the exact official CBE page, validates same-origin HTTPS redirects manually before following (maximum three), rejects automatic/untracked redirects, requires the final response URL to match the validated request, accepts only `www.cbe.org.eg`, HTTP 200 and HTML/UTF-8, enforces a 1 MiB streaming response cap, hashes raw response bytes, invokes the strict parser, and applies the date-only freshness predicate with an explicit caller-supplied threshold. No hidden endpoint, alternate provider, proxy, custom identity, or access-control bypass is used.

Provider tests cover server-derived UTC retrieval time and Cairo date, mandatory freshness threshold, manual redirect validation, automatic/off-origin redirect rejection, HTTP/content type, response size, UTF-8, parser errors, stale publication dates, and response digest. CircleCI passed on exact provider/test head `1b9e5c5fa1e2c892470b7fdeb20731376fae5ef2`: https://app.circleci.com/workflow/d584451b-fc78-4b93-87ce-767f7233f304/job/43602104-2a07-4859-832f-b564c9a142de.

The adapter is not imported by a product runtime route and has no DB/cache dependency. No converted amount is calculated or served. The owner must still choose the maximum publication age and holiday/weekend behavior before any quote can be used; no threshold default was added. The provider implementation is therefore a tested read-only primitive, not a customer-facing or production-enabled feed.


**Redirect hardening follow-up:** the read-only adapter now uses `redirect: "manual"` and validates every redirect target before following it. Only HTTPS `www.cbe.org.eg` is allowed; credentials and nonstandard ports are rejected; redirect count is capped at three. A regression confirms an off-origin Location is rejected after the first response without issuing a request to the foreign host. CircleCI passed on exact code/test head `9b281885ea36fd37b633be41175808e5e4980b56`.

## 2026-11-08 — CBE commercial-reuse rights gate reviewed

A targeted review of the official CBE website disclaimer found that CBE claims copyright over website text, graphics and information. Its stated permitted uses describe printing/downloading for personal use, short extracts for personal use, and hyperlinks; where information is distributed or reproduced, CBE must be cited, the information must remain accurate, and transformations (including calculated average rates) must be disclosed. The disclaimer ends with “All rights reserved 2026”. This is not an affirmative commercial redistribution/API license for a commercial marketplace.

The public AllRatesToday CBE mirror is not a substitute for permission: the surfaced dataset metadata identifies the data license as CC BY-NC 4.0 (non-commercial), even though the repository's SDK code is MIT. Code license and underlying rate-data license are separate. Do not use that mirrored dataset/API for SWENETR commercial customer display without a separate commercial grant.

**Gate decision for implementation:** keep the CBE parser/provider and pure calculation tests as isolated research/test primitives only. Do not connect the live provider to customer requests, scheduled ingestion, shared cache, storefront rendering, or any production endpoint until written commercial reuse permission is obtained from CBE or a different source provides an explicit commercial license. The customer preference may be saved, but the storefront must continue to show the merchant-listed price only. This is a rights-risk engineering gate, not a legal opinion.

Sources reviewed:
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer
- AllRatesToday CBE API/data description: https://allratestoday.com/central-bank-rates-api/cbe
- AllRatesToday dataset license metadata: https://huggingface.co/datasets/AllRatesToday/central-bank-exchange-rates

## 2026-11-08 — Frankfurter commercial-use and EGP provenance review

Frankfurter is a promising no-key, zero-cost candidate, but the license boundary is more nuanced than its MIT software license:

- Frankfurter's current license page says its software/docs are MIT, but its rate data are collected from central banks and official institutions; it does not own the rates or grant rights the upstream provider does. Where a provider publishes terms, those terms apply.
- Its FAQ says the default blended rates are free for commercial use and local caching is permitted. However, the same license page expressly keeps provider terms relevant, and the CBE provider page links directly to the CBE disclaimer as its terms.
- Frankfurter lists EGP coverage (1994–present, 28 providers) and a CBE provider series (2024–present, 19 currencies). Its provider-specific CBE endpoint therefore remains subject to CBE terms. The CBE disclaimer does not affirmatively grant commercial redistribution rights.
- Do not infer that a blended EGP output is automatically cleared merely because Frankfurter describes blended rates as commercially usable; Frankfurter also states it cannot grant rights the upstream provider does not. Written clarification from Frankfurter is required on whether its commercial-use permission covers blended EGP outputs that may incorporate CBE observations, or choose a separately licensed EGP provider.

**Current decision:** no production FX endpoint or ingestion is activated. Keep the customer preference layer active as a preference only; show original merchant prices only. Next technical step is a provider-neutral adapter contract and source eligibility matrix, with each pair/provider route blocked until its own commercial-use terms are established.

Sources:
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/
- Frankfurter commercial-use FAQ and API coverage: https://frankfurter.dev/
- EGP coverage: https://frankfurter.dev/currencies/egp/
- CBE provider page and linked terms: https://frankfurter.dev/providers/cbe/
- CBE disclaimer: https://www.cbe.org.eg/en/disclaimer

## 2026-11-08 — Runtime source-rights fail-closed gate

Added `fx-display-source-policy.ts` and focused tests. The current candidate identifiers (direct CBE page, Frankfurter CBE provider route, Frankfurter blended EGP route, and AllRatesToday CBE mirror) are all explicitly blocked. Unknown source identifiers also fail closed. Any future source activation requires a reviewed code change that records a commercial-use approval and its evidence; MIT licensing of an API client cannot be treated as a data license.

The policy is intentionally not wired to customer requests because there is no production quote endpoint yet. The customer preference remains a saved presentation preference only. This guard is an additional defense against accidental source activation while the provider rights question is resolved.

## 2026-11-08 — Provider-neutral read-only quote contract

Added `fx-display-provider-contract.ts` as the source-independent boundary for future product-display quotes. It requires an explicit source identifier, exact requested target currency, HTTPS source URL, publication and retrieval timestamps, and a positive exact rational rate represented by BigInt numerator/denominator (never floating point). The resolver validates the direct-display currency allowlist, integer-only minor-unit conversion, quote freshness and retrieval timestamp. It is read-only and has no database/cache/financial-writer dependency.

Crucially, the commercial source policy is checked **before** the adapter is invoked. At the time of this initial contract review, all reviewed providers were blocked. The later owner-approved CBE-only exception and its request-scoped read path are documented in the 2026-11-08 implementation section below. The new tests assert this fail-closed ordering and unsupported-currency/input rejection. The contract does not authorize any provider, activate a quote endpoint, or render a converted product price.

Verification for this addition: pending exact-head CI.

## 2026-11-08 — Additional Egypt-focused FX provider rights review

Two no-key candidates were checked against their published terms:

- **Daleelak free API:** the endpoint is available without a key and describes the feed as informational; however, its own API page says the free tier is “for information only” and its FAQ says a commercial license is coming with the paid tier. It is therefore not cleared for commercial product-display use on the free tier. The terms also describe the feed as indicative and recommend confirming rates with the bank.
- **ExchangeRate-API Open Access:** the documentation allows commercial currency-conversion use and caching with attribution, but its binding terms prohibit redistribution and prohibit use in a product/service offering programmatic or automatic access to exchange-rate data. That restriction is not safely compatible with SWENETR's product-display use without written provider confirmation. Its terms also disclaim suitability for actual transactions/financial data; SWENETR must never use it for financial writers in any case.

Both candidates were added to the runtime source policy as blocked:
- `daleelak_free_tier` — `commercial_license_not_included_in_free_tier`
- `exchangerate_api_open` — `no_redistribution_or_automated_access`

Frankfurter blended EGP remains the only promising no-key route identified in this review, but remains blocked pending written clarification of its commercial-use grant in the presence of upstream EGP/CBE observations. No provider has been activated.

Evidence:
- Daleelak API and its commercial-license FAQ: https://getdaleelak.com/en/api
- Daleelak terms: https://getdaleelak.com/en/terms
- ExchangeRate-API Open Access documentation: https://www.exchangerate-api.com/docs/free
- ExchangeRate-API terms, especially License and Data Caching Policy: https://www.exchangerate-api.com/terms
- Frankfurter license and upstream-provider terms: https://frankfurter.dev/license/

The provider-neutral adapter contract additionally pins each source identifier to its expected HTTPS hostname (CBE, Frankfurter, AllRatesToday/Hugging Face, Daleelak, or ExchangeRate-API). A quote cannot self-identify a different target currency, source ID, or arbitrary HTTPS origin. Publication and retrieval timestamps are independently checked as explicit timezone-qualified instants; conversion uses exact BigInt rational arithmetic and presentation-only precision. At the time of this initial contract review, all sources were blocked before adapter invocation. The later CBE-only owner-approved exception is documented below; the other nine providers remain blocked.

## 2026-11-08 — ExchangeRate.dev candidate rights and coverage review

A new provider candidate was reviewed: **ExchangeRate.dev** (Nusantara Ventures, LLC).

Published terms reviewed on 2026-11-08:
- The Free plan is $0/month, 5,000 API calls/month, 10 requests/minute, and a 15-minute delay; visible linked credit is required.
- The provider's terms expressly permit commercial display on the integrator's own website/app on the Free plan only with a visible link reading **“Rates by Exchangerate.dev”** on each page/screen displaying the data.
- The same terms prohibit reselling, redistributing, sublicensing, or passing raw/derived rates through SWENETR's own API, SDK, feed, file export, or dataset without a separate written agreement. A display-only integration must not expose a SWENETR rate feed or bulk export.
- Its documentation labels rates indicative and prohibits use for settlement, regulated trading, financial reporting, or as an authoritative source. This candidate could only ever support the separately scoped product-display estimate, never transaction pricing or any financial writer.
- Its API documentation describes source/effective-time/freshness metadata and a 144-currency catalogue; an Arabic public conversion page visibly lists EGP. This is not yet proof that the exact EGP/USD quote route is available on the intended endpoint or which upstream source supplies EGP.

**Disposition: blocked, not approved.** The free-plan display grant is promising, but the following remain unverified:
1. A live EGP-base response from the documented API with EGP/USD availability, exact quote direction, source class, effective timestamp, and stale/derived flags.
2. The provenance and licensing/redistribution rights of the upstream observations used specifically for EGP. The API provider's own display grant does not automatically prove it has all upstream rights needed for that EGP observation.
3. Whether internal caching for this exact product-display use is permitted, retention limits, and whether a linked credit adjacent to the converted product price satisfies the provider's requirement.
4. Whether any EGP quote is a direct observation or derived cross; do not silently use a derived quote where the architecture requires a direct source.
5. Whether the provider's current Free-plan limits and terms remain stable enough for the zero-cost operating policy.

Runtime policy entry added:
- `exchangerate_dev_free` — `blocked`
- reason: `egp_upstream_provenance_and_cache_terms_unconfirmed`
- pinned API origin: `api.exchangerate.dev`

The candidate is included in the exhaustive blocked-provider regression test. No API request, key creation, cache, scheduled job, provider adapter, customer price conversion, or public attribution UI was activated. The user-facing display remains original merchant price only.

Evidence reviewed:
- Documentation: https://exchangerate.dev/docs
- API reference and metadata: https://exchangerate.dev/docs/api-reference
- Free-plan pricing and commercial-use terms: https://exchangerate.dev/pricing
- Terms of Service (effective 2026-10-08; revised 2026-10-18): https://exchangerate.dev/terms
- Methodology: https://exchangerate.dev/methodology
- Public Arabic conversion page listing EGP: https://exchangerate.dev/ar/convert

### Follow-up: ExchangeRate.dev documentation consistency

A second pass found public documentation inconsistencies that reinforce the blocked disposition:
- Current English API reference/pricing/Terms state a 144-currency catalogue, 5,000 Free calls/month, and a 10 req/min limit.
- The Arabic landing page still advertises 31 currencies, 465 pairs, and 10,000 calls/month, with a currency-specific list that includes EGP.
- The public methodology defines `live`, `ecb_daily`, and `market_daily` as data classes, not upstream vendor identities. It does not identify the specific upstream supplier/licence for EGP in the inspected public material.
- The terms distinguish commercial display (allowed on Free with visible linked credit) from redistribution (prohibited without separate written agreement). The exact boundary for any internal cache used to power SWENETR product display remains to be confirmed.

For implementation planning, use the stricter current English Free-plan figures (5,000/month, 10/minute) provisionally, but do not rely on either page's currency count as proof of EGP API availability. Require an actual EGP/USD API response and provider-written confirmation of EGP upstream provenance/rights and display-cache conditions before changing the runtime source policy. No public request or account/key registration was performed.


## 2026-11-08 — Fawaz exchange-api CC0 snapshot: upstream rights blocker

The repository fawazahmed0/exchange-api was inspected directly through its GitHub source, including LICENSE, README, currscript.js, package.json, and .github/workflows/run.yml. Its repository LICENSE is CC0 1.0, which is broad for rights held by the affirmer, but section 4(c) expressly disclaims responsibility for clearing rights held by other persons and obtaining third-party permissions. The npm package metadata currently reports License: none, so the published artifact's own licensing metadata is not identical to the repository's CC0 declaration.

The critical issue is upstream provenance. The build workflow consumes secret inputs CURRLINK, CURRLINK2, CURRLINK3, CURRLINK3KEY, and CRYPTOLINK. The source script fetches a primary currency feed, a second feed by browser interception, and a crypto feed; it parses source values through JavaScript floating-point numbers, combines them, and generates daily cross-rates. The exact source URLs are not published in the repository. In public issue #36, the maintainer stated that the service previously scraped Google/Bing and then switched to a stable paid API whose name is withheld because the URL contains API keys. In issue #147, an auditor asked for the rates' origin and the maintainer directed them to issue #36; no upstream provider identity or licence grant was disclosed.

Consequences for SWENETR:
- The repository's CC0 declaration cannot be treated as proof that the maintainer owns or can sublicense the upstream source observations.
- No direct evidence was found that the hidden paid provider authorizes redistribution or commercial product display of its data through this generated snapshot.
- The build script uses floating-point parsing/normalization, so it is not a suitable exact-decimal source for the current BigInt quote contract without an independent lossless source-token path.
- The data is described as daily updated and does not carry per-pair effective-time/source/freshness metadata in the published API schema. It cannot meet a stronger provenance/freshness requirement merely because the files are dated.

**Disposition: blocked.** Added runtime policy candidate `fawaz_exchange_api_cc0` with reason `upstream_rate_data_license_and_provenance_unknown`. Its documented origins are pinned in the quote validator to jsDelivr and the Cloudflare fallback (`latest` or ISO-date subdomain), with tests rejecting arbitrary lookalike subdomains. The policy still rejects it before any adapter network call.

Evidence:
- Repository and CC0 licence: https://github.com/fawazahmed0/exchange-api
- Build script: https://github.com/fawazahmed0/exchange-api/blob/main/currscript.js
- Daily publication workflow: https://github.com/fawazahmed0/exchange-api/blob/main/.github/workflows/run.yml
- Maintainer's upstream-source explanation: https://github.com/fawazahmed0/exchange-api/issues/36
- Auditor provenance question and maintainer referral: https://github.com/fawazahmed0/exchange-api/issues/147
- Published package metadata: https://www.npmjs.com/package/@fawazahmed0/currency-api

No API request, key, scraping, data ingestion, cache, or customer conversion was activated.


## 2026-11-08 — AfriRate Free candidate: promising terms, unresolved rate-side match

AfriRate (Statotech Systems) is a stronger Egypt-focused candidate than a generic blended feed, and its published terms are materially clearer about first-party product use:

- Its Free API tier is 10 requests/minute and 300/day, requires a bearer API key, and has a server API base at `https://afrirate.statotec.com/api/v1/`.
- Its terms (last updated 15 October 2026) say rates are fetched directly from each central bank and republished with source attribution intact. Section 3 expressly says edge caching for your own product is fine, while reselling/mirroring the API verbatim or rebroadcasting raw data as a competing service is prohibited. This is promising for an integrated SWENETR display, but the exact commercial customer-facing display grant and downstream attribution wording should still be confirmed in writing under the parent Statotech terms.
- API responses preserve rates as decimal strings and include `source`, `rate_date`, `updated_at`, `stale`, and optional `bid`/`ask` fields. This is a better fit for exact parsing and freshness than feeds that return only floating-point numbers.
- The Egypt page currently exposes six pairs (USD, GBP, EUR, AUD, CNY, JPY), sourced as `cbe`, with 10/min and 300/day free limits. It is not coverage for all 18 preferred display currencies; missing pairs must fall back to the original merchant price only.
- The public Egypt page describes the displayed number as a mid-market reference and exposes bid/ask separately. The observed USD/EGP number is consistent with the CBE Average Market Rate page, not necessarily the separate CBE Official Exchange Rates page used by the existing CBE parser. The current SWENETR CBE display model deliberately selects the CBE Sell side for EGP→foreign display. AfriRate's `ask` mapping to CBE Sell must be confirmed before it can be substituted; do not silently replace sell-side display with midpoint.
- The upstream CBE source is still subject to the CBE public-data rights question. AfriRate's terms say it preserves attribution but do not themselves prove the upstream CBE licence; the project's owner-approved limited indicative-display risk assumption remains documented separately and is not a legal opinion.
- The provider's public page showed a latest Egypt rate date of 2026-11-05 while the site was updated roughly 16 hours earlier. The API's `stale` flag and source `updated_at` must be treated as authoritative; do not assume a fresh HTTP response means a fresh rate.
- Privacy disclosure says API keys are stored in plaintext by the provider and identifies AWS EC2 as the data-service subprocessor. If later used, keep the key only in server-side secret storage, never in browser code or URLs. The docs explicitly prefer Authorization headers because query parameters leak into logs/history.

**Disposition: blocked pending written confirmation.** Policy candidate `afrirate_free` is blocked with reason `commercial_display_scope_and_rate_side_unconfirmed`; allowed API origin is pinned to `afrirate.statotec.com`. Required confirmation: (1) commercial display to SWENETR end customers is expressly permitted on the free tier; (2) edge cache retention and source attribution requirements for the exact product-page use; (3) whether `ask` is exactly the CBE sell side and whether the feed uses the CBE Average Market Rate rather than the official exchange-rate table; (4) direct EGP pair coverage and source freshness guarantees. No account, key, API request, cache, or adapter was created.

Evidence:
- API docs: https://afrirate.statotec.com/docs
- Terms of Service: https://afrirate.statotec.com/terms
- Privacy policy: https://afrirate.statotec.com/privacy
- Egypt source page: https://afrirate.statotec.com/egypt
- CBE Average Market Rate page: https://www.cbe.org.eg/en/economic-research/statistics/exchange-rates
- CBE Official Exchange Rates page: https://www.cbe.org.eg/en/economic-research/statistics/cbe-exchange-rates


### AfriRate Free plan commercial-use disposition

The pricing page changes the practical assessment: Free is described as suitable for personal projects, side tools, and most embed widgets; Starter ($9.99/month) is the tier described for side businesses and small production apps; Pro ($29/month) is for production apps and B2B integrations. Because SWENETR is intended to be a commercial production platform, the Free tier cannot be treated as approved for production customer display even though the general terms allow building with the API and edge caching for your own product. Under the project's free-tools-first rule, AfriRate Free is therefore blocked with runtime reason `production_commercial_use_requires_paid_plan`. Starter is the lowest published tier that appears aimed at production use, but no paid plan was selected or purchased. The remaining technical questions (exact CBE source series, bid/ask mapping, attribution) would still need written clarification before any paid-tier integration.


## 2026-11-08 — Fexant Free CBE API review

Fexant is a stronger commercial-use candidate than the providers whose Free tiers are explicitly non-commercial:

- Its published Terms (last updated 24 October 2026) grant temporary use for personal **or commercial** purposes on the API service, and prohibit only misrepresenting the data source, unlawful use, and reverse engineering among the listed restrictions. Its pricing FAQ says all plans, including the Free Starter plan, may be used commercially.
- Free Starter is $0, 10 requests/minute, 100 requests/day, current rates only, no webhooks or SLA. A single full CBE bank-rates request per day could fit this quota if caching/retention is permitted.
- Fexant identifies the Central Bank of Egypt as bank code CBE and shows Buy, Sell, and Mid values plus a latest rate date and last-update timestamp. Its CBE page shows nine pairs (USD, EUR, GBP, CHF, JPY, SAR, KWD, AED, CNY), with JPY quoted per 100 units.
- Its page explicitly links the source rates page to CBE `/en/economic-research/statistics/exchange-rates`, the Average Market Rate page, not the separate `/cbe-exchange-rates` page used by SWENETR's current CBE official-rate parser. The feed's values therefore cannot be assumed to match the current SWENETR CBE Official Sell-side model; the exact CBE series and the meaning/mapping of Fexant Buy/Sell/Mid must be confirmed.
- API docs show a JSON numeric `rate` field (example `92.5`), not a decimal string. Until a real response is inspected, do not assume the original decimal token is preserved by `JSON.parse` or coerce a JS number back to text. The current exact arithmetic boundary requires a lossless decimal token or a separately verified fixed-scale integer.
- Terms use the phrase “temporarily use” but do not specify cache TTL/retention or whether customer-facing price display in a commercial marketplace is expressly included. The commercial-use grant is promising, but obtain written confirmation of product-page display, short-lived cache retention, attribution, and source-series semantics before activation.
- Fexant updates its central-bank feeds twice daily (09:00 and 14:00 UTC); its CBE page showed latest rate date 2026-11-05 and last update 2026-11-07 16:01 UTC. The snapshot date, not the fetch time alone, must control freshness. No stale flag is documented in the inspected API response example.

**Disposition: blocked, but high-priority candidate.** Runtime policy candidate `fexant_free` remains blocked with reason `source_series_cache_and_lossless_rate_representation_unconfirmed`; API origin is pinned to `www.fexant.com`. Required evidence before activation: written confirmation of product display and cache retention; an exact API sample with full CBE rows and source-series identification; a precision-preserving numeric representation strategy; and explicit confirmation whether its “Sell” field matches the CBE Sell side already chosen in SWENETR. The CBE upstream public-data rights assumption remains separately documented. No key was requested, no API request was sent, and no provider was activated.

Evidence:
- Terms: https://www.fexant.com/terms
- Pricing and commercial-use FAQ: https://www.fexant.com/pricing
- API reference: https://www.fexant.com/docs/api
- CBE bank page: https://www.fexant.com/bank/CBE
- CBE USD/EGP history: https://www.fexant.com/currency-pair/CBE/USD-EGP
- Help Center: https://www.fexant.com/support


## 2026-11-08 — Apply the user's owner-approved CBE display-only decision

The prior user decision was retrieved and applied to the runtime policy: treat CBE's public government-published data as available for SWENETR's limited indicative product-price display without waiting for separate written permission. This is an owner-accepted operational risk assumption, **not** a legal conclusion or proof that CBE grants a commercial redistribution licence. The permitted scope is only an indicative secondary price display; it does not authorize transaction pricing, binding quotes, orders, financial records, commissions, ledgers, reserves, wallets, settlement, or payouts.

The CBE official source policy is now the sole approved source (`cbe_official_page`, reason `owner_accepted_limited_indicative_display_risk`). Its existing CBE parser/provider and display quote/result path may be used for a direct EGP→foreign indicative display, using the already-established CBE Sell side and CLDR-49 target precision. All other nine reviewed provider candidates remain blocked.

**Explicit storage constraint from the same decision:** no caching and no persistent storage of CBE rate snapshots. A future customer display request must fetch one CBE observation for that request, validate its publication date and source evidence, compute the display amount in memory, return the result, and discard the observation. Do not add D1/KV/R2 storage, Cache API, edge cache, in-memory cross-request cache, scheduled ingestion, or rate snapshot tables unless the user separately authorizes that change. Avoid repeated fetches within one page load: one observation should serve all eligible EGP products in that response.

Current implementation status: source policy and pure display-result boundary now reflect the owner decision, and tests again verify CBE USD Sell-side and JPY-per-100 result composition. This paragraph records the pre-integration checkpoint and is superseded by the 2026-11-08 customer product-list integration section later in this document. The current implementation fetches one CBE observation per eligible opted-in customer request, uses it only in memory, returns optional secondary display amounts, and falls back to the original merchant-listed price on any failure. No rate cache or persistent rate storage was introduced. Keep the CBE API key-free direct page reader as it is; do not introduce an aggregator key for this approved CBE path.


## 2026-11-08 — No-cache CBE customer product-display path wired

Implemented the first customer-facing display path under the owner-approved CBE-only scope:
- `listProducts` now checks the signed-in user's customer role and saved display preference. Anonymous users, merchants, suppliers, customers with NULL preference, EGP preference, or unsupported currency receive the original product rows only.
- For an authenticated customer with an approved foreign display preference, the server performs exactly one direct CBE official-rates fetch for that product-list request. The observation is held only in request memory and used for all eligible EGP products in that response; no rate cache, database table, KV/R2, Cache API, scheduled ingestion, or cross-request memory cache was added.
- The personalized response is marked `Cache-Control: private, no-store`. If the CBE fetch, freshness validation, target currency, rate selection, or arithmetic fails, the API returns the original product rows unchanged.
- A pure enrichment helper adds only optional `display_price_minor`, `display_currency`, `display_rate_date`, and `display_rate_side="sell"` fields. It preserves `price_minor` and `currency` exactly, skips non-EGP/unsafe/unsupported amounts, and rejects display amounts beyond JavaScript safe integer precision.
- The store card shows the original merchant-listed price as primary and a secondary “indicative CBE Sell-side” amount with the CBE source link and rate date. The order action still uses the original product price/currency; no converted amount is sent into checkout or any financial writer.
- Account display preference page now supports Arabic RTL and English LTR using the saved site language.

The financial isolation regression keeps the display enrichment and CBE quote modules out of commission, ledger, reserve, wallet, settlement, referral, TAHAWY, and financial conversion writers. The commerce API test asserts that the CBE fetch is confined to the product-list handler, occurs once per request, uses `private, no-store`, and introduces no writes or cache calls.

**Verification:** pending exact-head CircleCI for this wiring change. No visual browser/E2E test is claimed. CBE rate snapshots are not stored or cached.
