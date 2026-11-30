# SWENETR — Smart Trade Network

**Arabic identity:** شبكة تجارة ذكية تربط التجار والموردين والعملاء وتجد مسارات بديلة لإتمام البيع.  
**Historical first milestone:** 2026-10-01 — ولادة الفكرة واختيار الاسم.

SWENETR is an AI-operated commerce network. It connects customers, merchants and suppliers, supports merchant Store OS/POS workflows and coordinates eligible alternative routes when a merchant cannot fulfill an order.

## Repository readiness

The GitHub repository is initialized and access is verified. **The full application source migration from the current Higgsfield project is not complete.** Do not treat this repository as deployable or production-ready until tracked source, configuration, required bindings, platform adapters and approved features have been migrated and verified.

A green CI check on one branch does not certify another branch or establish full application parity. Device verification, isolated D1 acceptance, legal/provider clearance, design acceptance and owner release authorization are separate gates.

## Architecture and governance

- [Architecture Control Plane](docs/architecture/CONTROL-PLANE.md)
- [Architecture Roadmap](docs/roadmap/ARCHITECTURE-ROADMAP.md)
- [Knowledge Base / Source-of-Truth Index](docs/knowledge-base/SOURCE-OF-TRUTH-INDEX.md)
- [Business Model and Regulatory Boundaries](docs/business-model/BUSINESS-MODEL-BOUNDARIES.md)
- [Intellectual Property Register](docs/ip-registry/IP-REGISTER.md)
- [Append-only Changelog](CHANGELOG.md)

The control plane defines the approved policy baseline and the domains that own each invariant. The Knowledge Base links owner decisions to implementation and exact verification evidence. Superseded policy material is retained as history and must not be used as active policy.

## Current policy boundaries

- Ordinary-sale commission policy: 2.50% of merchant-approved product value; 1.25% buyer and 1.25% seller in exact TAHAWY precision.
- Destination allocation: 50% SWENETR project, 10% Merchant Association, 20% vertical registration referral and 20% horizontal merchant transaction referral. The two referral pools are independent.
- Commission gate defaults OFF; OFF does not create commission snapshots and blocks fulfillment. Authorized opening activates the same accepted order in place.
- TAHAWY is precision representation, not a spendable currency or customer wallet.
- No collection, custody, payout, settlement, reserve release, production deployment or public launch is authorized by these docs.

## Safety and repository hygiene

Never commit production database exports, customer data, environment secrets, access tokens or private keys. Keep test databases isolated from preview/production. Do not weaken authorization or launch gates to make a test pass.
