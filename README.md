# SWENETR — Smart Trade Network

**Arabic identity:** شبكة تجارة ذكية تربط التجار والموردين والعملاء وتجد مسارات بديلة لإتمام البيع.

**Historical first milestone:** ولادة الفكرة واختيار الاسم — 1 October 2026.

## Source migration status

The GitHub repository has been initialized and access verified. The full application source migration from the current Higgsfield project is not yet complete. Do not treat this repository as deployable until the source, configuration, and required platform bindings have been migrated and tested.

## Safety

Do not commit production database exports, customer data, environment secrets, access tokens, or private keys.


## Architecture and project knowledge

Use the [Knowledge Base and Source-of-Truth Index](./docs/KNOWLEDGE-BASE-INDEX.md) as the entry point for current product decisions, architecture baseline, dependency-ordered roadmap, business/financial model, role journeys, AI control plane, integration boundaries, release gates, tested-vs-untested evidence, brand timeline and IP register.

Current architecture snapshot: [SWENETR Architecture Baseline — 2026-11-17](./docs/SWENETR-ARCHITECTURE-BASELINE-20261117.md).

The source-migration and production-readiness warning above remains in force until external source parity, platform bindings, hosted D1, end-to-end journeys and release gates are evidenced. Documentation of a subsystem does not establish deployment or production readiness.

## Authoritative source hierarchy

The primary Trade capability snapshot is [SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md](./docs/SWENETR-TRADE-PRIMARY-SOURCE-CAPABILITY-BASELINE-20261117.md); it distinguishes the currently inspected storefront from the larger GitHub development target.



The owner-designated primary Higgsfield source is **SWENETR Trade** (`swenetr-trade`); **SWENETR Network** (`swenetr-network`) is backup only. The two unpublished prototypes are outside the active scope. This GitHub repository is an advanced development line, **not a byte-identical mirror** of Trade. The current source comparison found material code, route, test and migration differences; in particular the migration histories are not interchangeable. See [the authoritative source and parity register](./docs/SWENETR-AUTHORITATIVE-SOURCE-AND-PARITY-REGISTER-20261117.md). No source sync, migration replay or Trade deployment is authorized by this repository documentation.
