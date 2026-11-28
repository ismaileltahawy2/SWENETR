# SWENETR Knowledge Base — Source-of-Truth Index

**Last reconciled:** 2026-11-29  
**Official origin:** 2026-10-01 — ولادة الفكرة واختيار الاسم

## Authority order

1. Newest explicit owner-approved decision, with date and scope.
2. Canonical versioned architecture/policy decision record.
3. Domain architecture specification.
4. Master Plan and roadmap.
5. Implementation contracts and source code, for what is implemented.
6. Tests and exact-head CI/device/hosted evidence, for what is verified.
7. Changelog and superseded records, for history only.

Source code demonstrates implementation, not owner approval or legal authorization. Documentation demonstrates a decision only when approval status is explicit. Test files do not prove tests were executed.

## Canonical document map

| Concern | Canonical location | Update rule |
|---|---|---|
| Product vision and global boundaries | docs/architecture/CONTROL-PLANE.md | Owner-approved changes only |
| Domain boundaries and dependencies | Architecture control plane and domain specifications | Update on material decisions |
| Roadmap and priority | docs/roadmap/ARCHITECTURE-ROADMAP.md | Reconcile after dependency/priority changes |
| Knowledge-base index | This file | Update when canonical paths change |
| Business model | docs/business-model/BUSINESS-MODEL-BOUNDARIES.md | Update for economic, payer, revenue or provider changes |
| IP ownership and disclosure | docs/ip-registry/IP-REGISTER.md | Update for assets, licensing, assignment or disclosure |
| Historical changes | CHANGELOG.md | Append; never erase superseded decisions |
| Source migration/repository status | README.md and repository evidence | Never claim deployability without migration proof |

## Decision record requirements

Every material decision records: stable ID/date, exact owner approval or proposed status, problem and alternatives, chosen rule/rationale, affected domains/APIs/data/UI/journeys/business model/IP, superseded decisions, implementation status, exact commits and verification evidence, and legal/security/privacy/financial gates.

## Change propagation checklist

- [ ] Knowledge Base index and decision record
- [ ] Architecture and domain contracts
- [ ] Master Plan, roadmap and dependencies
- [ ] Business Model and financial flows
- [ ] IP Registry, ownership and licensing
- [ ] Changelog and supersession links
- [ ] Customer, merchant, supplier, business and owner UI journeys
- [ ] API, events, schema and migration contracts
- [ ] Tests, runbooks and evidence status

This checklist is a governance requirement. Automated propagation is not yet claimed as implemented.
