# SWENETR Financial, Legal, Economic and User-Consent Compliance Review

**Review date:** 2026-10-19  
**Status:** Preliminary design review; not a legal opinion, regulatory approval, or proof of compliance.  
**Initial jurisdiction assumption:** Egypt, because this is the currently intended launch context. Reassess before serving other countries.

## 1. Executive conclusion and launch gate

SWENETR should be designed as a commerce and merchant-software network whose referral rewards are funded only from real eligible transactions, not from registration or recruitment. This design direction reduces pyramid-style incentive risk, but the label alone does not establish legality. Final classification depends on the actual contracts, money flows, marketing, business structure, and applicable Egyptian law.

**Do not activate real-money referral payouts, hold customer/merchant funds, operate a wallet, initiate transfers, or represent SWENETR as a licensed payment provider until qualified Egyptian counsel and the relevant regulated payment partner confirm the permitted structure.** The Central Bank of Egypt publishes licensing rules for payment-system operators and payment-service providers under Law No. 194 of 2020; whether a specific SWENETR feature falls within scope depends on the actual flow and must be assessed before launch.

This document is a compliance work plan. It does not certify that SWENETR or its users are compliant.

## 2. Owner-approved commercial policy

For each qualifying transaction:

- Total transaction deduction is capped at **1% of the defined qualifying gross transaction value**, inclusive of project and referral allocations.
- SWENETR project share: **0.5% of that transaction value**.
- All referral beneficiaries combined: **no more than 0.5% of that transaction value**, irrespective of referral-chain depth.
- Referral-tree size and referral generations may grow without a product-imposed numerical cap. This does not create a right to unlimited reward levels on a single sale.
- No payment or reward is earned merely by signing up, paying an entry fee, recruiting another person, or purchasing a membership. A referral reward requires a genuine eligible sale, the published attribution rule, fulfillment/payment conditions, and adjustment for refunds/chargebacks.
- The earlier 0.25% / 0.125% / 0.0625% schedule is superseded and must not be treated as the active rate card. How the 0.5% referral pool is allocated between eligible beneficiaries remains an open design decision and must be published before payouts begin.
- The qualifying value base must be defined contractually: treatment of VAT/tax, shipping, discounts, coupons, cash-on-delivery collection, cancellations, partial refunds, returns, chargebacks and foreign-currency conversion. Do not silently change the base.
- Use integer minor units and deterministic rounding. The platform share plus all referral rewards must never exceed the 1% cap after rounding, reversals, retries, or duplicate events.

### Economic example

For a qualifying EGP 1,000 transaction, the combined fee cap is EGP 10: EGP 5 project share and up to EGP 5 across all eligible referral rewards. This is a maximum allocation, not a guaranteed reward or a promise that the entire referral pool will always be paid.

## 3. Legal and regulatory workstreams to validate

### A. Consumer protection and e-commerce

Reference: Egypt Consumer Protection Law No. 181 of 2018 and applicable executive regulations. The Consumer Protection Agency identifies this law in its official legislation catalogue and describes consumer rights including clear product information and invoices.

Required design controls:
- Clearly identify the seller/merchant as the contracting product seller; clearly state SWENETR's actual role (software/network/intermediary) without using a disclaimer to avoid duties that law imposes.
- Show seller identity/contact details where legally required, accurate product description, price, quantities, delivery charges, delivery expectations, warranty/return/refund terms and any restrictions before checkout.
- Generate transaction records/invoices as required for the relevant party and transaction type.
- Give users a visible complaints channel, case reference, escalation path and retention/audit trail.
- Explain who handles delivery, defects, returns, refunds, warranties and chargebacks for each order route. Alternative suppliers or route switching must not obscure the responsible seller or reduce mandatory consumer rights.
- Do not use terms to waive mandatory statutory consumer rights, exclude liability where exclusion is unlawful, or impose hidden fees.
- Obtain specialist advice on whether marketplace, agency, dropshipping, affiliate, and merchant-software roles create different obligations.

### B. Referral marketing and lawful earnings

- Market rewards as conditional and variable; never promise income, guaranteed returns, or “easy money.”
- Explain eligibility, attribution, the 0.5% total referral pool cap, allocation rules, payout thresholds/timing, cancellations, reversals, expiry if any, tax responsibilities and dispute process before users participate.
- No reward for recruitment alone, no paid entry to earn referral rewards, and no reward that depends on a downstream user paying merely to join.
- No fake transactions, self-referrals, circular chains, fabricated identities, coercive solicitation, spam, deceptive claims, referral-code hijacking or undisclosed conflicts.
- Unlimited legitimate referral volume must not be confused with unlimited reward depth for a sale.
- Obtain Egyptian legal advice on the specific multilevel referral design, consumer/advertising rules, tax treatment and any other regulatory classification before activation. Do not claim this architecture is “legally approved” until reviewed by qualified counsel.

### C. Payments, custody and settlement

Reference: Central Bank of Egypt licensing rules for Payment System Operators and Payment Service Providers, issued under Law No. 194 of 2020.

- Prefer a properly licensed bank/payment service provider for collections, settlement and payouts.
- Do not create an internal stored-value wallet, hold balances for users, transmit funds, or provide payment initiation/settlement services without a documented licensing analysis and required approvals.
- Define the money flow per order: who collects, who owns the funds at each stage, when merchant proceeds are due, how platform fees are deducted, and who executes referral payouts.
- Maintain a ledger with immutable entries, idempotency keys, transaction references, maker/checker controls for manual adjustments, reconciliation, refunds, chargebacks and audit logs.
- Do not describe a displayed “reward balance” as withdrawable money unless the terms and payment arrangement legally support that status.
- Conduct sanctions/AML/KYC applicability review with counsel and the chosen regulated partner; do not invent thresholds or claim a blanket exemption.

### D. Tax, invoicing and accounting

Reference: Egyptian Tax Authority guidance states e-commerce tax treatment may fall under Income Tax Law No. 91 of 2005, VAT Law No. 67 of 2016 and, where applicable, Law No. 6 of 2025 for simplified tax incentives/facilitations. The applicable treatment depends on the actual taxpayer and activity.

- Determine tax registration, VAT status, invoicing, withholding and recordkeeping duties separately for SWENETR, merchants and referral beneficiaries.
- Distinguish gross sale value, merchant revenue, platform fee, referral expense, refunds and net settlement in reports.
- Generate statements suitable for reconciliation; do not imply that SWENETR's dashboard replaces statutory books, invoices, or professional tax advice.
- Do not use a single universal registration threshold for all users without confirming current legal rules and activity-specific conditions.
- Ask Egyptian tax counsel/accountant to validate the accounting entries and the tax treatment of referral rewards before paying them.

### E. Personal data, privacy and referral attribution

Reference: Personal Data Protection Law No. 151 of 2020 and Executive Regulations issued by Ministerial Decision No. 816 of 2025.

- Before collecting personal data, document purposes, legal basis/consent where required, data categories, retention periods, recipients/processors, transfers and user rights.
- Provide a separate, understandable privacy notice; accepting Terms must not be treated as blanket consent for every optional data use.
- Referral links should encode a non-sensitive referral identifier, not expose invitee personal data, account IDs, sales details or private account information.
- Invitees must independently choose their account role. Referrers do not receive access to invitees' stores, customer data, credentials, or private activity.
- Define controller/processor roles, security safeguards, data-subject request handling, incident response, deletion/retention, vendor contracts and cross-border transfer review.
- Obtain counsel's advice on any controller/processor licence or permit requirements under the law and executive regulations before production data collection.

### F. Electronic contracting, evidence and notices

Reference: Electronic Signature Law No. 15 of 2004 and applicable rules.

- Store the exact Terms and Privacy Notice version accepted, user/account ID, timestamp, acceptance method, locale, and a tamper-evident event record.
- Present Terms before the user becomes bound; require an affirmative unchecked-by-default action. No preselected checkbox or acceptance inferred from browsing alone.
- Material changes require clear notice and, where legally required or materially changing the bargain, renewed affirmative acceptance before the affected feature is used.
- Keep separate records for Terms acceptance, privacy acknowledgements/consents, marketing preferences and any specific payout agreement.
- Provide a downloadable/copyable version of accepted terms and the effective date.
- Ensure the method used to identify the accepting party and preserve evidence meets the relevant legal requirements; an ordinary checkbox is not automatically equivalent to a qualified electronic signature for every purpose.

### G. Competition, merchant fairness and transparent pricing

- Display the fixed 1% total cap and the internal 0.5% / maximum 0.5% split accurately in merchant-facing commercial terms.
- Never add referral charges on top of the 1% total.
- Clearly distinguish SWENETR's fee from product price, shipping, taxes and optional third-party charges.
- Avoid exclusivity or parity requirements without legal review; allow merchants to understand their data portability, termination, stock/order obligations and fee basis.
- Provide a transparent route-change policy: when an order can switch to an alternative supplier, how price/availability/quality changes are approved, and who is liable.
- Review any price coordination, resale-price controls, tying or marketplace restrictions with competition counsel.

## 4. User-facing consent and Terms acceptance requirements

The signup and relevant feature flows should include all of the following:

1. A prominent link to **Terms and Conditions**, showing version and effective date.
2. A prominent link to the **Privacy Notice**. Collect distinct consent where the law requires consent; do not bundle optional marketing consent into mandatory Terms acceptance.
3. A required, unchecked checkbox with clear wording such as:  
   “I have read and agree to the SWENETR Terms and Conditions (version [version], effective [date]) and acknowledge the Privacy Notice.”
4. A separate optional, unchecked marketing consent where applicable.
5. Before referral participation, a specific **Referral Rewards Rules** notice that explains that rewards are conditional on qualifying completed transactions, are not guaranteed income, and are subject to the 0.5% combined referral pool cap and the published allocation rules.
6. Before merchant activation, a merchant agreement covering seller responsibilities, product legality/accuracy, fulfillment, returns, invoices, fee calculation, data handling, suspension, termination and dispute resolution.
7. A copy of the accepted agreement and an accessible way to review the current version.
8. Server-side enforcement: do not enable the relevant account role, referral feature, or paid feature until required acceptance events are present.
9. On material changes, versioned notice and re-acceptance where required. Preserve the prior version and acceptance evidence.
10. A clear statement that Terms do not waive mandatory legal rights, authorize unlawful conduct, or guarantee referral earnings.

Suggested Terms clause for counsel to adapt (not final legal wording):
“Users must use SWENETR lawfully, provide accurate information, respect other users' rights, and comply with the applicable platform rules and transaction-specific terms. SWENETR may investigate suspected abuse and apply proportionate restrictions under the published policies, subject to applicable law and available complaint/appeal procedures. Nothing in these Terms excludes rights or remedies that cannot lawfully be excluded.”

## 5. Required product and operational controls

- **Policy registry:** version, effective date, jurisdiction, owner, legal reviewer, status, and links to the exact user-facing documents.
- **Consent ledger:** append-only acceptance/withdrawal events; do not overwrite historical evidence.
- **Commission ledger:** immutable earning/reversal entries, one reward event per eligible attribution/transaction/level, idempotent processing, and reconciliation.
- **Refund controls:** reverse or adjust rewards consistently for full/partial refunds, cancellations, fraud, and chargebacks without ever exceeding the cap.
- **Complaints and appeals:** published contact channel, case tracking, response target, escalation and evidence preservation.
- **Merchant verification:** risk-based onboarding and verification proportionate to the activity and legal requirements; no invented universal threshold.
- **Advertising review:** block misleading earnings, “guaranteed income,” unsubstantiated savings, or unapproved claims.
- **Access and privacy:** least privilege, no referrer access to invitee private records, audit trails for staff actions.
- **Release gate:** do not launch real-money rewards until the fee base, allocation, refund math, tax treatment, payment provider, Terms, Privacy Notice, merchant agreement, dispute handling and counsel review are signed off.

## 6. Preliminary risk register and priorities

| Priority | Risk | Required action before relevant launch |
|---|---|---|
| P0 | Payment activity accidentally enters a licensing perimeter | Map the full money flow and obtain counsel/payment-partner review; do not custody funds by default |
| P0 | Referral model is misrepresented or classified as recruitment-based income | Rewards tied to genuine qualifying sales only; publish no guaranteed earnings; legal review |
| P0 | Terms/consent cannot be evidenced | Versioned affirmative acceptance and immutable audit event |
| P0 | Privacy obligations missed | Map data flows and comply with Law 151/2020 and Decision 816/2025 as applicable |
| P1 | Unclear merchant/customer rights and returns | Role-specific agreements, invoices, returns/refunds and complaint workflow |
| P1 | Fee or reward totals exceed 1% | Server-side cap, integer arithmetic, idempotency, refund/chargeback reversals and reconciliation tests |
| P1 | Incorrect tax treatment | Written review by Egyptian tax adviser; tax/accounting ledger and invoices |
| P1 | Cross-role or multi-level attribution disputes | Published attribution lock, evidence, anti-fraud controls, appeals |
| P2 | Expansion to other countries changes obligations | Country-by-country legal and tax review before enabling local onboarding/payouts |

## 7. Legal sources consulted (initial, not exhaustive)

- Egyptian Consumer Protection Agency, legislation catalogue listing Consumer Protection Law No. 181 of 2018: https://cpa.gov.eg/ar-eg/تشريعات
- Egyptian Consumer Protection Agency FAQ on consumer rights and invoices: https://cpa.gov.eg/en-US/FAQ
- Central Bank of Egypt, PSO/PSP licensing and registration rules under Law No. 194 of 2020: https://www.cbe.org.eg/en/payment-systems-and-services/payment-systems-and-services-oversight/psos-and-psps-licensing-rules
- Egyptian Tax Authority, e-commerce tax guidance: https://portal.eta.gov.eg/ar/taxonomy/term/106
- Egyptian Tax Authority, guidance on Income Tax Law No. 91/2005, VAT Law No. 67/2016 and simplified regime Law No. 6/2025: https://portal.eta.gov.eg/ar/taxonomy/term/106
- State Information Service, Personal Data Protection Law No. 151 of 2020: https://sis.gov.eg/ar/الرئاسة/شئون-داخلية/القرارات-الرئاسية/الرئيس-السيسى-ي-صد-ق-على-قانون-حماية-البيانات-الشخصية
- Executive Regulations of the Personal Data Protection Law, Ministerial Decision No. 816 of 2025: https://masaar.net/ar/egypt_laws/اللائحة-التنفيذية-لقانون-حماية-البيانات-الشخصية
- ITIDA, digital signatures under Law No. 15 of 2004: https://itida.gov.eg/English/Pages/E-Signature.aspx
- FRA, warning against unlicensed platforms and unrealistic return promises (8 May 2026): https://fra.gov.eg/en/fra_news/احذر-من-النصب-بدعوى-تحقيق-أرباح-خيالية/

## 8. Questions requiring qualified Egyptian counsel before launch

1. What legal entity and business activities must SWENETR register for its actual operating model?
2. Is SWENETR acting as a software provider, marketplace, commercial agent, payment intermediary, or in multiple capacities for each route?
3. Does any proposed collection, split settlement, stored reward balance, or referral payout require a Central Bank licence or must be conducted exclusively by a licensed provider?
4. What are the lawful tax/invoicing/withholding treatments for the 1% fee and referral rewards for each participant category?
5. What licences, permits, notices, consents and data-transfer conditions apply under Law 151/2020 and Decision 816/2025 to SWENETR's actual processing?
6. What exact consumer, advertising, electronic-contracting, return/refund and recordkeeping obligations apply to each commerce route?
7. What wording and controls are needed to ensure the referral design is a bona fide sales commission arrangement rather than a prohibited or regulated recruitment/investment arrangement?
8. Which clauses require renewed consent after a change, and which statutory rights cannot be waived?

**No answer in this document should be represented to users, investors, merchants, regulators, or partners as a formal legal clearance.**


## Owner-approved commission policy supersession — 2026-10-19

The latest owner decision supersedes the 0.5% / 0.5% split stated in the earlier sections of this preliminary review:

- Total commission ceiling: **1.00%** of the defined qualifying transaction value.
- SWENETR project share: **0.60%**.
- All eligible referral users combined: **0.40% maximum**, irrespective of referral-chain depth.
- Example on EGP 1,000: EGP 10.00 total ceiling; EGP 6.00 project allocation; EGP 4.00 aggregate referral pool ceiling.
- The owner-provided three-generation illustration (20 + 10 + 5 piastres) sums to 35 piastres, while 0.40% of EGP 1,000 is 40 piastres. The exact generation formula and residual allocation are therefore unresolved and must not be guessed or activated.
- The Accounting Agent and monthly calendar-period settlement are planned requirements, not live functionality. Payout timing must allow reconciliation and actual electronic-transfer completion; exact post-close payout windows must be stated before launch.
- Update all user-facing Terms, Merchant Agreement and Referral Rewards Rules to the same approved rates only after the allocation formula, transaction base, refunds/chargebacks and tax treatment are finalized.

All existing legal and payment release gates in this document continue to apply. This update does not constitute legal clearance, tax advice, licensing, implementation, or permission to activate real-money payouts. See [Commission Accounting and Monthly Settlement Policy](../architecture/COMMISSION_ACCOUNTING_AND_MONTHLY_SETTLEMENT.md).


**Arithmetic clarification:** On EGP 1,000, 0.60% is EGP 6.00 (600 piastres), and 0.40% is EGP 4.00 (400 piastres). The illustrative 60-piastre / 40-piastre split in the request would total EGP 1.00 and corresponds to 0.06% / 0.04%, not 0.60% / 0.40%. The documented rate percentages and EGP 6 / EGP 4 values are used as the internally consistent interpretation; confirm this before any payout implementation.

## Owner confirmation — 2026-10-19

The owner confirms that the 60/40-piastre wording was an unintended typo; the authoritative intended rates are 0.60% and 0.40% respectively. For EGP 1,000 this is EGP 6.00 (600 piastres) for SWENETR and EGP 4.00 (400 piastres) for the aggregate referral pool. Do not treat the piastre wording as a rate change.


## Confirmed referral-generation calculation — 2026-10-19

The owner confirmed that each later eligible generation receives twice the previous generation's allocation. For a transaction with `N` eligible referral generations, normalize weights `1:2:4:...:2^(N-1)` across the 0.40% aggregate referral pool, calculate with exact integer arithmetic, and round down to piastres. For EGP 1,000 and three eligible generations, allocations are 57, 114 and 228 piastres; the remaining 1 piastre is recorded as unallocated rounding residual. The previous 20/10/5-piastre example is superseded. Unlimited referral-tree depth does not mean an infinite chain for a single transaction; each transaction's actual eligible chain is finite. This product decision does not remove legal, tax, payment-provider, consumer, privacy or contract review gates.