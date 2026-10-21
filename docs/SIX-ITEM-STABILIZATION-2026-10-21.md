# SWENETR — Six-item stabilization pass (2026-10-21)

1. Fixed the duplicate-idempotency test fixture: the prior test did not actually repeat a key; it now creates two reversal entries with the same key. Validation was not weakened.
2. Signup attribution helper now supports customer, merchant and supplier. Company/business-entity onboarding remains future-only and is not enabled in registration or database permissions.
3. Signup persistence is pending: registration has no trusted referral-code lookup or atomic attribution write yet.
4. Added policy-level commission-neutrality tests across customer, merchant and supplier link-owner combinations. Online/direct fulfillment integration tests remain pending.
5. Dual attribution still requires both mechanisms and splits only the existing 40% referral bucket. Single-mechanism payout policy is not fully approved; hold unresolved attribution for review rather than infer a payout rule. Fulfillment wiring and transaction-level attribution ledger remain pending.
6. PR stays draft/open. No merge, production deployment, migration or payout was performed. Verify CI on the new head before release decisions.
